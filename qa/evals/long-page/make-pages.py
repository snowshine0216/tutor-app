#!/usr/bin/env python3
"""Made-up dense printed pages for the long-page eval (T159 part 2). No real worksheet.

Usage: python3 qa/evals/long-page/make-pages.py --out DIR [--truth-only]
Writes DIR/<sheet-id>.png and DIR/truth.json beside them. --truth-only needs no fonts and no Pillow.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CASES = os.path.join(HERE, "cases.json")
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(HERE, "pages")
PRINTED = ["/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Songti.ttc"]
W, H = 1400, 1980
INK = (25, 25, 25)
PAPER = (250, 248, 240)
RULE = (190, 185, 175)


def first_font(size):
    from PIL import ImageFont
    for path in PRINTED:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    raise SystemExit("no Chinese font found")


def wrap(draw, text, font, width):
    if draw.textlength(text, font=font) <= width:
        return [text]
    if " " in text and any(ch.isascii() and ch.isalpha() for ch in text):
        lines, cur = [], ""
        for word in text.split(" "):
            trial = f"{cur} {word}".strip()
            cur, lines = (trial, lines) if draw.textlength(trial, font=font) <= width else (word, [*lines, cur])
        return [*lines, cur] if cur else lines
    lines, cur = [], ""
    for ch in text:
        trial = cur + ch
        if draw.textlength(trial, font=font) <= width:
            cur = trial
        else:
            lines.append(cur)
            cur = ch
    return [*lines, cur] if cur else lines


def draw_math_24(sheet, f_title, f_sec, f_body):
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.text((70, 50), sheet["title"], font=f_title, fill=INK)
    d.line((70, 130, W - 70, 130), fill=RULE, width=2)

    qs = sheet["cases"]
    d.text((70, 155), "一、口算（第 1-12 题）", font=f_sec, fill=INK)
    y = 225
    for idx in range(0, 12, 2):
        for col in range(2):
            c = qs[idx + col]
            x = 90 + col * 640
            d.text((x, y), f"{c['label']}.  {c['sentence']}", font=f_body, fill=INK)
        y += 88

    d.line((70, y + 10, W - 70, y + 10), fill=RULE, width=2)
    y += 38
    d.text((70, y), "二、在○里填上“>”“<”或“=”（第 13-18 题）", font=f_sec, fill=INK)
    y += 70
    for idx in range(12, 18, 2):
        for col in range(2):
            c = qs[idx + col]
            expr = c["sentence"].split("：", 1)[-1]
            x = 90 + col * 640
            d.text((x, y), f"{c['label']}.  {expr}", font=f_body, fill=INK)
        y += 88

    d.line((70, y + 10, W - 70, y + 10), fill=RULE, width=2)
    y += 38
    d.text((70, y), "三、解决问题（第 19-21 题）", font=f_sec, fill=INK)
    y += 70
    for c in qs[18:21]:
        for line in wrap(d, f"{c['label']}.  {c['sentence']}", f_body, W - 180):
            d.text((90, y), line, font=f_body, fill=INK)
            y += 52
        y += 42

    d.line((70, y + 10, W - 70, y + 10), fill=RULE, width=2)
    y += 38
    stem = qs[21]["sentence"].split("(1)", 1)[0]
    d.text((70, y), f"四、看题回答（第 22 题）  {stem}", font=f_sec, fill=INK)
    y += 72
    for c in qs[21:24]:
        part = c["sentence"].split(stem, 1)[-1]
        d.text((100, y), part, font=f_body, fill=INK)
        y += 95

    assert y < H - 40, f"math-24 overflowed page: y={y} >= {H - 40}"
    path = os.path.join(OUT, f"{sheet['id']}.png")
    img.save(path, optimize=True)
    return path


def draw_english_18(sheet, f_title, f_sec, f_body):
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.text((70, 50), sheet["title"], font=f_title, fill=INK)
    d.line((70, 130, W - 70, 130), fill=RULE, width=2)

    qs = sheet["cases"]
    d.text((70, 155), "Part A: Choose the right answer (1-10)", font=f_sec, fill=INK)
    y = 225
    col_w = 600
    for idx in range(0, 10, 2):
        row_h = 0
        for col in range(2):
            c = qs[idx + col]
            x = 80 + col * 640
            cy = y
            for line in wrap(d, f"{c['label']}. {c['sentence']}", f_body, col_w):
                d.text((x, cy), line, font=f_body, fill=INK)
                cy += 44
            d.text((x + 28, cy + 4), "     ".join(c["options"]), font=f_body, fill=INK)
            cy += 52
            row_h = max(row_h, cy - y)
        y += row_h + 44

    d.line((70, y + 8, W - 70, y + 8), fill=RULE, width=2)
    y += 38
    d.text((70, y), "Part B: Fill in the blank (11-18)", font=f_sec, fill=INK)
    y += 72
    for idx in range(10, 18, 2):
        row_h = 0
        for col in range(2):
            c = qs[idx + col]
            x = 80 + col * 640
            cy = y
            for line in wrap(d, f"{c['label']}. {c['sentence']}", f_body, col_w):
                d.text((x, cy), line, font=f_body, fill=INK)
                cy += 46
            row_h = max(row_h, cy - y)
        y += row_h + 78

    assert y < H - 40, f"english-18 overflowed page: y={y} >= {H - 40}"
    path = os.path.join(OUT, f"{sheet['id']}.png")
    img.save(path, optimize=True)
    return path


def truth_of(sheet):
    return {
        "id": sheet["id"],
        "subject": sheet["subject"],
        "questions": [
            {"label": c["label"], "sentence": c["sentence"], "options": c["options"], "answer": c["answer"], "check": c["check"]}
            for c in sheet["cases"]
        ],
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    loaded = json.load(open(CASES, encoding="utf8"))
    truth = [truth_of(sheet) for sheet in loaded["sheets"]]
    json.dump(truth, open(os.path.join(OUT, "truth.json"), "w", encoding="utf8"), ensure_ascii=False, indent=2)
    if "--truth-only" in sys.argv:
        return
    f_title, f_sec, f_body = first_font(48), first_font(34), first_font(30)
    drawers = {"math-24": draw_math_24, "english-18": draw_english_18}
    print("\n".join(drawers[s["id"]](s, f_title, f_sec, f_body) for s in loaded["sheets"]))


if __name__ == "__main__":
    main()
