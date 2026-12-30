#!/usr/bin/env python3
"""Synthetic Grade 1 worksheets for the fake-mode server and evals (T43). No real child's handwriting is used.

Each sheet has a distinct pixel size: the web app re-encodes photos as JPEG (web/src/photo.ts), so bytes change but the
size does not (all sides stay under its 1600 px limit). The fake brain matches a photo by hash, then by size.

Usage: python3 qa/fixtures/make-images.py   (writes qa/fixtures/images/*.png and MANIFEST.json)
"""
import glob
import hashlib
import json
import os
import sys
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SEED = 20261211
# --out DIR writes elsewhere: the pre-commit hook regenerates into a temp folder and compares bytes (QD16).
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")

PRINTED = ["/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Songti.ttc"]
HAND = sorted(glob.glob("/System/Library/AssetsV2/*/*/AssetData/Kaiti.ttc")) + sorted(glob.glob("/System/Library/AssetsV2/*/*/AssetData/Kai.ttf")) + PRINTED

# (question as printed, what she "wrote", x of the answer). A question past the right edge is cut off on purpose.
SHEETS = {
    "sheet-1.png": {"size": (1000, 1400), "title": "加法练习", "rows": [
        ("1.  8 + 5 =", "13"), ("2.  7 + 6 =", "12"), ("3.  9 + 4 =", "13"), ("4.  15 - 9 =", "6"), ("5.  9 ○ 6 + 4", "<"),
    ]},
    "sheet-2.png": {"size": (1000, 1300), "title": "减法和填空", "rows": [
        ("1.  12 - 5 =", "8"), ("2.  14 - (    ) = 8", "6"), ("3.  十三写作 (    )", "13"), ("4.  6 + 7 =", "13"), ("5.  10 ○ 3 + 8", ">"),
    ]},
    "sheet-3.png": {"size": (1000, 1200), "title": "口算", "rows": [
        ("1.  5 + 3 =", "8"), ("2.  11 - 2 =", "9"), ("3.  4 + 9 =", "12"), ("4.  小明有16个苹果，吃了7个，还剩几个苹果呢？", ""),
    ]},
    # 语文 (J6): pinyin → character, and a character → pinyin. Item 3 has the wrong tone, item 4 the wrong character.
    "sheet-4.png": {"size": (1000, 1100), "title": "语文：拼音和写字", "rows": [
        ("1.  shān (    )", "山"), ("2.  mù (    )", "木"), ("3.  给“大”注音 (    )", "dā"), ("4.  tián (    )", "由"),
    ]},
    # Word problems (J10): each has two steps, 算式 and 答, under one question number. Drawn last, so sheets 1-4 keep
    # their bytes; a wider answer box for the formulas, and under 1600 px tall (the web app shrinks larger photos).
    "sheet-5.png": {"size": (1000, 1500), "title": "解决问题", "answer_width": 320, "row_gap": 175, "rows": [
        ("1.  树上有15只鸟，飞走6只。", ""), ("     算式：", "15-6=9"), ("     答：还剩（    ）只", "9"),
        ("2.  有8个红球，5个蓝球。", ""), ("     算式：", "8+5=13"), ("     答：一共（    ）个", "13"),
        ("3.  7 + 2 =", "9"),
    ]},
    # J2 and J8: she wrote 13 on item 2, the model reads 12. Item 3 is a real mistake.
    "sheet-6.png": {"size": (1000, 1350), "title": "加法练习", "rows": [
        ("1.  8 + 5 =", "13"), ("2.  7 + 6 =", "13"), ("3.  9 + 4 =", "11"), ("4.  15 - 9 =", "6"), ("5.  9 ○ 6 + 4", "<"),
    ]},
    "sheet-7.png": {"size": (1250, 900), "title": "Match the word", "row_gap": 150, "rows": [
        ("Draw a line from each word to what it", ""), ("means.", ""),
        ("1. cat", ""), ("2. apple", ""),
    ]},
    "sheet-8.png": {"size": (1050, 980), "title": "照样子写算式", "answer_width": 320, "row_gap": 160, "rows": [
        ("例：用加法算式表示12：7+5", ""),
        ("1. 用加法算式表示14：", "7+7"), ("2. 用减法算式表示14：", "15-1"),
        ("3. 用加法算式表示19：", "9+10"), ("4. 用减法算式表示19：", "20-1"),
    ]},
}


def first_font(paths, size):
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size), p
    raise SystemExit("no Chinese font found; install one or edit PRINTED/HAND")


