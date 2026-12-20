"""Capture two paused demo states in a private Windows console (Python + Pillow).

For each n in (1, 2), demo.mjs writes n.ready in QG_CAPTURE_DIR after
printing its output, then waits for this script to create n.done.
"""

import argparse
import base64
import ctypes as ct
from ctypes import wintypes as wt
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs" / "assets"
NAMES = ("intercept.png", "verified.png")
COLS, ROWS = 108, 30
PROBE = r"""
foreach ($n in 1, 2) {
    Clear-Host
    Write-Host '中文字体质量检查中文字体质量检查' -ForegroundColor White
    Write-Host "Windows PowerShell  /  capture probe $n" -ForegroundColor Cyan
    [IO.File]::WriteAllText("$env:QG_CAPTURE_DIR\$n.ready", '')
    while (!(Test-Path -LiteralPath "$env:QG_CAPTURE_DIR\$n.done")) {
        Start-Sleep -Milliseconds 50
    }
}
"""


def api(dll, name, result, *args):
    fn = getattr(dll, name)
    fn.restype, fn.argtypes = result, args
    return fn


def check(value):
    if not value:
        raise ct.WinError(ct.get_last_error())
    return value


def configure_console(kernel, output):
    class Font(ct.Structure):
        _fields_ = [("size", wt.ULONG), ("index", wt.DWORD), ("cell", wt._COORD),
                    ("family", wt.UINT), ("weight", wt.UINT), ("face", wt.WCHAR * 32)]

    # The legacy console needs a CJK-capable fixed-pitch font.
    import msvcrt
    handle = wt.HANDLE(msvcrt.get_osfhandle(output.fileno()))
    check(kernel.SetConsoleOutputCP(936))
    font = Font(ct.sizeof(Font), 0, wt._COORD(0, 20), 54, 400, "新宋体")
    check(kernel.SetCurrentConsoleFontEx(handle, False, ct.byref(font)))


def snapshot(hwnd):
    """Print only the console HWND into a memory bitmap. Never copy desktop pixels."""
    user = ct.WinDLL("user32", use_last_error=True)
    gdi = ct.WinDLL("gdi32", use_last_error=True)
    rect = wt.RECT()
    check(api(user, "GetWindowRect", wt.BOOL, wt.HWND, ct.POINTER(wt.RECT))(hwnd, ct.byref(rect)))
    width, height = rect.right - rect.left, rect.bottom - rect.top
    origin = wt.POINT()
    check(api(user, "ClientToScreen", wt.BOOL, wt.HWND, ct.POINTER(wt.POINT))(hwnd, ct.byref(origin)))
    # A top-down 32-bit DIB needs no screen DC, even for bitmap allocation.
    header = (wt.DWORD * 10)(40, width, -height, (32 << 16) | 1)
    bits = ct.c_void_p()
    dc = check(api(gdi, "CreateCompatibleDC", wt.HDC, wt.HDC)(None))
    bitmap = old = None
    try:
        create = api(gdi, "CreateDIBSection", wt.HBITMAP, wt.HDC, ct.c_void_p, wt.UINT,
                     ct.POINTER(ct.c_void_p), wt.HANDLE, wt.DWORD)
        bitmap = check(create(dc, header, 0, ct.byref(bits), None, 0))
        select = api(gdi, "SelectObject", wt.HANDLE, wt.HDC, wt.HANDLE)
        old = check(select(dc, bitmap))
        check(api(user, "PrintWindow", wt.BOOL, wt.HWND, wt.HDC, wt.UINT)(hwnd, dc, 2))
        gdi.GdiFlush()
        pixels = ct.string_at(bits, width * height * 4)
        frame = Image.frombytes("RGB", (width, height), pixels, "raw", "BGRX")
    finally:
        if old:
            select(dc, old)
        if bitmap:
            gdi.DeleteObject(wt.HBITMAP(bitmap))
        gdi.DeleteDC(wt.HDC(dc))
    client = wt.RECT()
    check(api(user, "GetClientRect", wt.BOOL, wt.HWND, ct.POINTER(wt.RECT))(hwnd, ct.byref(client)))
    x, y = origin.x - rect.left, origin.y - rect.top
    body = frame.crop((x, y, x + client.right, y + client.bottom))
    if body.getcolors(1) is not None:
        raise RuntimeError("PrintWindow returned an empty console; use an interactive Windows desktop.")
    return frame, body, y


def check_glyphs(body):
    # A repeated phrase must match pixel for pixel at the expected cell pitch;
    # empty or repeated missing-glyph boxes must not pass as Chinese text.
    w, h = body.width // COLS, body.height // ROWS
    phrase = body.crop((0, 0, 16 * w, h))
    if phrase != body.crop((16 * w, 0, 32 * w, h)):
        raise RuntimeError("CJK rendering does not match the expected double-width console cells.")
    glyphs = [phrase.crop((i * 2 * w, 0, (i + 1) * 2 * w, h)) for i in range(8)]
    visible = {g.tobytes() for g in glyphs if g.getcolors(1) is None}
    if len(visible) != len(glyphs):
        raise RuntimeError(f"Only {len(visible)}/8 distinct visible CJK glyphs ({body.size}, cell {w}x{h}).")


def crop_console(frame, body, client_top):
    """Drop the empty black tail so the homepage image stays on the diagnostic text."""
    pixels = body.load()
    last = 0
    right = max(1, body.width - 80)
    for y in range(body.height):
        for x in range(0, right, 3):
            red, green, blue = pixels[x, y]
            if red > 28 or green > 28 or blue > 28:
                last = y
                break
    bottom = min(frame.height, client_top + last + 28)
    if bottom < client_top + 80:
        raise RuntimeError("Console crop removed the diagnostic text.")
    return frame.crop((0, 0, frame.width, bottom))


