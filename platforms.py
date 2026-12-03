"""First-party video publishing APIs. Tokens only live in the calling process."""
import http.client
import json
import re
from urllib.parse import urlencode
from uuid import uuid4


class Rejected(ValueError):
    """A definite rejection from the platform, as opposed to a lost receipt."""


def request(host, path, query, data=b"", headers=None, method="POST"):
    conn = http.client.HTTPSConnection(host, timeout=120)
    try:
        conn.request(method, path + "?" + urlencode(query), body=data, headers=headers or {})
        response = conn.getresponse()
        if not 200 <= response.status < 300:
            raise OSError(f"平台返回 HTTP {response.status}")
        return json.loads(response.read())
    finally:
        conn.close()


def multipart(field, name, mime, data, text=None):
    boundary = uuid4().hex
    parts = []
    for key, value in (text or {}).items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
    parts.extend([f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),
                  data, f'\r\n--{boundary}--\r\n'.encode()])
    return b"".join(parts), "multipart/form-data; boundary=" + boundary


def douyin(job, token, video, cover, submitting):
    def post(endpoint, data=b"", mime="application/json", **params):
        payload = request("open.douyin.com", "/api/douyin/v1/video/" + endpoint + "/",
                          {"open_id": job["identifier"], **params}, data,
                          {"access-token": token, "Content-Type": mime})
        response = payload["data"]
        if response["error_code"] != 0:
            raise Rejected(f"抖音返回错误码 {int(response['error_code'])}")
        return response

    def part(data):
        return multipart("video", "film.mp4", "video/mp4", data)

    if video.stat().st_size <= 50 * 1024**2:
        uploaded = post("upload_video", *part(video.read_bytes()))
    else:
        upload_id = post("init_video_part_upload")["upload_id"]
        with video.open("rb") as stream:
            for number, chunk in enumerate(iter(lambda: stream.read(20 * 1024**2), b""), 1):
                post("upload_video_part", *part(chunk), upload_id=upload_id, part_number=number)
        uploaded = post("complete_video_part_upload", upload_id=upload_id)
    body = {"video_id": uploaded["video"]["video_id"], "text": caption(job), "cover_tsp": 0}
    submitting()
    receipt = post("create_video", json.dumps(body).encode())
    return submitted(receipt.get("item_id"))


def submitted(remote):
    if not isinstance(remote, (str, int)) or not str(remote).strip():
        raise ValueError("缺少作品回执。")
    return {"state": "submitted", "remote": str(remote)}


def caption(job):
    return "\n".join(filter(None, [job["title"], job["body"]]))


def ks_request(host, path, query, data=b"", headers=None, method="POST"):
    response = request(host, path, query, data, headers, method)
    if response["result"] != 1:
        raise Rejected(f"快手返回错误码 {int(response['result'])}")
    return response


def kuaishou(job, token, video, cover, submitting):
    api = "open.kuaishou.com"
    auth = {"app_id": job["identifier"], "access_token": token}
    signed = ks_request(api, "/openapi/photo/start_upload", auth)
    host = signed["endpoint"]
    if not re.fullmatch(r"(?:[a-zA-Z0-9-]+\.)+(?:kuaishou\.com|gifshow\.com|kwai\.com)", host):
        raise ValueError("快手返回了无法识别的上传主机。")
    upload = {"upload_token": signed["upload_token"]}
    headers = {"Content-Type": "video/mp4"}
    if video.stat().st_size < 10 * 1024**2:
        ks_request(host, "/api/upload", upload, video.read_bytes(), headers)
    else:
        count = 0
        with video.open("rb") as stream:
            for chunk in iter(lambda: stream.read(8 * 1024**2), b""):
                ks_request(host, "/api/upload/fragment", dict(upload, fragment_id=count), chunk, headers)
                count += 1
        ks_request(host, "/api/upload/complete", dict(upload, fragment_count=count))
    data, mime = multipart("cover", "cover.jpg", "image/jpeg", cover.read_bytes(), {"caption": caption(job)})
    submitting()
    receipt = ks_request(api, "/openapi/photo/publish", dict(auth, **upload), data, {"Content-Type": mime})
    return submitted(receipt["video_info"].get("photo_id"))


def kuaishou_status(job, token):
    query = {"access_token": token, "app_id": job["identifier"], "photo_id": job["remote"]}
    info = ks_request("open.kuaishou.com", "/openapi/photo/info", query, None, method="GET")["video_info"]
    if str(info["photo_id"]) != job["remote"]:
        raise ValueError("回执中的作品 ID 不匹配。")
    return "published" if info["pending"] is False else "submitted"
