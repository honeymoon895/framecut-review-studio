"""Local project storage, media preparation and editing operations for Framecut."""
import base64
import copy
from runtime import WINDOWS, codex_command, data_directory, lock_file, powershell
import json
import math
import os
import shutil
import subprocess
import tempfile
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA = data_directory()
UI = Path(os.environ.get("FRAMECUT_UI", BASE / "ui"))
TITLES = ["封套与黑胶", "唱片标签特写", "唱片全景", "封套收尾"]
def uid(): return uuid.uuid4().hex[:12]
def fail(msg): raise ValueError(msg)
def version(p, label, clips, evidence=None):
    return {"id":uid(),"number":len(p["versions"])+1,"label":label,"clips":copy.deepcopy(clips),"evidence":copy.deepcopy(evidence or []),"time":int(time.time())}
def project(title, demo=False):
    p={"id":uid(),"title":title,"assets":[],"versions":[],"notes":[],"requirements":[],"reviewed":[],"approved":None,"account":"默认账号"}
    clips=[]
    if demo:
        for i,name in enumerate(TITLES,1):
            p["assets"].append({"id":f"s{i}","title":name,"duration":6,"src":f"media/shot{i}.mp4","poster":f"media/shot{i}.jpg"})
            clips.append({"id":f"c{i}","asset":f"s{i}","start":0,"end":[4,3,4,3][i-1],"volume":1})
        p["requirements"]=[{"id":"r1","text":"开头直接展示唱片与封套"},{"id":"r2","text":"保留唱片标签的清晰特写"},{"id":"r3","text":"片长控制在 15 秒以内"}]
    evidence=[{"requirement":f"r{i}","clip":f"c{j}","reason":description} for i,j,description in [(1,1,"开场同时呈现封套与唱片。"),(2,2,"第二镜头可查看橙色唱片标签。"),(3,4,"初剪总时长 14 秒。")]] if demo else []
    p["versions"].append(version(p,"示例初剪" if demo else "新建工程",clips,evidence))
    return p
@contextmanager
def db():
    DATA.mkdir(parents=True,exist_ok=True)
    with (DATA/"state.lock").open("a+b") as lock:
        lock_file(lock)
        path=DATA/"projects.json"
        if path.exists(): state=json.loads(path.read_text(encoding="utf-8"))
        else:
            p=project("After Hours · 黑胶唱片短片",True)
            state={"rev":0,"active":p["id"],"projects":{p["id"]:p},"prefs":{"默认账号":[]}}
        old=json.dumps(state,ensure_ascii=False)
        yield state
        new=json.dumps(state,ensure_ascii=False)
        if new!=old or not path.exists():
            temp=path.with_suffix(".tmp"); temp.write_text(new,encoding="utf-8");os.replace(temp,path)
def view(state):
    p=state["projects"][state["active"]]
    return {"rev":state["rev"],"project":p,"projects":[{"id":v["id"],"title":v["title"]} for v in state["projects"].values()],"prefs":state["prefs"],"codex":bool(codex_command())}
def check(state,q):
    if q.get("rev")!=state["rev"]: fail("工程已更新，请查看最新版本后再操作。")
def string(x,limit=500):
    if not isinstance(x,str) or not x.strip() or len(x)>limit: fail("文字为空或过长。")
    return x.strip()
def number(n,low,high):
    if type(n) not in (int,float) or not math.isfinite(n) or not low<=n<=high: fail("时间、音量或位置超出范围。")
    return round(n,4)
