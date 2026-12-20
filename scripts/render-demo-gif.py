from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs" / "assets"
SESSION = ASSETS / "demo-session.jsonl"


def load_events() -> list[dict]:
    events = []
    for line in SESSION.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            events.append(json.loads(line))
    return events


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        Path(r"C:\Windows\Fonts\msyh.ttc"),
        Path(r"C:\Windows\Fonts\consola.ttf"),
        Path(r"C:\Windows\Fonts\arial.ttf"),
    ):
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


def frame(title: str, lines: list[str], accent: str) -> Image.Image:
    image = Image.new("RGB", (1280, 720), "#0f172a")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 1280, 72), fill="#111827")
    draw.text((32, 20), "dsh-quality-guard  ·  本地模拟模型", fill="#93c5fd", font=font(28))
    draw.text((32, 100), title, fill=accent, font=font(32))
    y = 170
    body = font(22)
    for line in lines:
        draw.text((40, y), line[:90], fill="#e5e7eb", font=body)
        y += 36
    draw.text((32, 670), "真实 dsh 会话回放，不是手工示意图", fill="#94a3b8", font=font(18))
    return image


def main() -> None:
    events = load_events()
    frames: list[Image.Image] = []
    writes = [event for event in events if event.get("type") == "tool_call" and event.get("tool") == "write"]
    frames.append(frame("1. 安装插件后，dsh 自动加载质量护栏", [
        "profile: headless",
        "模型：本地模拟服务",
        "任务：创建 demo.py",
    ], "#f8fafc"))
    if writes:
        bad = writes[0].get("input", {}).get("content", "")
        frames.append(frame("2. 模型写入违规函数", [
            "write demo.py",
            *bad.splitlines(),
            "参数个数 6，超过阈值 5",
        ], "#fca5a5"))
    frames.append(frame("3. 护栏拦截并要求修复", [
        "诊断已送回模型",
        "函数 run 参数个数 6 超过 5",
        "回合不能在违规状态下结束",
    ], "#fcd34d"))
    if len(writes) > 1:
        good = writes[1].get("input", {}).get("content", "")
        frames.append(frame("4. 模型按诊断完成修复", [
            "write demo.py",
            *good.splitlines(),
            "参数个数回到 5，检查通过",
        ], "#86efac"))
    final = next((event.get("text", "") for event in events if event.get("type") == "final"), "completed")
    frames.append(frame("5. 复检通过，回合结束", [
        final,
        "本轮只处理新增或修改的函数",
        "历史问题不会拦住当前回合",
    ], "#86efac"))

    ASSETS.mkdir(parents=True, exist_ok=True)
    frames[0].save(ASSETS / "demo-start.png")
    frames[min(1, len(frames) - 1)].save(ASSETS / "demo-violation.png")
    frames[-1].save(ASSETS / "demo-fixed.png")
    frames[0].save(
        ASSETS / "demo.gif",
        save_all=True,
        append_images=frames[1:],
        duration=1400,
        loop=0,
    )
    print(f"wrote {len(frames)} frames")


if __name__ == "__main__":
    main()
