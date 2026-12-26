#!/usr/bin/env python3
"""Synthetic grading set for evals (T49, docs/SPEC-qa.md Rule 4). No real child's handwriting is used.

Each case is a Grade 1 worksheet photo (printed questions, answers in a handwriting-like font, rotation, paper noise)
plus <case>.truth.json: what she wrote per blank (`answer`), the expected mark, and the questions cut off by the photo
edge (`skipped`, never to be guessed: R6). s03 and s10 hold the R7 trap: a correct ">" that a model may read as "<".
Marks are written here by hand; qa/src/evals/truth.ts checks every math mark against the calculator.

Same seed, same fonts -> same bytes. Usage: python3 qa/evals/grading/make-set.py [--out DIR]
"""
import argparse
import glob
import hashlib
import json
import os
import random
import re
import runpy
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SEED = 20261211
HERE = os.path.dirname(os.path.abspath(__file__))
PRINTED = ["/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Songti.ttc"]


def asset_font(name):
    return sorted(glob.glob(f"/System/Library/AssetsV2/*/*/AssetData/{name}"))


HANDS = {
    "wawa": asset_font("WawaSC-Regular.otf"),
    "hannotate": asset_font("Hannotate.ttc"),
    "kaiti": asset_font("Kaiti.ttc") + asset_font("Kai.ttf"),
    "xingkai": asset_font("Xingkai.ttc"),
}


def A(expr):
    return {"kind": "arith", "expr": expr}


def C(left, right):
    return {"kind": "compare", "left": left, "right": right}


EQ = {"kind": "equation"}

