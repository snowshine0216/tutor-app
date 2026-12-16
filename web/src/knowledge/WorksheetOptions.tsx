import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Entry } from '@tutor/shared';
import type { AttemptRow } from '../api';
import { practiceForSelection } from '../dashboard/selection';
import './worksheet-options.css';

type Difficulty = 'basic' | 'medium' | 'challenge' | 'progressive';
const initial = { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true };
const labels: Record<keyof typeof initial, string> = {
  includeSummary: '知识点总结', includeHints: '解题方法提示', includeExamples: '示例讲解',
  usePitfalls: '结合知识库中的易错点', useMistakes: '参考孩子以前的错题', useMethods: '使用孩子熟悉的方法',
};

type Props = { close: () => void } & ({ entries: Entry[]; mistakes?: never } | { mistakes: AttemptRow[]; entries?: never });

export const WorksheetOptions = ({ entries = [], mistakes, close }: Props) => {
  const source = mistakes ? practiceForSelection(mistakes) : {
    subject: entries[0]?.subject, skill: '知识库综合练习', knowledgeIds: entries.map(k => k.id),
  };
  const labelsList = mistakes?.map(m => ({ id: m.id, topic: m.question })) ?? entries;
  const navigate = useNavigate();
  const [count, setCount] = useState(Math.max(6, labelsList.length));
  const [difficulty, setDifficulty] = useState<Difficulty>('progressive');
  const [requirements, setRequirements] = useState('');
  const [options, setOptions] = useState(initial);
  const sameSubject = mistakes ? Boolean(source) : entries.length > 0 && entries.every(k => k.subject === entries[0].subject);
  const valid = sameSubject && count >= Math.max(1, entries.length) && count <= 50 && Number.isInteger(count);
  return <section className="worksheet-options" aria-label="生成练习单设置">
    <h3>生成练习单</h3>
    {mistakes ? <p>已选择 {mistakes.length} 道错题。取消参考以前的错题仍会保留本次选择。</p>
      : <p>已选择 {entries.length} 个知识点。每个知识点至少安排一道题。</p>}
    <ul>{labelsList.map(k => <li key={k.id}>{k.topic.length > 80 ? k.topic.slice(0, 80) + '…' : k.topic}</li>)}</ul>
    <form onSubmit={e => {
      e.preventDefault();
      if (valid) navigate('/practice', { state: { ...source, count, difficulty, requirements, ...options } });
    }}>
      <div className="worksheet-fields">
        <label>难度<select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)}>
          <option value="basic">基础</option><option value="medium">中等</option><option value="challenge">挑战</option><option value="progressive">由易到难</option>
        </select></label>
        <label>题目数量<input type="number" min={Math.max(1, entries.length)} max={50} value={count} onChange={e => setCount(Number(e.target.value))} required /></label>
      </div>
      <fieldset><legend>练习重点</legend>{(['usePitfalls', 'useMistakes', 'useMethods'] as const).map(key => <label key={key}><input type="checkbox" checked={options[key]} onChange={e => setOptions({ ...options, [key]: e.target.checked })} />{labels[key]}</label>)}</fieldset>
      <fieldset><legend>卷首内容</legend>{(['includeSummary', 'includeHints', 'includeExamples'] as const).map(key => <label key={key}><input type="checkbox" checked={options[key]} onChange={e => setOptions({ ...options, [key]: e.target.checked })} />{labels[key]}</label>)}</fieldset>
      <label className="worksheet-requirements">其他出题要求（可选）<textarea rows={4} maxLength={5000} value={requirements} onChange={e => setRequirements(e.target.value)} placeholder="例如：数字控制在20以内，最后三题增加难度。" /><small>{requirements.length} / 5000</small></label>
      {count > 50 && <p role="alert">每张练习单最多 50 道题。</p>}
      {!sameSubject && <p role="alert">请选择同一科目的知识点。</p>}
      {count < entries.length && <p role="alert">题目数至少等于知识点数。</p>}
      <div className="row"><button type="button" className="btn" onClick={close}>取消</button><button className="btn pri" disabled={!valid}>生成练习单</button></div>
    </form>
  </section>;
};