def pad_bottom(frame, height):
    if frame.height == height:
        return frame
    canvas = Image.new("RGB", (frame.width, height), (12, 12, 12))
    canvas.paste(frame, (0, 0))
    return canvas


def wait_ready(process, marker):
    deadline = time.monotonic() + 120
    while not marker.is_file():
        if process.poll() is not None:
            raise RuntimeError(f"PowerShell exited ({process.returncode}) before {marker.name}.")
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Timed out waiting for {marker.name}.")
        time.sleep(0.05)
    time.sleep(0.25)  # Allow conhost to paint the final output.


def worker(probe):
    # Called only in the CREATE_NEW_CONSOLE process. GetConsoleWindow never
    # searches by title or looks at the active window, even if focus changes.
    kernel = ct.WinDLL("kernel32", use_last_error=True)
    ct.windll.user32.SetProcessDPIAware()
    hwnd = check(api(kernel, "GetConsoleWindow", wt.HWND)())
    if not ct.windll.user32.IsWindowVisible(wt.HWND(hwnd)):
        raise RuntimeError("A visible classic Windows console (conhost) is required.")
    folder = Path(os.environ["QG_CAPTURE_DIR"])
    script = f"""
$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Windows PowerShell - quality-guard'
[Console]::SetWindowSize([Math]::Min([Console]::WindowWidth,{COLS}),[Math]::Min([Console]::WindowHeight,{ROWS}))
[Console]::SetBufferSize({COLS},{ROWS})
[Console]::SetWindowSize({COLS},{ROWS})
Clear-Host
""" + (PROBE if probe else "node scripts/demo.mjs\nexit $LASTEXITCODE")
    encoded = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    frames = []
    bodies = []
    client_tops = []
    first_body = None
    with open("CONIN$", "rb", buffering=0) as inp, open("CONOUT$", "wb", buffering=0) as out:
        configure_console(kernel, out)
        process = subprocess.Popen(
            [shell, "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
            stdin=inp, stdout=out, stderr=subprocess.STDOUT,
        )
        try:
            for n in (1, 2):
                wait_ready(process, folder / f"{n}.ready")
                if process.poll() is not None or kernel.GetConsoleWindow() != hwnd:
                    raise RuntimeError("Lost the private PowerShell console.")
                frame, body, client_top = snapshot(hwnd)
                if probe:
                    check_glyphs(body)
                if n == 1:
                    first_body = body
                elif first_body == body or frame.size != frames[0].size:
                    raise RuntimeError("Expected two distinct console contents of the same size.")
                frames.append(frame)
                bodies.append(body)
                client_tops.append(client_top)
                (folder / f"{n}.done").touch(exist_ok=False)
            if process.wait(timeout=30) != 0:
                raise RuntimeError(f"PowerShell exited with status {process.returncode}.")
        finally:
            if process.poll() is None:
                taskkill = Path(os.environ["SystemRoot"]) / "System32/taskkill.exe"
                subprocess.run([taskkill, "/PID", str(process.pid), "/T", "/F"], check=True)
    stills = [crop_console(frame, body, top) for frame, body, top in zip(frames, bodies, client_tops)]
    height = max(frame.height for frame in stills)
    motion = [pad_bottom(frame, height) for frame in stills]
    for name, frame in zip(NAMES, stills):
        frame.save(folder / name)
    motion[0].save(folder / "terminal.gif", save_all=True, append_images=motion[1:],
                   duration=3500, loop=0)
    with Image.open(folder / "terminal.gif") as gif:
        if gif.n_frames != 2:
            raise RuntimeError("The captured GIF does not contain two frames.")
        print(f"Captured {gif.n_frames} frames, {gif.width}x{gif.height}.")
    print("Stills " + ", ".join(f"{frame.width}x{frame.height}" for frame in stills) + ".")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe", action="store_true",
                        help="Test PowerShell and Chinese glyphs without running the demo or publishing images.")
    args = parser.parse_args()
    if sys.platform != "win32":
        parser.error("Windows 10 with a visible classic console is required.")
    with tempfile.TemporaryDirectory(prefix="quality-guard-") as tmp:
        # Redirect Python diagnostics back to this caller. PowerShell alone
        # writes to the newly allocated console through CONOUT$.
        result = subprocess.run(
            [sys.executable, "-c", "import runpy,sys; runpy.run_path(sys.argv[1])['worker'](sys.argv[2]=='probe')",
             str(Path(__file__).resolve()), "probe" if args.probe else "demo"],
            creationflags=subprocess.CREATE_NEW_CONSOLE, cwd=ROOT,
            env={**os.environ, "QG_CAPTURE_DIR": tmp, "PYTHONIOENCODING": "utf-8"},
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8",
        )
        print(result.stdout, end="")
        if result.returncode:
            raise SystemExit(result.returncode)
        if args.probe:
            print("Probe passed: 8 distinct visible Chinese glyphs per frame; no demo or repo images.")
            return
        ASSETS.mkdir(parents=True, exist_ok=True)
        for name in (*NAMES, "terminal.gif"):
            (ASSETS / name).write_bytes((Path(tmp) / name).read_bytes())
            print(f"Wrote docs/assets/{name}")


if __name__ == "__main__":
    main()
