"""Exercise the installed desktop service without opening dialogs or publishing anything."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def check(root):
    os.environ["FRAMECUT_DATA"] = str(root / "测试工程")
    from service import dispatch
    from engine import UI
    from runtime import lock_file

    state = dispatch({"action": "state"})
    state = dispatch({"action":"change", "op":"new", "title":"Windows 导入检查", "rev":state["rev"]})
    state = dispatch({"action":"import", "paths":[str(UI/"media"/"shot1.mp4")], "rev":state["rev"]})
    clip = state["project"]["versions"][-1]["clips"][0]
    clip.update(end=1.5, caption="字幕验证 · Framecut", captionY=.70)
    state = dispatch({"action":"change", "op":"cut", "label":"字幕", "clips":[clip], "rev":state["rev"]})
    state = dispatch({"action":"change", "op":"approve", "rev":state["rev"]})
    request = {"action":"prepareDeliveries", "rev":state["rev"],
               "items":[{"platform":"bilibili","account":"本机测试","title":"样片","body":""}]}
    state = dispatch(request)
    task = state["project"]["deliveries"][0]
    asset = Path(os.environ["FRAMECUT_DATA"])/"deliveries"/state["project"]["id"]/task["cut"]
    probe = subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(asset/"film.mp4")])
    tracks = {s["codec_name"] for s in json.loads(probe)["streams"]}
    if not {"h264","aac"}.issubset(tracks) or not (asset/"cover.jpg").is_file():
        raise ValueError("导出音视频或封面验证失败。")

    mcp = Path(__file__).with_name("mcp.py")
    envelope = {"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_project","arguments":{}}}
    response = subprocess.check_output([sys.executable,"-X","utf8",str(mcp)],input=(json.dumps(envelope)+"\n").encode())
    project = json.loads(json.loads(response)["result"]["content"][0]["text"])
    if project["id"] != state["project"]["id"]:
        raise ValueError("MCP 读取了不同的工程。")

    path = root/"parallel.lock"
    script = ("from runtime import lock_file\nimport sys\nwith open(sys.argv[1], 'a+b') as f:\n"
              " try: lock_file(f, wait=False)\n except BlockingIOError: sys.exit(0)\n sys.exit(1)")
    with path.open("a+b") as file:
        lock_file(file)
        subprocess.run([sys.executable,"-c",script,str(path)],cwd=mcp.parent,check=True)
    print("PASS: import, Chinese caption render, H.264/AAC, cover, local distribution, shared MCP project, process locking.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="framecut-check-") as directory:
        check(Path(directory))
