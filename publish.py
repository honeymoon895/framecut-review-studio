"""Durable distribution tasks, pinned to an approved local cut."""
from runtime import WINDOWS, lock_file
import os
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path

from engine import DATA, check, db, export_video, fail, run, string, uid, view
from platforms import Rejected, douyin, kuaishou, kuaishou_status

PORTALS = {
    "douyin": "https://creator.douyin.com/",
    "kuaishou": "https://cp.kuaishou.com/",
    "xiaohongshu": "https://creator.xiaohongshu.com/",
    "weixin": "https://channels.weixin.qq.com/",
    "bilibili": "https://member.bilibili.com/platform/upload/video/frame",
}
DIRECT = {"douyin": douyin, "kuaishou": kuaishou}
ROOT = DATA / "deliveries"


def material_path(project_id, version_id):
    return ROOT / project_id / version_id


def prepare(q):
    with db() as st:
        check(st, q)
        pid = st["active"]
        p = st["projects"][pid]
        version = p["versions"][-1]
        if p["approved"] != version["id"]:
            fail("请先审核通过当前版本。")
    items = q.get("items")
    if not isinstance(items, list) or not items:
        fail("请选择发布平台。")
    new = []
    for item in items:
        platform = item["platform"]
        if platform not in PORTALS:
            fail("未知平台。")
        body = item.get("body", "")
        if not isinstance(body, str) or len(body) > 10000:
            fail("正文过长。")
        new.append(dict(id=uid(), version=version["number"], cut=version["id"], platform=platform,
                        title=string(item["title"], 500), body=body.strip(), account=string(item["account"], 100),
                        state="ready"))
    dest = material_path(pid, version["id"])
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        staging = Path(temp) / "media"
        if not dest.is_dir():
            staging.mkdir()
            film = staging / "film.mp4"
            export_video(dict(q, path=film))
            run(["ffmpeg", "-v", "error", "-i", str(film), "-frames:v", "1", str(staging/"cover.jpg")])
        with db() as st:
            check(st, q)
            p = st["projects"][pid]
            tasks = p.setdefault("deliveries", [])
            for item in new:
                # A retry or repeated selection must never create a second copy for an account.
                previous = next((t for t in tasks if all(t[k] == item[k] for k in ("cut","platform","account"))), None)
                if previous is None:
                    tasks.append(item)
                elif previous["state"] in ("ready","failed"):
                    previous.update(title=item["title"], body=item["body"])
            if not dest.exists():
                os.replace(staging, dest)
            st["rev"] += 1
            return view(st)


def target(st, q):
    if q["project"] != st["active"]:
        fail("当前工程已切换。")
    for task in st["projects"][q["project"]].get("deliveries", []):
        if task["id"] == q["id"]:
            return task
    fail("任务不存在。")


@contextmanager
def task_lock(task_id):
    # The OS releases this lock after a crash; persisted stages identify ambiguous sends.
    with (ROOT / (task_id + ".lock")).open("a+b") as f:
        try:
            lock_file(f, wait=False)
        except BlockingIOError:
            fail("此任务正在处理。")
        yield


def update(pid, task_id, **fields):
    with db() as st:
        task = next(t for t in st["projects"][pid]["deliveries"] if t["id"] == task_id)
        task.update(fields)
        st["rev"] += 1


def publishing(q):
    action = q["action"]
    if action == "prepareDeliveries":
        return prepare(q)
    pid = q["project"]
    with db() as st:
        job = target(st,q)
    folder = material_path(pid,job["cut"])
    if action == "openCreator":
        if WINDOWS:
            os.startfile(PORTALS[job["platform"]])
        else:
            subprocess.run(["/usr/bin/open", PORTALS[job["platform"]]],check=True)
        return True
    if action == "showMaterials":
        if WINDOWS:
            os.startfile(str(folder))
        else:
            subprocess.run(["/usr/bin/open", "-R", str(folder / "film.mp4")],check=True)
        return True
    with task_lock(job["id"]):
        with db() as st:
            job = target(st,q)
            current = job["state"]
            if action == "recordDelivery":
                allowed = {"done": ("ready","failed","submitting","uncertain","submitted","uploading"),
                           "retry": ("uploading","submitting","uncertain")}
                choice = q["choice"]
                if current not in allowed.get(choice, ()):
                    fail("此任务状态已经变化。")
                job.update(state="manual" if choice=="done" else "ready", detail="")
                st["rev"] += 1
                return view(st)
            token = string(q.get("token"), 4096)
            if action == "submitDelivery":
                if job["platform"] not in DIRECT or current not in ("ready","failed"):
                    fail("此任务无法再次直发。请核对平台记录。")
                if st["projects"][pid]["approved"] != job["cut"]:
                    fail("该任务不属于当前定稿。")
                identifier = string(q.get("identifier"), 256)
                if job.get("identifier") and job["identifier"] != identifier:
                    fail("账号或应用标识与此前尝试不一致。请为其他账号新建任务。")
                job.update(state="uploading", identifier=identifier, detail="")
                st["rev"] += 1
            elif action != "refreshDelivery" or job["platform"] != "kuaishou" or current != "submitted":
                fail("当前任务不支持查询。")
        if action == "refreshDelivery":
            update(pid,job["id"], state=kuaishou_status(job,token))
        else:
            sent = False
            def submitting():
                nonlocal sent
                with db() as st:
                    if st["projects"][pid]["approved"] != job["cut"]:
                        fail("定稿已改变，投稿已停止。")
                    task = next(t for t in st["projects"][pid]["deliveries"] if t["id"] == job["id"])
                    task["state"] = "submitting"
                    st["rev"] += 1
                sent = True
            try:
                outcome = DIRECT[job["platform"]](job, token, folder/"film.mp4", folder/"cover.jpg", submitting)
            except Rejected as exc:
                outcome = {"state":"failed","detail":str(exc)}
            except Exception:
                outcome = ({"state":"uncertain","detail":"未收到完整回执。请先在官方后台核对作品。"} if sent
                           else {"state":"failed","detail":"上传未完成。请检查凭证、网络、定稿和素材，再重试。"})
            update(pid,job["id"],**outcome)
        with db() as st:
            return view(st)
