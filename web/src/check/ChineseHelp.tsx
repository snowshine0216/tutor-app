// 怎么写 / 怎么拼 on a 语文 item (D32): stroke order of the right character(s), or the pinyin spelled out.
import { useState } from 'react';
import type { PinyinParts } from '@tutor/shared';
import { Strokes } from '../components/Strokes';
import { ListenButton, listenState, type Speech } from '../components/ListenButton';
import { pinyinOf, pinyinSpeech, pinyinSteps, writableOf } from './chinese';

export const PinyinBreakdown = ({ parts }: { parts: readonly PinyinParts[] }) => (
  <ul className="pinyin-steps">
    {parts.map((p, i) => {
      const s = pinyinSteps(p);
      return <li key={i}><b className="pinyin-formula">{s.formula}</b>{s.notes.map((n) => <span key={n} className="note">{n}</span>)}</li>;
    })}
  </ul>
);

type Props = { answer: string; speech: Speech; keyBase: string; onSay: (text: string, key: string) => void };

export const ChineseHelp = ({ answer, speech, keyBase, onSay }: Props) => {
  const [open, setOpen] = useState<'write' | 'spell' | null>(null);
  const chars = writableOf(answer);
  const parts = pinyinOf(answer);
  if (!chars && !parts.length) return null;
  const toggle = (v: 'write' | 'spell') => setOpen((o) => (o === v ? null : v));
  const key = `${keyBase}|spell`;
  return (
    <div className="zh-help">
      <div className="row">
        {chars && <button className="btn sm" aria-pressed={open === 'write'} onClick={() => toggle('write')}>✍️ 怎么写</button>}
        {parts.length > 0 && <button className="btn sm" aria-pressed={open === 'spell'} onClick={() => toggle('spell')}>🔤 怎么拼</button>}
      </div>
      {open === 'write' && chars && <Strokes text={chars} />}
      {open === 'spell' && parts.length > 0 && (
        <div className="ex">
          <PinyinBreakdown parts={parts} />
          <ListenButton state={listenState(speech, key)} label="读一读" loading="准备中…" playing="正在读…" onClick={() => onSay(pinyinSpeech(parts), key)} />
        </div>
      )}
    </div>
  );
};
