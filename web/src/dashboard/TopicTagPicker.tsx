import { useEffect, useState } from 'react';
import type { Subject } from '@tutor/shared';
import { useTopics } from '../knowledge/useTopics';
import { Pager } from '../list/ListControls';
import type { SelectedTopic } from './add-question';

type Props = {
  subject: Subject; selected: readonly SelectedTopic[]; disabled?: boolean; notice?: string;
  onChange: (next: SelectedTopic[]) => void;
};

const SelectedTags = ({ selected, disabled, onRemove }: {
  selected: readonly SelectedTopic[]; disabled?: boolean; onRemove: (id: number) => void;
}) => (
  <div className="topic-tags">
    {selected.map((t) => (
      <span key={t.id} className="chip topic-tag">
        {t.topic.slice(0, 40)}
        <button type="button" className="btn sm" disabled={disabled} aria-label={`移除知识点 ${t.topic}`} onClick={() => onRemove(t.id)}>×</button>
      </span>
    ))}
  </div>
);

const TopicChoiceList = ({ choices, disabled, full, onAdd }: {
  choices: readonly SelectedTopic[]; disabled?: boolean; full: boolean; onAdd: (t: SelectedTopic) => void;
}) => <>
  {choices.map((k) => (
    <div key={k.id}>
      <span>{k.topic}</span>
      <button type="button" className="btn sm" disabled={disabled || full} onClick={() => onAdd({ id: k.id, topic: k.topic })}>选择</button>
    </div>
  ))}
</>;

export const topicPageNumber = (state: { subject: Subject; number: number }, subject: Subject): number =>
  (state.subject === subject ? state.number : 1);

export const nextTopicPageState = (state: { subject: Subject; number: number }, subject: Subject) =>
  (state.subject === subject ? state : { subject, number: 1 });

export const handleTopicSearchEnter = (
  e: { key: string; nativeEvent?: { isComposing?: boolean }; preventDefault: () => void },
  choices: readonly SelectedTopic[],
  blocked: boolean,
  onAdd: (t: SelectedTopic) => void,
) => {
  if (e.key !== 'Enter' || e.nativeEvent?.isComposing) return;
  e.preventDefault();
  if (choices.length === 1 && !blocked) onAdd({ id: choices[0].id, topic: choices[0].topic });
};

const TopicPickerBox = ({ text, setText, choices, disabled, full, onAdd, page, number, setNumber, failed }: {
  text: string; setText: (v: string) => void; choices: readonly SelectedTopic[]; disabled?: boolean; full: boolean;
  onAdd: (t: SelectedTopic) => void; page?: { total: number; size: number }; number: number; setNumber: (n: number) => void; failed: boolean;
}) => (
  <div className="topic-picker">
    <input type="search" placeholder="查找同科目的知识点" aria-label="查找知识点" disabled={disabled}
      value={text} onChange={(e) => { setText(e.target.value); setNumber(1); }}
      onKeyDown={(e) => handleTopicSearchEnter(e, choices, Boolean(disabled || full), onAdd)} />
    <TopicChoiceList choices={choices} disabled={disabled} full={full} onAdd={onAdd} />
    {page && page.total > page.size && <Pager page={number} total={page.total} size={page.size} onPage={setNumber} />}
    {failed && <p role="alert">加载知识点失败，请重试。</p>}
  </div>
);

export const TopicTagPicker = ({ subject, selected, disabled, notice, onChange }: Props) => {
  const [text, setText] = useState('');
  const [pageState, setPageState] = useState({ subject, number: 1 });
  useEffect(() => { setPageState((prev) => nextTopicPageState(prev, subject)); }, [subject]);
  const number = topicPageNumber(pageState, subject);
  const { page, failed } = useTopics({ subject, q: text, page: String(number) });
  const add = (t: SelectedTopic) => { if (selected.length < 10 && !selected.some((x) => x.id === t.id)) onChange([...selected, t]); };
  const choices = page?.entries.filter((k) => !selected.some((t) => t.id === k.id)) ?? [];
  return (
    <div className="topic-field" role="group" aria-label="知识点">
      <span>知识点（可选，最多 10 个）</span>
      {notice && <p className="note" role="status">{notice}</p>}
      {selected.length > 0 && <SelectedTags selected={selected} disabled={disabled} onRemove={(id) => onChange(selected.filter((t) => t.id !== id))} />}
      <TopicPickerBox text={text} setText={setText} choices={choices} disabled={disabled}
        full={selected.length >= 10} onAdd={add} page={page} number={number} setNumber={(n) => setPageState({ subject, number: n })} failed={failed} />
    </div>
  );
};
