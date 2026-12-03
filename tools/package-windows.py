"""Cross-compile the x64 Windows launcher and package the shared desktop services."""
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile


def build():
    root = Path(__file__).resolve().parents[1]
    native = root / "native/windows"
    release = "Framecut-Windows-x64"
    with tempfile.TemporaryDirectory(dir=root) as directory:
        stage = Path(directory)
        binary = stage / "Framecut.exe"
        env = dict(os.environ, GOOS="windows", GOARCH="amd64", CGO_ENABLED="0",
                   GOTOOLCHAIN="local", GOPROXY="off")
        subprocess.run(["go","build","-trimpath","-ldflags=-s -w","-buildvcs=false","-o",str(binary),"."],
                       cwd=native, env=env, check=True)
        packed = stage / (release + ".zip")
        with zipfile.ZipFile(packed,"w",zipfile.ZIP_DEFLATED) as archive:
            archive.write(binary, release+"/Framecut.exe")
            for name in ["Install-dependencies.cmd","使用说明.txt"]:
                data = (native/name).read_text(encoding="utf-8").replace("\n","\r\n")
                archive.writestr(release+"/"+name,data.encode("utf-8-sig" if name.endswith("txt") else "ascii"))
            for name in ["engine.py","runtime.py","service.py","mcp.py","publish.py","platforms.py"]:
                archive.write(root/name,release+"/resources/"+name)
            for name in ["caption.ps1", "smoke.py"]:
                archive.write(native/name,release+"/resources/"+name)
            for asset in sorted((root/"ui").rglob("*")):
                if asset.is_file() and not any(p.startswith(".") for p in asset.relative_to(root).parts):
                    archive.write(asset,release+"/resources/"+asset.relative_to(root).as_posix())
        dest = root / packed.name
        os.replace(packed,dest)
        print(dest)


if __name__ == "__main__":
    build()
