"""Generate the standalone worksheet resilience fixture and truth, with no family data."""

import json
import argparse
from pathlib import Path

from PIL import Image, ImageDraw

QUESTIONS = [(6, 7), (4, 9), (8, 7), (5, 7), (6, 8), (9, 7)]


def generate(out):
    out.mkdir(parents=True, exist_ok=True)
    image = Image.new("RGB", (820, 1120), "#fffdf5")
    draw = ImageDraw.Draw(image)
    draw.text((50, 40), "Addition worksheet", fill="#252526", font_size=36)
    draw.text((50, 108), "Show the total for each pair.", fill="#252526", font_size=24)
    truth = []
    for n, (left, right) in enumerate(QUESTIONS, start=19):
        y = 166 + (n - 19) * 141
        draw.text((50, y), f"{n}.   {left} + {right} = ______", fill="#252526", font_size=36)
        draw.text((309, y - 4), str(left + right), fill="#273477", font_size=27)
        truth.append({"n": n, "question": f"{left} + {right} =", "answer": str(left + right),
                      "mark": "right", "check": {"kind": "arith", "expr": f"{left}+{right}"}})
    image.save(out / "full-page.png", optimize=True)
    answer_key = {"case": "full-page", "image": "full-page.png", "title": "Addition worksheet",
                  "subject": "math", "tags": ["addition", "photo-resilience"], "skipped": [], "items": truth}
    (out / "full-page.truth.json").write_text(json.dumps(answer_key, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "synthetic" / "photo-resilience")
    generate(parser.parse_args().out)
