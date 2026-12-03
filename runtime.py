"""Host-specific facilities used by the desktop service and standalone MCP process."""
import errno
import os
import shutil
from pathlib import Path

BASE = Path(__file__).resolve().parent
WINDOWS = os.name == "nt"
if WINDOWS:
    import msvcrt
    # Optional portable FFmpeg has to be visible to the MCP process as well.
    media_bin = BASE.parent / "bin"
    if media_bin.is_dir():
        os.environ["PATH"] = str(media_bin) + os.pathsep + os.environ.get("PATH", "")
else:
    import fcntl


def data_directory():
    if WINDOWS:
        default = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local") / "Framecut/data"
    else:
        default = Path.home() / "Library/Application Support/Framecut/data"
    return Path(os.environ.get("FRAMECUT_DATA", default))


def lock_file(file, wait=True):
    # Both OSes release the lock when this open file is closed, including on process exit.
    if WINDOWS:
        file.seek(0)
        try:
            msvcrt.locking(file.fileno(), msvcrt.LK_LOCK if wait else msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            if exc.errno in (errno.EACCES, errno.EDEADLK, errno.EAGAIN):
                raise BlockingIOError("另一个进程正在使用此工程。") from exc
            raise
    else:
        fcntl.flock(file, fcntl.LOCK_EX | (0 if wait else fcntl.LOCK_NB))


def codex_command():
    if not WINDOWS:
        return ["codex"] if shutil.which("codex") else []
    binary = shutil.which("codex.exe")
    if binary:
        return [binary]
    shim, node = shutil.which("codex.cmd"), shutil.which("node.exe")
    if shim and node:
        entry = Path(shim).parent / "node_modules/@openai/codex/bin/codex.js"
        if entry.is_file():
            return [node, str(entry)]
    return []


def powershell():
    return str(Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe")
