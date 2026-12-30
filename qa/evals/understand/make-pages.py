#!/usr/bin/env python3
"""Made-up printed pages for the understand eval (T151). No real worksheet.

Usage: python3 qa/evals/understand/make-pages.py --out DIR [--truth-only]
Writes DIR/<sheet-id>.png and DIR/truth.json beside them. --truth-only needs no fonts and no Pillow.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CASES = os.path.join(HERE, "cases.json")
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(HERE, "pages")
PRINTED = ["/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Songti.ttc"]


def first_font(size):
    from PIL import ImageFont
    for path in PRINTED:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    raise SystemExit("no Chinese font found")


def wrap(draw, text, font, width):
    if draw.textlength(text, font=font) <= width:
        return [text]
    words = text.split(" ")
    if len(words) == 1:
        return [text[i:i + 18] for i in range(0, len(text), 18)]
    lines, current = [], ""
    for word in words:
        trial = f"{current} {word}".strip()
        current, lines = (trial, lines) if draw.textlength(trial, font=font) <= width else (word, [*lines, current])
    return [*lines, current] if current else lines


def draw_page(sheet, font, title_font):
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (1100, 1500), (250, 248, 240))
    draw = ImageDraw.Draw(img)
    draw.text((70, 50), sheet["title"], font=title_font, fill=(30, 30, 30))
    y = 160
    for i, case in enumerate(sheet["cases"], 1):
        for line in wrap(draw, f"{i}.  {case['sentence']}", font, 960):
            draw.text((70, y), line, font=font, fill=(25, 25, 25))
            y += 52
        if case["options"]:
            draw.text((110, y), "    ".join(case["options"]), font=font, fill=(25, 25, 25))
            y += 52
        y += 36
    path = os.path.join(OUT, f"{sheet['id']}.png")
    img.save(path, optimize=True)
    return path


def truth_of(sheet):
    return {
        "id": sheet["id"],
        "subject": sheet["subject"],
        "questions": [
            {"id": c["id"], "sentence": c["sentence"], "options": c["options"], "answer": c["answer"], "check": c["check"]}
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
    font, title = first_font(40), first_font(52)
    print("\n".join(draw_page(sheet, font, title) for sheet in loaded["sheets"]))


if __name__ == "__main__":
    main()