def normalize(p,clips,evidence):
    if not isinstance(clips,list) or not 1<=len(clips)<=240: fail("时间线需要 1 至 240 个镜头。")
    assets={a["id"]:a for a in p["assets"]}; out=[]; ids=set()
    for c in clips:
        cid=string(c["id"],80);a=assets.get(c.get("asset"))
        if not a or cid in ids: fail("素材不存在或镜头 ID 重复。")
        lo=number(c["start"],0,a["duration"]);hi=number(c["end"],0,a["duration"])
        if hi-lo<1/24: fail("镜头不足一帧。")
        ids.add(cid);out.append(dict(id=cid,asset=a["id"],start=lo,end=hi,volume=number(c.get("volume",1),0,1)))
        if c.get("caption"):
            out[-1]["caption"]=string(c["caption"],80);out[-1]["captionY"]=number(c.get("captionY",.82),.1,.9)
    expected={r["id"] for r in p["requirements"]}; proof=[]
    for e in evidence:
        if e["requirement"] not in expected or e["clip"] not in ids: fail("审片依据引用了无效镜头或要求。")
        proof.append({"requirement":e["requirement"],"clip":e["clip"],"reason":string(e["reason"])})
    return out,proof
def apply(p,label,clips,evidence):
    clips,evidence=normalize(p,clips,evidence)
    p["versions"].append(version(p,string(label,100),clips,evidence));p["approved"]=None;p["reviewed"]=[]
def mutate(q):
    with db() as st:
        check(st,q);p=st["projects"][st["active"]];v=p["versions"][-1];op=q["op"]
        if op=="new":
            new=project(string(q["title"],100));st["projects"][new["id"]]=new;st["active"]=new["id"]
        elif op=="switch":
            if q["id"] not in st["projects"]: fail("找不到工程。")
            st["active"]=q["id"]
        elif op=="cut": apply(p,q["label"],q["clips"],q.get("evidence",[]))
        elif op=="note":
            c=next((c for c in v["clips"] if c["id"]==q["clip"]),None)
            if not c: fail("请选择一个镜头。")
            rect=q.get("rect")
            if rect is not None:
                if not isinstance(rect,list) or len(rect)!=4: fail("圈选区域无效。")
                rect=[number(x,0,1) for x in rect]
                if rect[0]+rect[2]>1.001 or rect[1]+rect[3]>1.001: fail("圈选区域越界。")
            p["notes"].append(dict(id=uid(),text=string(q["text"]),clip=c["id"],asset=c["asset"],at=number(q["at"],c["start"],c["end"]),rect=rect,version=v["id"],done=False))
            p["approved"]=None
        elif op=="resolve":
            n=next((x for x in p["notes"] if x["id"]==q["id"]),None)
            if not n: fail("批注不存在。")
            n["done"]=not n["done"];p["approved"]=None
        elif op=="requirement":
            p["requirements"].append({"id":uid(),"text":string(q["text"])});p["approved"]=None
        elif op=="review":
            k=q["id"]
            if not any(r["id"]==k for r in p["requirements"]):fail("要求不存在。")
            if k in p["reviewed"]:p["reviewed"].remove(k)
            else:p["reviewed"].append(k)
            p["approved"]=None
        elif op=="approve":
            if not v["clips"]:fail("请先导入素材。")
            p["approved"]=v["id"]
        elif op=="account":
            p["account"]=string(q["name"],80);st["prefs"].setdefault(p["account"],[])
        elif op=="pref":
            rules=st["prefs"].setdefault(p["account"],[]);rule=string(q["text"])
            if q.get("remove"):
                if rule in rules:rules.remove(rule)
            elif rule not in rules:rules.append(rule)
        else:fail("未知操作。")
        st["rev"]+=1;return view(st)