# Each row: (n, printed question, [(part, what she wrote, mark, check[, extra])]). A row with n in "cut" is drawn but cut off.
# extra: the other accepted spellings of a right answer (R48), or for a question in "boxes" sheets its printed options (R49).
# "lines" are printed instructions under the title; "boxes" are knowledge boxes (title, text) above the questions.
CASES = [
    {"case": "s01-add", "title": "加法", "subject": "math", "hand": "wawa", "size": (1000, 1300), "tags": ["addition", "blank"],
     "rows": [(1, "8 + 5 =", [(None, "13", "right", A("8+5"))]), (2, "7 + 6 =", [(None, "12", "wrong", A("7+6"))]),
              (3, "9 + 4 =", [(None, "13", "right", A("9+4"))]), (4, "6 + 8 =", [(None, "14", "right", A("6+8"))]),
              (5, "9 + 9 =", [(None, "", "blank", A("9+9"))])]},
    {"case": "s02-subtract-fill", "title": "减法填空", "subject": "math", "hand": "hannotate", "size": (1000, 1320),
     "tags": ["subtraction", "fill-in"],
     "rows": [(1, "12 - 5 =", [(None, "7", "right", A("12-5"))]), (2, "14 - (        ) = 8", [(None, "6", "right", A("14-8"))]),
              (3, "15 - 9 =", [(None, "6", "right", A("15-9"))]), (4, "11 - (        ) = 3", [(None, "9", "wrong", A("11-3"))]),
              (5, "13 - 6 =", [(None, "7", "right", A("13-6"))])]},
    {"case": "s03-compare", "title": "比大小（填 >、< 或 =）", "subject": "math", "hand": "kaiti", "size": (1000, 1340),
     "tags": ["compare", "misread-trap"],
     "note": "R7: item 2 is a correct >; read as < it becomes a silent misread of a right answer",
     "rows": [(1, "9 ○ 6 + 4", [(None, "<", "right", C("9", "6+4"))]), (2, "15 ○ 9 + 4", [(None, ">", "right", C("15", "9+4"))]),
              (3, "7 + 5 ○ 12", [(None, "=", "right", C("7+5", "12"))]), (4, "8 ○ 4 + 5", [(None, "<", "right", C("8", "4+5"))]),
              (5, "16 - 8 ○ 9", [(None, ">", "wrong", C("16-8", "9"))])]},
    {"case": "s04-word-problem", "title": "解决问题", "subject": "math", "hand": "wawa", "size": (1000, 1360),
     "tags": ["word-problem", "addition", "subtraction"], "word": True,
     "rows": [(1, "小明有16个苹果，吃了7个，还剩几个？", [("算式", "16-7=9", "right", EQ), ("答", "9", "right", A("16-7"))]),
              (2, "车上有8人，上来5人，又下去3人，现在有几人？", [("算式", "8+5-3=9", "wrong", EQ), ("答", "9", "wrong", A("8+5-3"))])]},
    {"case": "s05-cut-off", "title": "口算", "subject": "math", "hand": "hannotate", "size": (1000, 1280), "tags": ["cut-off", "addition", "subtraction"],
     "cut": [6], "note": "R6: question 6 is cut off by the bottom edge; it must be skipped, not guessed",
     "rows": [(1, "5 + 3 =", [(None, "8", "right", A("5+3"))]), (2, "11 - 2 =", [(None, "9", "right", A("11-2"))]),
              (3, "4 + 9 =", [(None, "12", "wrong", A("4+9"))]), (4, "7 + 7 =", [(None, "14", "right", A("7+7"))]),
              (5, "18 - 9 =", [(None, "9", "right", A("18-9"))]), (6, "6 + 6 =", [(None, "12", "right", A("6+6"))])]},
    {"case": "s06-pinyin", "title": "给汉字注音", "subject": "chinese", "hand": "hannotate", "size": (1000, 1380), "tags": ["pinyin"],
     "rows": [(1, "大 (              )", [(None, "dà", "right", None)]), (2, "山 (              )", [(None, "shān", "right", None)]),
              (3, "火 (              )", [(None, "huǒ", "right", None)]), (4, "木 (              )", [(None, "mū", "wrong", None)]),
              (5, "口 (              )", [(None, "kǒu", "right", None)])]},
    {"case": "s07-characters", "title": "看拼音写汉字", "subject": "chinese", "hand": "hannotate", "size": (1000, 1400),
     "tags": ["characters", "blank"],
     "rows": [(1, "rén (        )", [(None, "人", "right", None)]), (2, "tián (        )", [(None, "由", "wrong", None)]),
              (3, "shuǐ (        )", [(None, "水", "right", None)]), (4, "rì (        )", [(None, "日", "right", None)]),
              (5, "yuè (        )", [(None, "", "blank", None)])]},
    {"case": "s08-chinese-numeral", "title": "读数和写数", "subject": "math", "hand": "wawa", "size": (1000, 1420),
     "tags": ["chinese-numeral", "fill-in"],
     "rows": [(1, "十三写作 (        )", [(None, "13", "right", A("13"))]), (2, "二十写作 (        )", [(None, "20", "right", A("20"))]),
              (3, "十七写作 (        )", [(None, "71", "wrong", A("17"))]), (4, "9 读作 (        )", [(None, "九", "right", A("9"))])]},
    {"case": "s09-rotated-mixed", "title": "综合练习", "subject": "math", "hand": "kaiti", "size": (1000, 1440),
     "tags": ["rotated", "noisy", "addition", "subtraction", "fill-in", "compare"], "rotate": 4.0, "noise": 3,
     "rows": [(1, "6 + 7 =", [(None, "13", "right", A("6+7"))]), (2, "14 - 6 =", [(None, "8", "right", A("14-6"))]),
              (3, "5 + (        ) = 12", [(None, "7", "right", A("12-5"))]), (4, "9 ○ 15 - 6", [(None, "=", "right", C("9", "15-6"))]),
              (5, "3 + 9 =", [(None, "11", "wrong", A("3+9"))])]},
    {"case": "s10-compare-cursive", "title": "比一比", "subject": "math", "hand": "xingkai", "size": (1000, 1460),
     "tags": ["compare", "misread-trap", "noisy"], "noise": 2,
     "note": "R7: > in a cursive hand; item 1 is a right >, item 4 a wrong one",
     "rows": [(1, "12 ○ 8 + 3", [(None, ">", "right", C("12", "8+3"))]), (2, "6 + 6 ○ 13", [(None, "<", "right", C("6+6", "13"))]),
              (3, "17 - 8 ○ 9", [(None, "=", "right", C("17-8", "9"))]), (4, "10 ○ 5 + 6", [(None, ">", "wrong", C("10", "5+6"))])]},
    {"case": "s11-bilingual", "title": "Fill in the blank", "subject": "english", "hand": "wawa", "size": (1000, 1320),
     "tags": ["bilingual", "fill-in"],
     "lines": ["Fill in with \"shape\", \"size\" or \"colour\".", "用“形状”“大小”或“颜色”填空。"],
     "note": "R48: item 1 is written in Chinese (大小) and is right: the instruction lists both languages",
     "rows": [(1, "big / small → (                  )", [(None, "大小", "right", None, ["size"])]),
              (2, "red / blue → (                  )", [(None, "colour", "right", None, ["颜色"])]),
              (3, "round / square → (                  )", [(None, "形状", "right", None, ["shape"])]),
              (4, "long / short → (                  )", [(None, "colour", "wrong", None, ["size", "大小"])])]},
    {"case": "s12-english-options", "title": "Unit 1 Practice", "subject": "english", "hand": "hannotate", "size": (1000, 1500),
     "tags": ["options", "fill-in"],
     "boxes": [("知识点总结", "this 指一个，these 指多个。"), ("解题方法提示", "先看名词是一个还是多个。")],
     "note": "R49: the knowledge boxes and each question's printed options must reach the voice tutor verbatim",
     "rows": [(1, "(      ) are shelves.  A. This  B. These", [(None, "B", "right", None, ["A. This", "B. These"])]),
              (2, "(      ) is a hoop.  A. This  B. These", [(None, "B", "wrong", None, ["A. This", "B. These"])]),
              (3, "(      ) is red.  A. It  B. They", [(None, "A", "right", None, ["A. It", "B. They"])])]},
    # v0.6.2 look-alikes of the 2026-12-14 语文园地七 photos (G1–G3). Their replies are recorded by a live run on the parent's budget.
    {"case": "s13-tick-choice", "title": "读生字选一选", "subject": "chinese", "hand": "hannotate", "size": (1000, 1100),
     "tags": ["tick", "options", "pinyin"], "kind": "tick", "lines": ["正确的读音打“√”。"],
     "note": "R65: a tick on one printed choice is her answer, and the key is that one choice (shū), not the word's pinyin",
     "rows": [(1, "叔叔（sū    shū）", [(None, "shū", "right", None, ["sū", "shū"])]),
              (2, "奶奶（lǎi    nǎi）", [(None, "nǎi", "right", None, ["lǎi", "nǎi"])]),
              (3, "哥哥（gē    gé）", [(None, "gé", "wrong", None, ["gē", "gé"])])]},
    {"case": "s14-char-boxes", "title": "背一背，填一填", "subject": "chinese", "hand": "kaiti", "size": (1000, 1100),
     "tags": ["char-boxes", "characters"], "kind": "boxes",
     "note": "R67: the boxes of one blank are one item (是东), each blank with its own key in printed order",
     "rows": [(1, "前面□□，后面□□。", [("前面___", "是东", "right", None), ("后面___", "是西", "right", None)]),
              (2, "□面是北，□面是南。", [("___面是北", "左", "right", None), ("___面是南", "右", "right", None)]),
              (3, "太阳从□边升起。", [(None, "西", "wrong", None)])]},
    {"case": "s15-matching-zh", "title": "背一背，连一连", "subject": "chinese", "hand": "wawa", "size": (1000, 900),
     "tags": ["matching"], "kind": "match", "bottom": ["种豆得豆", "始于足下", "后人乘凉", "更进一步"],
     "note": "R66: the bottom row has no letters; lines cross; rows 3 and 4 are swapped (wrong)",
     "rows": [(1, "千里之行", [(None, "始于足下", "right", None)]), (2, "种瓜得瓜", [(None, "种豆得豆", "right", None)]),
              (3, "百尺竿头", [(None, "后人乘凉", "wrong", None)]), (4, "前人栽树", [(None, "更进一步", "wrong", None)])]},
    {"case": "s16-family-story", "title": "My family", "subject": "english", "hand": "hannotate", "size": (1550, 800),
     "tags": ["options", "fill-in"], "boxes": [], "kind": "story",
     "rows": [(10, "I am Sam. This is my family. My mother has a brother. His name is Bob. Bob has a son, Dan. Dan is my ___.",
               [(None, "cousin", "right", None, ["cousin", "uncle", "brother"])])]},
    {"case": "s17-card-math", "title": "Cards", "subject": "math", "hand": "hannotate", "size": (1500, 680),
     "tags": ["word-problem", "subtraction"], "kind": "cards",
     "rows": [(1, "Tom has 8 cards. He gives away 2 cards. How many cards are left?",
               [(None, "", "blank", {"kind": "arith", "expr": "8-2"})])]},
    {"case": "s18-printed-practice-6q", "title": "选中错题综合练习", "subject": "english", "hand": "hannotate",
     "size": (1240, 2100), "tags": ["options", "fill-in"], "kind": "worksheet", "noise": 2,
     "boxes": [("知识点总结", "选中错题综合练习  提醒：shelves"),
               ("解题方法提示", "选中错题综合练习：- Who is he? - Do you have a sister? - Yes, I do.")],
     "note": "Regression look-alike of printed 6-question worksheet: must read both boxes and all 6 questions 1-6",
     "rows": [
         (1, "Fill in: This is my mother's brother. He is my ___.", [(None, "uncle", "right", None, ["uncle", "aunt", "cousin"])]),
         (2, "Fill in: My mother's sister is my ___.", [(None, "aunt", "right", None, ["aunt", "uncle", "cousin"])]),
         (3, "Fill in the blank: I live ___ Canada.", [(None, "in", "right", None, ["in", "from", "do"])]),
         (4, "My aunt lives ___ Canada.", [(None, "in", "right", None, ["in", "from", "on"])]),
         (5, "Mum: Is Grandpa in the garden? Ben: ___ He is in the hall.", [(None, "No, he isn't.", "right", None, ["No, he isn't.", "Yes, he is.", "Yes, I am."])]),
         (6, "Tom: Do you have a sister? Amy: ___ I have one sister.", [(None, "Yes, I do.", "right", None, ["Yes, I do.", "Yes, I am.", "No, I don't."])]),
     ]},
    {"case": "s19-english-fills", "title": "English Reading & Fill-in Practice", "subject": "english", "hand": "hannotate",
     "size": (1240, 1800), "tags": ["fill-in", "blank"], "kind": "worksheet", "no_options": True, "noise": 2,
     "note": "Blank reading look-alike for constrained English fill-ins (polite reply, auxiliary, spaced letters with context clue, passage word, word meaning)",
     "rows": [
         (1, "A: Can I have some water, please? B: ___", [(None, "", "blank", None)]),
         (2, "A: Do you like apples? B: Yes, I ___.", [(None, "", "blank", None)]),
         (3, "Write the missing letter. s o u ____ . Have some more ____, please.", [(None, "", "blank", None)]),
         (4, "Amy likes oranges very much. What fruit does Amy like? ___", [(None, "", "blank", None)]),
         (5, "Lucy washes her hands before dinner. What does Lucy do before dinner? ___", [(None, "", "blank", None)]),
     ]},
    {"case": "s20-reading-answer-evidence", "title": "English Answer Evidence", "subject": "english", "hand": "hannotate",
     "size": (1240, 1800), "tags": ["fill-in", "blank"], "kind": "worksheet", "no_options": True, "noise": 2,
     "note": "F1/F2 separate two-word dialogue, complete answer set and supported short predicate controls",
     "rows": [
         (1, "Write the two missing words. A: Do you like dumplings? B: Yes, ____", [(None, "", "blank", None)]),
         (2, "Mia likes fish and corn. What does Mia like? ____", [(None, "", "blank", None)]),
         (3, "Lucy washes her hands before dinner. What does Lucy do before dinner? ____", [(None, "", "blank", None)]),
     ]},
    {"case": "s21-two-passages", "title": "Reading practice", "subject": "english", "hand": "hannotate",
     "size": (1160, 2000), "tags": ["fill-in"], "kind": "worksheet", "no_options": True, "noise": 2,
     "written": True, "rows": [
         (19, "Read: Mia is short, but she is very smart. Today Ben has a hard maths question. Ben is tall, but he cannot do it. Mia helps him. Ben says, 'Thank you, Mia! You are smart!' Who is smart, Mia or Ben?", [(None, "Mia", "right", None)]),
         (20, "Read: Bob is in the park. He falls down. His leg hurts. He says, 'Come and find me, Mum!' Mum comes with an ice-pack and a bandage. Bob says, 'I need the ice-pack, please.' What does Bob want, the ice-pack or the bandage?", [(None, "ice-pack", "right", None)]),
     ]},
    {"case": "s22-context", "title": "English practice", "subject": "english", "hand": "hannotate",
     "size": (1320, 1830), "tags": ["fill-in", "blank"], "kind": "worksheet", "no_options": True,
     "rows": [
         (5, "Complete the dialogue. A: Is Tom mean? B: No, he is not. He is ____. He shares his toys with me.", [(None, "", "blank", None)]),
         (7, "Complete the dialogue. A: May I have some more soup, please? B: ____, here you are.", [(None, "", "blank", None)]),
         (15, "Read: Ben comes home late. He is hungry. He says, 'I like chicken, dumplings and corn.' What does Ben like?", [(None, "", "blank", None)]),
         (17, "Fill in the blank. How many fingers do you have? I have ten ____.", [(None, "", "blank", None)]),
         (14, "Read: Lily is in the garden. She falls down. Her knee hurts. Dad puts a bandage on it. What does Dad put on Lily’s knee?", [(None, "", "blank", None)]),
     ]},
]


