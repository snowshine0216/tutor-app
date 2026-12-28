import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Subject } from '@tutor/shared';
import { postAddedQuestion, putAttemptPhoto } from '../api';
import type { AddedInfo } from '../list/attempts';
import { initialAddDraft, isAddDirty, newQuestionId, saveAddedQuestion, type AddDraft } from './add-question';
import { initialPhotoDraft, reducePhotoDraft, type PhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { TopicTagPicker } from './TopicTagPicker';
import './management.css';

type Props = { close: () => void; saved: (info: AddedInfo, id: string) => void; closeSignal: number };
const infoOf = (draft: AddDraft, skill: string): AddedInfo =>
  ({ kind: draft.kind, subject: draft.subject, day: draft.day, skill, question: draft.question.trim(), topics: draft.topics.map((t) => t.id) });

const DirtyConfirm = ({ onContinue, onDiscard }: { onContinue: () => void; onDiscard: () => void }) => (
  <div className="dirty-confirm" role="alertdialog" aria-label="确认关闭">
    <span>不保存就关闭吗？</span>
    <div className="row">
      <button type="button" className="btn sm" onClick={onContinue}>继续编辑</button>
      <button type="button" className="btn sm pri" onClick={onDiscard}>不保存关闭</button>
    </div>
  </div>
);

const useCloseGuard = (closeSignal: number, requestClose: () => void) => {
  const seen = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== seen.current) { seen.current = closeSignal; requestClose(); }
  }, [closeSignal]); // eslint-disable-line react-hooks/exhaustive-deps
};

const useAddState = () => {
  const [initialDay] = useState(() => initialAddDraft().day);
  const [id] = useState(newQuestionId);
  const [draft, setDraft] = useState<AddDraft>(() => initialAddDraft(initialDay));
  const [photo, setPhoto] = useState<PhotoDraft>(initialPhotoDraft);
  const [questionSaved, setQuestionSaved] = useState(false);
  const [savedSkill, setSavedSkill] = useState('未分类');
  const [topicNotice, setTopicNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  return { initialDay, id, draft, setDraft, photo, setPhoto, questionSaved, setQuestionSaved, savedSkill, setSavedSkill,
    topicNotice, setTopicNotice, busy, setBusy, reading, setReading, error, setError, photoError, setPhotoError, confirmClose, setConfirmClose };
};

const useSubmitAdd = (st: ReturnType<typeof useAddState>, saved: Props['saved']) => {
  const savingRef = useRef(false);
  return async (e: FormEvent) => {
    e.preventDefault();
    if (savingRef.current || st.reading) return;
    savingRef.current = true; st.setBusy(true); st.setError(''); st.setConfirmClose(false);
    const outcome = await saveAddedQuestion(st.id, st.draft, st.photo, st.questionSaved, { postAdded: postAddedQuestion, putPhoto: putAttemptPhoto }, st.savedSkill);
    savingRef.current = false; st.setBusy(false);
    if (outcome.ok) { saved(infoOf(st.draft, outcome.skill), outcome.id); return; }
    st.setQuestionSaved(outcome.questionSaved);
    if (outcome.skill) st.setSavedSkill(outcome.skill);
    st.setError(outcome.message);
  };
};

const AddFormFields = ({ st, textLocked, changeSubject }: {
  st: ReturnType<typeof useAddState>; textLocked: boolean; changeSubject: (s: Subject) => void;
}) => <>
  <KindButtons value={st.draft.kind} disabled={textLocked} onChange={(kind) => st.setDraft((d) => ({ ...d, kind }))} />
  <SubjectField value={st.draft.subject} disabled={textLocked} onChange={changeSubject} />
  <DayField label="日期" value={st.draft.day} disabled={textLocked} onChange={(day) => st.setDraft((d) => ({ ...d, day }))} />
  <TextAreaField label="题目" value={st.draft.question} max={600} rows={3} required disabled={textLocked} onChange={(question) => st.setDraft((d) => ({ ...d, question }))} />
  {st.draft.kind !== 'saved' && <TextAreaField label="孩子的答案" value={st.draft.student} max={200} disabled={textLocked} onChange={(student) => st.setDraft((d) => ({ ...d, student }))} />}
  <TextAreaField label="正确答案" value={st.draft.correct} max={200} disabled={textLocked} onChange={(correct) => st.setDraft((d) => ({ ...d, correct }))} />
  {st.draft.kind === 'wrong' && <ErrorTypeField value={st.draft.err} disabled={textLocked} onChange={(err) => st.setDraft((d) => ({ ...d, err }))} />}
  <TopicTagPicker subject={st.draft.subject} selected={st.draft.topics} disabled={textLocked} notice={st.topicNotice} onChange={(topics) => st.setDraft((d) => ({ ...d, topics }))} />
</>;

const FormFooter = ({ locked, error, confirmClose, onContinue, onDiscard, onCancel }: {
  locked: boolean; error: string; confirmClose: boolean; onContinue: () => void; onDiscard: () => void; onCancel: () => void;
}) => <>
  {confirmClose && <DirtyConfirm onContinue={onContinue} onDiscard={onDiscard} />}
  <p role="alert">{error}</p>
  <div className="row">
    <button type="button" className="btn" disabled={locked} onClick={onCancel}>取消</button>
    <button className="btn pri" disabled={locked}>保存</button>
  </div>
</>;

const useAddActions = (st: ReturnType<typeof useAddState>, close: Props['close'], saved: Props['saved']) => {
  const dirty = !st.questionSaved && isAddDirty(st.draft, st.photo, st.initialDay);
  const requestClose = () => {
    if (st.questionSaved) saved(infoOf(st.draft, st.savedSkill), st.id);
    else if (dirty) st.setConfirmClose(true);
    else close();
  };
  const changeSubject = (subject: Subject) => {
    if (subject === st.draft.subject) return;
    st.setTopicNotice(st.draft.topics.length ? '切换科目后已清空原来的知识点。' : '');
    st.setDraft((prev) => ({ ...prev, subject, topics: [] }));
  };
  return { requestClose, changeSubject };
};

export const AddQuestionForm = ({ close, saved, closeSignal }: Props) => {
  const st = useAddState();
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = useSubmitAdd(st, saved);
  const { requestClose, changeSubject } = useAddActions(st, close, saved);
  const locked = st.busy || st.reading;
  useCloseGuard(closeSignal, requestClose);
  useEffect(() => { formRef.current?.scrollIntoView({ block: 'start' }); }, []);
  return (
    <form ref={formRef} className="attempt-editor add-question-form" aria-label="添加题目" onSubmit={(e) => void onSubmit(e)}>
      <h3>添加题目</h3>
      <AddFormFields st={st} textLocked={locked || st.questionSaved} changeSubject={changeSubject} />
      <AttemptPhotoField draft={st.photo} error={st.photoError} disabled={locked}
        onChange={(ev) => st.setPhoto((d) => reducePhotoDraft(d, ev))} onError={st.setPhotoError} onReading={st.setReading} />
      <FormFooter locked={locked} error={st.error} confirmClose={st.confirmClose}
        onContinue={() => st.setConfirmClose(false)} onDiscard={close} onCancel={requestClose} />
    </form>
  );
};