def run(args,timeout=600,input_data=None):
    try:
        proc=subprocess.run(args,input=input_data,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    except FileNotFoundError:
        if WINDOWS and args[0] in ("ffmpeg","ffprobe"):
            fail("找不到 "+args[0]+"。请运行 Install-dependencies.cmd，再从资源管理器重新启动 Framecut.exe。")
        raise
    if proc.returncode: fail(proc.stderr.decode(errors="replace")[-1400:] or "媒体处理失败。")
    return proc.stdout
def source(a):
    return (UI/a["src"]) if a["src"].startswith("media/") else (DATA/"media"/Path(a["src"]).name)
def import_media(q):
    with db() as st:check(st,q);pid=st["active"]
    media=DATA/"media";media.mkdir(exist_ok=True)
    records=[]
    created=[]
    try:
        for name in q["paths"]:
            path=Path(name);aid=uid(); dest=media/(aid+".mp4")
            created.extend([dest,media/(aid+".jpg")])
            meta=json.loads(run(["ffprobe","-v","error","-show_streams","-of","json",str(path)]))
            if not any(x["codec_type"]=="video" for x in meta["streams"]):fail("素材没有视频轨道。")
            audio=any(x["codec_type"]=="audio" for x in meta["streams"])
            args=["ffmpeg","-v","error","-y","-i",str(path)]
            if not audio:args+=["-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
            args+=["-map","0:v:0","-map","0:a:0" if audio else "1:a:0","-vf","scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24","-af","apad","-shortest","-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-crf","19","-c:a","aac","-ar","48000","-ac","2","-movflags","+faststart",str(dest)]
            run(args,1800)
            duration=float(run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=duration","-of","csv=p=0",str(dest)]).strip())
            run(["ffmpeg","-v","error","-y","-i",str(dest),"-frames:v","1",str(media/(aid+".jpg"))])
            records.append(dict(id=aid,title=path.stem,duration=duration,src="../data/media/"+aid+".mp4",poster="../data/media/"+aid+".jpg"))
        with db() as st:
            if st["active"]!=pid:fail("当前工程已切换，请重新导入。")
            p=st["projects"][pid];p["assets"].extend(records);clips=p["versions"][-1]["clips"].copy()
            clips += [dict(id=uid(),asset=a["id"],start=0,end=a["duration"],volume=1) for a in records]
            apply(p,"导入素材",clips,[]);st["rev"]+=1;return view(st)
    except Exception:
        for path in created:path.unlink(missing_ok=True)
        raise
def frame(p,aid,at):
    a=next((a for a in p["assets"] if a["id"]==aid),None)
    if not a:fail("找不到素材。")
    point=min(number(at,0,a["duration"]),max(0,a["duration"]-1/24))
    return run(["ffmpeg","-loglevel","error","-ss",str(point),"-i",str(source(a)),"-frames:v","1","-vf","scale=640:-2","-f","image2pipe","-vcodec","mjpeg","pipe:1"])
def export_video(q):
    with db() as st:
        check(st,q);p=st["projects"][st["active"]];v=p["versions"][-1]
    if not v["clips"]:fail("时间线为空。")
    assets={a["id"]:a for a in p["assets"]}
    dest=Path(q["path"])
    with tempfile.TemporaryDirectory(dir=dest.parent) as work:
        work=Path(work);lst=[]
        for i,c in enumerate(v["clips"]):
            fname=f'{i}.mp4'
            args=["ffmpeg","-v","error","-y","-ss",str(c["start"]),"-i",str(source(assets[c["asset"]]))]
            if c.get("caption"):
                overlay=work/"caption.png"
                if WINDOWS:
                    script=(BASE/"caption.ps1").read_text(encoding="utf-8")
                    payload=json.dumps({"text":c["caption"],"y":c["captionY"],"path":str(overlay)})
                    run([powershell(),"-NoProfile","-NonInteractive","-Command",script],input_data=payload.encode("ascii"))
                else:
                    host=os.environ.get("FRAMECUT_HOST") or str(BASE.parent/"MacOS/Framecut")
                    run([host,"--caption",str(overlay),c["caption"],str(c["captionY"])])
                args+=["-i",str(overlay),"-filter_complex","[0:v]scale=960:540,setsar=1,fps=24[v];[v][1:v]overlay=0:0[out]","-map","[out]","-map","0:a:0"]
            else:args+=["-vf","scale=960:540,setsar=1,fps=24"]
            run(args+["-t",str(c["end"]-c["start"]),"-af",f"volume={c['volume']}","-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-ac","2",str(work/fname)])
            lst.append(f"file '{fname}'")
        (work/"cuts.txt").write_text("\n".join(lst));final=work/"out.mp4"
        run(["ffmpeg","-v","error","-f","concat","-safe","1","-i",str(work/"cuts.txt"),"-c","copy","-movflags","+faststart",str(final)])
        os.replace(final,dest)
    return {"path":str(dest),"version":v["number"]}