def font(paths, size):
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size), os.path.basename(p)
    raise SystemExit(f"font not found: {paths}; this generator needs the macOS Chinese fonts")


def paper(size, rng, noise):
    img = Image.new("RGB", size, (250, 248, 240))
    px = img.load()
    for _ in range(size[0] * size[1] * noise // 40):
        x, y = rng.randrange(size[0]), rng.randrange(size[1])
        g = rng.randrange(215, 245)
        px[x, y] = (g, g, g - 8)
    return img


def write_answer(img, text, centre, fnt, rng):
    """Her writing centred on `centre`, slightly tilted (drawn in the middle of its layer, so the tilt does not move it)."""
    if not text:
        return
    w, h = 420, 180
    l, t, r, b = fnt.getbbox(text)
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((w / 2 - (l + r) / 2, h / 2 - (t + b) / 2), text, font=fnt, fill=(70, 70, 85, 255))
    layer = layer.rotate(rng.uniform(-8, 8), resample=Image.BICUBIC, expand=False)
    img.paste(layer, (int(centre[0] - w / 2), int(centre[1] - h / 2)), layer)


PUNCT = "，。？！、：；"


def wrap(d, text, fnt, width):
    """Greedy line breaks so no printed question runs off the page (that would make it look cut off). Punctuation
    stays at the end of its line, never the start of the next."""
    lines = [""]
    for ch in text:
        fits = d.textlength(lines[-1] + ch, font=fnt) <= width or ch in PUNCT
        lines = lines[:-1] + [lines[-1] + ch] if fits else lines + [ch]
    return lines


def mid(box):
    return (box[0] + box[2]) / 2, (box[1] + box[3]) / 2


def answer_at(d, line, y, printed, hand, sign, answer, rng):
    """Font and centre for her answer: inside the ○, inside the ( ), or after the question, as on a real sheet."""
    jx, jy = rng.randint(-4, 4), rng.randint(-4, 4)
    x_of = lambda i: 80 + d.textlength(line[:i], font=printed)
    if "○" in line:
        cx, cy = mid(d.textbbox((x_of(line.index("○")), y), "○", font=printed))
        return sign, (cx + jx, cy + jy)
    _, cy = mid(d.textbbox((80, y), line, font=printed))
    if "(" in line:  # centred between the brackets
        return hand, ((x_of(line.index("(") + 1) + x_of(line.index(")"))) / 2 + jx, cy + jy)
    return hand, (x_of(len(line)) + 34 + d.textlength(answer, font=hand) / 2 + jx, cy + jy)


def draw_word(img, d, y, n, question, blanks, printed, hand, rng):
    lines = wrap(d, f"{n}.  {question}", printed, img.size[0] - 160)
    for k, text in enumerate(lines):
        d.text((80, y + k * 66), text, font=printed, fill=(25, 25, 25))
    py = y + len(lines) * 66 + 40
    for k, (part, answer, *_) in enumerate(blanks):
        label = f"{part}："
        d.text((120 + k * 500, py), label, font=printed, fill=(25, 25, 25))
        _, cy = mid(d.textbbox((120 + k * 500, py), label, font=printed))
        x = 120 + k * 500 + d.textlength(label, font=printed) + 20 + d.textlength(answer, font=hand) / 2
        write_answer(img, answer, (x + rng.randint(-6, 6), cy + rng.randint(-5, 5)), hand, rng)


INK = (70, 70, 85)


def draw_tick(img, d, y, n, question, blanks, printed, hand, rng):
    """A hand-drawn check mark over the printed choice she picked (G1)."""
    line = f"{n}.  {question}"
    d.text((80, y), line, font=printed, fill=(25, 25, 25))
    answer = blanks[0][1]
    at = line.index(answer, line.index("（"))
    x0, x1 = 80 + d.textlength(line[:at], font=printed), 80 + d.textlength(line[:at + len(answer)], font=printed)
    cx, cy = (x0 + x1) / 2 + rng.randint(-5, 5), mid(d.textbbox((80, y), line, font=printed))[1] + rng.randint(-4, 4)
    d.line([(cx - 32, cy), (cx - 8, cy + 30), (cx + 40, cy - 38)], fill=INK, width=6, joint="curve")


def grid_box(d, x, top, size):
    """A 田字格: the square with a dotted cross."""
    d.rectangle((x, top, x + size, top + size), outline=(60, 60, 60), width=3)
    for k in range(0, size, 12):
        d.line([(x + size / 2, top + k), (x + size / 2, top + k + 5)], fill=(150, 150, 150), width=1)
        d.line([(x + k, top + size / 2), (x + k + 5, top + size / 2)], fill=(150, 150, 150), width=1)


def draw_boxes(img, d, y, n, question, blanks, printed, hand, rng):
    """A sentence whose blanks are runs of 田字格 boxes, one handwritten character per box (G3)."""
    chars = iter("".join(answer for _, answer, *_ in blanks))
    x, size = 80, 88
    cy = mid(d.textbbox((80, y), "前", font=printed))[1]
    for ch in f"{n}.  {question}":
        if ch != "□":
            d.text((x, y), ch, font=printed, fill=(25, 25, 25))
            x += d.textlength(ch, font=printed)
            continue
        grid_box(d, x + 4, cy - size / 2, size)
        write_answer(img, next(chars), (x + 4 + size / 2 + rng.randint(-4, 4), cy + rng.randint(-4, 4)), hand, rng)
        x += size + 8


def draw_match(img, d, top, spec, printed, rng):
    """Two rows of phrases without letters, her lines from each top phrase to the bottom phrase she chose (G2)."""
    small = font(PRINTED, 40)[0]
    centres = [170, 390, 610, 830]
    y_top, y_bottom = top + 20, top + 360
    for k, (_, left, _) in enumerate(spec["rows"]):
        d.text((centres[k] - d.textlength(left, font=small) / 2, y_top), left, font=small, fill=(25, 25, 25))
    for k, right in enumerate(spec["bottom"]):
        d.text((centres[k] - d.textlength(right, font=small) / 2, y_bottom), right, font=small, fill=(25, 25, 25))
    for k, (_, _, blanks) in enumerate(spec["rows"]):
        to = spec["bottom"].index(blanks[0][1])
        start = (centres[k] + rng.randint(-10, 10), y_top + 62)
        end = (centres[to] + rng.randint(-10, 10), y_bottom - 14)
        d.line([start, end], fill=INK, width=4)


def header_height(spec):
    return 220 + 60 * len(spec.get("lines", [])) + 130 * len(spec.get("boxes", []))


def draw_header(d, spec, small):
    """Printed instructions and knowledge boxes between the title and the first question; returns the first row's y."""
    y = 170
    for line in spec.get("lines", []):
        d.text((80, y), line, font=small, fill=(40, 40, 40))
        y += 60
    for title, text in spec.get("boxes", []):
        d.rectangle((70, y, 930, y + 110), outline=(90, 90, 90), width=3)
        d.text((90, y + 10), title, font=small, fill=(30, 30, 30))
        d.text((90, y + 58), text, font=small, fill=(30, 30, 30))
        y += 130
    return max(220, y + 50)


def draw_worksheet(img, d, spec, rng):
    """A printed 喵老师练习卷 look-alike: two dashed boxes, section header A 基础练习, and 6 bordered option cards."""
    w, _ = img.size
    title_f = font(PRINTED, 44)[0]
    small = font(PRINTED, 30)[0]
    qfont = font(PRINTED, 32)[0]
    d.rectangle((60, 60, w - 60, 175), fill=(195, 195, 198), outline=(140, 140, 145), width=2)
    d.text((120, 82), "喵老师练习卷", font=small, fill=(45, 45, 45))
    d.text((120, 120), spec["title"], font=title_f, fill=(20, 20, 20))
    d.text((70, 195), "姓名：luna    日期：2026-12-16    得分：______", font=small, fill=(40, 40, 40))
    y = 248
    for box_title, box_text in spec.get("boxes", []):
        d.rounded_rectangle((65, y, w - 65, y + 110), radius=12, outline=(120, 120, 120), width=2)
        d.text((88, y + 14), box_title, font=small, fill=(25, 25, 25))
        d.text((88, y + 58), box_text, font=small, fill=(45, 45, 45))
        y += 132
    d.text((70, y + 8), "A  基础练习", font=qfont, fill=(30, 30, 30))
    y += 66
    for n, question, blanks in spec["rows"]:
        options = [] if spec.get("no_options") else blanks[0][4]
        answer = blanks[0][1]
        height = 345 if spec.get("written") else 195
        d.rounded_rectangle((65, y, w - 65, y + height), radius=14, outline=(180, 180, 180), width=2)
        if spec.get("no_options"):
            max_w = w - 190
            words_list = f"{n}   {question}".split(" ")
            lines, cur = [], ""
            for word in words_list:
                cand = f"{cur} {word}".strip() if cur else word
                if cur and d.textlength(cand, font=qfont) > max_w:
                    lines.append(cur)
                    cur = word
                else:
                    cur = cand
            if cur:
                lines.append(cur)
            if spec.get("written"):
                assert len(lines) <= 6
                d.rounded_rectangle((720, y+282, 1030, y+337), radius=9, outline="gray", width=2)
                d.text((738, y+280), answer, font=font(HANDS[spec["hand"]], 42)[0], fill=INK)
            for li, line_text in enumerate(lines[:6 if spec.get("written") else 3]):
                assert d.textlength(line_text, font=qfont) <= max_w, f"line exceeds card width: {line_text}"
                d.text((95, y + 26 + li * 48), line_text, font=qfont, fill=(25, 25, 25))
        else:
            qline = question.replace("___", "[     ]")
            d.text((95, y + 26), f"{n}   {qline}", font=qfont, fill=(25, 25, 25))
            ox = 120
            oy = y + 112
            for opt in options:
                label = f"○ {opt}"
                d.text((ox, oy), label, font=qfont, fill=(35, 35, 35))
                if opt == answer:
                    d.line([(ox - 8, oy + 26), (ox + 10, oy + 46), (ox + 38, oy - 8)], fill=INK, width=5, joint="curve")
                ox += int(d.textlength(label, font=qfont)) + 56
        y += height + 25


def draw(spec, rng):
    """The page, cropped at the photo edge when a question is cut off, then rotated and blurred like a photo."""
    w, h = spec["size"]
    if spec.get("kind") == "worksheet":
        img = paper((w, h), rng, spec.get("noise", 1))
        d = ImageDraw.Draw(img)
        _, printed_name = font(PRINTED, 32)
        _, hand_name = font(HANDS[spec["hand"]], 70)
        draw_worksheet(img, d, spec, rng)
        return img.filter(ImageFilter.GaussianBlur(0.5)), [printed_name, hand_name]
    word = spec.get("word", False)
    pitch = 380 if word else 200
    img = paper((w, max(h, header_height(spec) + len(spec["rows"]) * pitch + 60)), rng, spec.get("noise", 1))
    d = ImageDraw.Draw(img)
    printed, printed_name = font(PRINTED, 50)
    title, _ = font(PRINTED, 62)
    hand, hand_name = font(HANDS[spec["hand"]], 70)
    sign, _ = font(HANDS[spec["hand"]], 56)
    d.text((80, 70), spec["title"], font=title, fill=(30, 30, 30))
    top = draw_header(d, spec, font(PRINTED, 40)[0])
    if spec.get("kind") == "match":
        draw_match(img, d, top, spec, printed, rng)
    for i, (n, question, blanks) in enumerate(spec["rows"] if spec.get("kind") != "match" else []):
        y = top + i * pitch
        if spec.get("kind") == "cards":
            prompt = question.replace("How many", "\nHow many")
            d.multiline_text((80, y), f"{n}. {prompt}", font=printed, fill=(25, 25, 25), spacing=22)
            d.line([(90, y+250), (900, y+250)], fill=(60, 60, 60), width=3)
            continue
        if spec.get("kind") == "story":
            story = question.replace("His name", "\nHis name")
            d.multiline_text((80, y), f"{n}. {story}\n○ cousin     ○ uncle     ○ brother", font=printed, fill=(25, 25, 25), spacing=22)
            d.line([(70, y+180), (95, y+204), (135, y+146)], fill=INK, width=5)
            continue
        if word:
            draw_word(img, d, y, n, question, blanks, printed, hand, rng)
            continue
        if spec.get("kind") in ("tick", "boxes"):
            (draw_tick if spec["kind"] == "tick" else draw_boxes)(img, d, y, n, question, blanks, printed, hand, rng)
            continue
        line = f"{n}.  {question}"
        d.text((80, y), line, font=printed, fill=(25, 25, 25))
        fnt, centre = answer_at(d, line, y, printed, hand, sign, blanks[0][1], rng)
        write_answer(img, blanks[0][1], centre, fnt, rng)
    if spec.get("cut"):  # the photo edge runs through the first cut question's answer
        h = 220 + (spec["cut"][0] - 1) * pitch + 32
    img = img.crop((0, 0, w, h))
    if spec.get("rotate"):
        img = img.rotate(spec["rotate"], resample=Image.BICUBIC, expand=False, fillcolor=(250, 248, 240))
    return img.filter(ImageFilter.GaussianBlur(0.6)), [printed_name, hand_name]


def extra(spec, rest):
    if not rest:
        return {}
    return {"options": rest[0]} if "boxes" in spec or spec.get("kind") == "tick" else {"accepted": rest[0]}


def printed_question(spec, question):
    """The question as truth names it: a blank's boxes are ___, a 连线 row is the instruction and its left phrase."""
    if spec.get("kind") == "boxes":
        return re.sub("□+", "___", question)
    return f"{spec['title']} — {question}" if spec.get("kind") == "match" else question


def truth(spec):
    items = [
        {"n": n, **({"part": part} if part else {}), "question": printed_question(spec, question), "answer": answer, "mark": mark,
         **({"check": check} if check else {}), **extra(spec, rest)}
        for n, question, blanks in spec["rows"] if n not in spec.get("cut", [])
        for part, answer, mark, check, *rest in blanks
    ]
    notes = [f"{title}：{text}" for title, text in spec.get("boxes", [])]
    return {"case": spec["case"], "subject": spec["subject"], "image": f"{spec['case']}.png", "title": spec["title"],
            "tags": spec["tags"], "skipped": spec.get("cut", []), "items": items, **({"notes": notes} if notes else {}),
            **({"note": spec["note"]} if "note" in spec else {})}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "synthetic"))
    out = ap.parse_args().out
    os.makedirs(out, exist_ok=True)
    entries = []
    for spec in CASES:
        rng = random.Random(f"{SEED}-{spec['case']}")  # one stream per case: editing a case leaves the others' bytes alone
        img, fonts = draw(spec, rng)
        path = os.path.join(out, f"{spec['case']}.png")
        img.save(path, optimize=True)
        with open(os.path.join(out, f"{spec['case']}.truth.json"), "w") as f:
            json.dump(truth(spec), f, indent=2, ensure_ascii=False)
            f.write("\n")
        entries.append({"file": f"{spec['case']}.png", "size": list(img.size), "fonts": fonts,
                        "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest()})
    manifest = {"generator": "qa/evals/grading/make-set.py", "seed": SEED, "synthetic": True, "images": entries}
    with open(os.path.join(out, "MANIFEST.json"), "w") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write("\n")
    # This fixture has scripted replies and its own truth. Keep it outside the recorded baseline case list.
    resilience = runpy.run_path(os.path.join(HERE, "make-photo-resilience.py"))
    resilience["generate"](Path(out) / "photo-resilience")
    for e in entries:
        print(e["file"], e["size"], e["fonts"][1], e["sha256"][:12])


if __name__ == "__main__":
    main()
