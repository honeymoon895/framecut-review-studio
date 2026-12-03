#!/usr/bin/env python3
"""Line-delimited stdio MCP server. Editing only; distribution stays in the app."""
import base64
import json
import sys
import os
sys.dont_write_bytecode=True
if sys.platform == "darwin":
    os.environ["PATH"]=os.environ.get("PATH","")+":/opt/homebrew/bin:/usr/local/bin"
if os.name == "nt":
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
from engine import db,view,frame,mutate
from service import CUT,obj,NUM,TEXT
TOOLS=[
 {"name":"read_project","description":"Read active project, assets, current cuts, revision, notes with source times and normalized regions, requirements and account preferences.","inputSchema":obj({})},
 {"name":"inspect_frame","description":"Read a source frame at a time in seconds. Inspect the footage before selecting a shot.","inputSchema":obj({"asset":TEXT,"at":NUM})},
 {"name":"submit_cut","description":"Save a new editable cut. Supply the read revision. Reuse unchanged clip IDs. captionY is normalized from top; empty caption means no overlay. Evidence links each supported requirement to a clip.","inputSchema":obj({"rev":{"type":"integer"},**CUT["properties"]})}]
def handle(m):
    method=m.get("method");params=m.get("params",{})
    if method=="initialize":
        proto=params.get("protocolVersion")
        return {"protocolVersion":proto if proto in ("2024-11-05","2025-03-26","2025-06-18","2025-11-25") else "2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"framecut","version":"0.1.0"}}
    if method=="ping":return {}
    if method=="tools/list":return {"tools":TOOLS}
    if method!="tools/call":raise KeyError(method)
    name=params["name"];q=params.get("arguments",{})
    try:
        if name=="submit_cut":
            st=mutate(dict(q,op="cut"));res={"rev":st["rev"],"version":st["project"]["versions"][-1]["number"]}
        else:
            with db() as st:state=view(st)
            p=state["project"]
            if name=="inspect_frame":
                data=frame(p,q["asset"],q["at"]);return {"content":[{"type":"image","mimeType":"image/jpeg","data":base64.b64encode(data).decode()}]}
            if name!="read_project":raise ValueError("Unknown tool")
            res={**{k:p[k] for k in ("id","title","assets","notes","requirements")},"current":p["versions"][-1],"preferences":state["prefs"].get(p["account"],[]),"rev":state["rev"]}
        return {"content":[{"type":"text","text":json.dumps(res,ensure_ascii=False)}]}
    except Exception as e:return {"isError":True,"content":[{"type":"text","text":str(e)}]}
for line in sys.stdin:
    try:
        m=json.loads(line)
        if "id" not in m:continue
        result={"result":handle(m)}
    except Exception as e:result={"error":{"code":-32601,"message":str(e)}}
    print(json.dumps({"jsonrpc":"2.0","id":m.get("id"),**result}),flush=True)
