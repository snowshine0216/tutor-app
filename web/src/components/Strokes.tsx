// Stroke-order animation for 1–4 Chinese characters (D30, D32), via hanzi-writer. Stroke data loads on demand from
// jsDelivr (hanzi-writer-data); without a connection the characters are shown large and still, with a note.
import { useEffect, useRef, useState } from 'react';
import type HanziWriter from 'hanzi-writer';

const SIZE = 132;
export const hanziOf = (text: string): string[] => [...text].filter((c) => /[一-鿿]/.test(c)).slice(0, 4);

const OPTS = {
  width: SIZE, height: SIZE, padding: 6, showOutline: true, showCharacter: false,
  strokeAnimationSpeed: 0.7, delayBetweenStrokes: 350, strokeColor: '#e0702a', outlineColor: '#e8dccb', radicalColor: '#2f7dd1',
};

const playAll = async (ws: readonly HanziWriter[]) => {
  for (const w of ws) { w.hideCharacter(); }
  for (const w of ws) { await w.animateCharacter(); }
};

export const Strokes = ({ text }: { text: string }) => {
  const chars = hanziOf(text);
  const boxes = useRef<Array<HTMLDivElement | null>>([]);
  const writers = useRef<HanziWriter[]>([]);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<{ char: number; stroke: number; total: number } | null>(null);

  useEffect(() => {
    let live = true;
    setFailed(false); setStep(null);
    void import('hanzi-writer').then(({ default: HW }) => {
      if (!live) return;
      writers.current = chars.flatMap((c, i) => {
        const el = boxes.current[i];
        if (!el) return [];
        el.innerHTML = '';
        return [HW.create(el, c, { ...OPTS, onLoadCharDataError: () => { if (live) setFailed(true); } })];
      });
      void playAll(writers.current);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; writers.current = []; };
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  // 一笔一笔: each tap draws the next stroke, character by character.
  const next = async () => {
    const ws = writers.current;
    const cur = step ?? { char: 0, stroke: 0, total: 0 };
    const w = ws[cur.char];
    if (!w) return;
    if (cur.stroke === 0) { ws.forEach((x, i) => { if (i >= cur.char) x.hideCharacter(); }); }
    const total = (await w.getCharacterData()).strokes.length;
    await w.animateStroke(cur.stroke);
    const done = cur.stroke + 1 >= total;
    setStep(done ? (cur.char + 1 < ws.length ? { char: cur.char + 1, stroke: 0, total: 0 } : null) : { char: cur.char, stroke: cur.stroke + 1, total });
  };

  return (
    <div className="strokes">
      <div className="strokes-row">
        {chars.map((c, i) => (failed
          // The still character replaces the box: React never puts children where hanzi-writer draws (review 2026-12-10).
          ? <div key={`${c}-${i}-still`} className="strokes-box"><span className="strokes-still">{c}</span></div>
          : <div key={`${c}-${i}`} className="strokes-box" ref={(el) => { boxes.current[i] = el; }} aria-label={`“${c}”的笔顺`} />))}
      </div>
      {failed
        ? <p className="note">笔顺动画需要联网，先看看这个字的样子吧。</p>
        : (
          <div className="row">
            <button className="btn sm" onClick={() => { setStep(null); void playAll(writers.current); }}>再看一遍</button>
            <button className="btn sm" onClick={() => void next()}>
              一笔一笔{step && step.total ? `（第 ${step.stroke} / ${step.total} 笔）` : ''}
            </button>
          </div>
        )}
    </div>
  );
};