def paper(size, rng):
    img = Image.new("RGB", size, (250, 248, 240))
    px = img.load()
    for _ in range(size[0] * size[1] // 40):
        x, y = rng.randrange(size[0]), rng.randrange(size[1])
        g = rng.randrange(225, 245)
        px[x, y] = (g, g, g - 8)
    return img


def draw_sheet(name, spec, rng):
    img = paper(spec["size"], rng)
    d = ImageDraw.Draw(img)
    printed, printed_path = first_font(PRINTED, 54)
    title, _ = first_font(PRINTED, 64)
    hand_font, hand_path = first_font(HAND, 70)
    d.text((80, 70), spec["title"], font=title, fill=(30, 30, 30))
    for i, (question, answer) in enumerate(spec["rows"]):
        y = 220 + i * spec.get("row_gap", 200)
        d.text((80, y), question, font=printed, fill=(25, 25, 25))
        if not answer:
            continue
        x = 80 + d.textlength(question, font=printed) + 30 + rng.randint(-6, 6)
        layer = Image.new("RGBA", (spec.get("answer_width", 220), 120), (0, 0, 0, 0))
        ImageDraw.Draw(layer).text((10, 10), answer, font=hand_font, fill=(70, 70, 85, 255))
        layer = layer.rotate(rng.uniform(-8, 8), resample=Image.BICUBIC, expand=False)
        img.paste(layer, (int(x), y - 18 + rng.randint(-5, 5)), layer)
    if name == "sheet-7.png":
        for y, label in [(520, "b. a fruit"), (670, "a. a pet")]:
            d.text((825, y), label, font=printed, fill=(25, 25, 25))
            d.line((370, y + 28, 780, 1190 - y + 28), fill=(85, 85, 95), width=4)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    path = os.path.join(OUT, name)
    img.save(path, optimize=True)
    return {"file": name, "size": list(spec["size"]), "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest(),
            "fonts": [os.path.basename(printed_path), os.path.basename(hand_path)]}


# T143: a printed page of study notes with no questions, photographed sideways with a neighbouring sheet at its edge.
# The invented words are the ones in qa/fixtures/replies/read-notes-page.json.
NOTES_TITLE = "Unit 4 Key Points - Milo's Study Sheet"
NOTES = [
    ('Key Points 1: Asking about weather',
     "How is the weather today? It is sunny. It is windy. It is rainy. Put on your coat when it is cold. Take your umbrella when it is rainy. Practice saying each weather word slowly with your partner, and point to the sky outside the window. Remember to use 'It is' before a weather word: It is sunny, not Sunny is."),
    ('Key Points 2: Polite classroom requests',
     "May I borrow a pencil, please? Yes, here you are. Thank you very much. You are welcome. May I open the window? Sure, go ahead. May I drink some water? Yes, please go quietly. Always say 'please' before you ask and 'thank you' after someone helps you. These polite sentences help classmates work happily together every day."),
    ('Key Points 3: Days and hobbies',
     "On Monday Milo reads a storybook. On Tuesday Milo paints a blue kite. On Wednesday Milo plays football with Sam. On Thursday Milo waters the garden plants. On Friday Milo sings a happy song. Every sentence starts with 'On' and the day name, then tells what Milo does. Notice the capital letter on every day of the week: Monday, Tuesday, Wednesday, Thursday, Friday."),
]


def wrap(d, text, width, size):
    lines = [""]
    for word in text.split(" "):
        longer = f"{lines[-1]} {word}".strip()
        lines = [*lines[:-1], longer] if d.textlength(longer, font_size=size) <= width else [*lines, word]
    return lines


def draw_notes(name):
    page = Image.new("RGB", (860, 1180), "#fffdf5")
    d = ImageDraw.Draw(page)
    d.rectangle((820, 0, 860, 1180), fill="#ece9df", outline="#b9b5aa", width=2)
    d.text((48, 36), NOTES_TITLE, fill="#222224", font_size=28)
    y = 92
    for heading, body in NOTES:
        lines = [heading, *wrap(d, body, 700, 19)]
        bottom = y + 46 + len(lines) * 28
        d.rounded_rectangle((44, y, 788, bottom), radius=10, outline="#555558", width=2)
        for i, line in enumerate(lines):
            d.text((64, y + 18 + i * 28), line, fill="#252526", font_size=19)
        y = bottom + 26
    path = os.path.join(OUT, name)
    img = page.rotate(90, expand=True)
    img.save(path, optimize=True)
    return {"file": name, "size": list(img.size), "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest(), "fonts": ["PIL default"]}


TALK_SHEETS = {
    "talk-math.png": {"size": (900, 560), "title": "减法练习", "rows": [("13 - 8 =", "6")]},
    "talk-math-en.png": {"size": (1250, 650), "title": "Word problem", "rows": [
        ("Tom has 9 cups. 3 fall down.", ""),
        ("How many cups are left?", "12"),
    ]},
    "talk-english.png": {"size": (1000, 580), "title": "English", "rows": [
        ("Snow feels ___. (hot / cold)", "hot"),
    ]},
}

# J30: maths printed in English for 拍照读题. Size is unique so the fake brain can match it.
READ_SHEETS = {
    "read-math-en.png": {"size": (1100, 720), "title": "Word problem", "row_gap": 140, "rows": [
        ("There are 13 birds. 5 fly away.", ""),
        ("How many are left?", ""),
    ]},
    # J23: 24-question page for real /api/read + /api/read/ask follow-up limit check (T159 part 2).
    "read-24.png": {"size": (1160, 740), "title": "24 Questions", "row_gap": 140, "rows": [
        ("1. 1 + 1 = ___   ...   24. 24 + 1 = ___", ""),
    ]},
}


def main():
    os.makedirs(OUT, exist_ok=True)
    rng = random.Random(SEED)
    entries = [draw_sheet(name, spec, rng) for name, spec in SHEETS.items()] + [draw_notes("notes-page.png")]
    entries += [draw_sheet(name, spec, rng) for name, spec in TALK_SHEETS.items()]
    entries += [draw_sheet(name, spec, rng) for name, spec in READ_SHEETS.items()]
    manifest = {"generator": "qa/fixtures/make-images.py", "seed": SEED, "synthetic": True, "images": entries}
    with open(os.path.join(OUT, "MANIFEST.json"), "w") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write("\n")
    for e in entries:
        print(e["file"], e["size"], e["sha256"][:12])


if __name__ == "__main__":
    main()
