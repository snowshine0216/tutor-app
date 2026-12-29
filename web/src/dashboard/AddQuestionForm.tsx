import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Subject } from '@tutor/shared';
import { postAddedQuestion, putAttemptPhoto } from '../api';
import { useKeptOrLocal } from '../keep';
import type { AddedInfo } from '../list/attempts';
import { cancelAfterLostAnswer, isAddDirty, saveAddedQuestion, type AddDraft } from './add-question';
import { getAttempt, patchAttempt } from './attempt-api';
import { reducePhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { DirtyConfirm, useBeforeUnload, useFocusFirst } from './DirtyConfirm';
import { ADD_KEPT_KEY, freshAddKept, type AddKeptState } from './draft-store';
import { TopicTagPicker } from './TopicTagPicker';
import './management.css';

type Props = { close: (opts?: { refresh?: boolean; message?: string }) => void; saved: (info: AddedInfo, id: string) => void; closeSignal: number; onContinue?: () => void };
const infoOf = (draft: AddDraft, skill: string): AddedInfo =>
  ({ kind: draft.kind, subject: draft.subject, day: draft.day, skill, question: draft.question.trim(), topics: draft.topics.map((t) => t.id) });

const useCloseGuard = (closeSignal: number, requestClose: () => void) => {
  const seen = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== seen.current) { seen.current = closeSignal; requestClose(); }
  }, [closeSignal]); // eslint-disable-line react-hooks/exhaustive-deps
};

const useAddState = () => {
  const [kept, setKept] = useKeptOrLocal<AddKeptState>(ADD_KEPT_KEY, freshAddKept(true));
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const setDraft = (fn: (d: AddDraft) => AddDraft) => setKept((prev) => ({ ...prev, draft: fn(prev.draft) }));
  return { kept, setKept, setDraft, busy, setBusy, reading, setReading, confirmClose, setConfirmClose };
};

const applyOutcome = (st: ReturnType<typeof useAddState>, outcome: Extract<Awaited<ReturnType<typeof saveAddedQuestion>>, { ok: false }>) => {
  st.setKept((prev) => ({
    ...prev, questionSaved: outcome.questionSaved, savedSkill: outcome.skill ?? prev.savedSkill,
    answerLost: outcome.answerLost ?? (outcome.serverExists === true ? false : prev.answerLost),
    serverExists: outcome.serverExists !== undefined ? outcome.serverExists : prev.serverExists,
    error: outcome.message,
  }));
};

const useSubmitAdd = (st: ReturnType<typeof useAddState>, saved: Props['saved']) => {
  const savingRef = useRef(false);
  return async (e: FormEvent) => {
    e.preventDefault();
    if (savingRef.current || st.reading) return;
    savingRef.current = true; st.setBusy(true); st.setConfirmClose(false);
    st.setKept((prev) => ({ ...prev, error: '' }));
    const { id, draft, photo, questionSaved, savedSkill, answerLost, serverExists } = st.kept;
    const outcome = await saveAddedQuestion(id, draft, photo, questionSaved, { postAdded: postAddedQuestion, putPhoto: putAttemptPhoto, getAttempt, patchAttempt }, savedSkill, { answerLost, serverExists });
    savingRef.current = false; st.setBusy(false);
    if (outcome.ok) saved(infoOf(draft, outcome.skill), outcome.id);
    else applyOutcome(st, outcome);
  };
};

const AddFormFields = ({ st, textLocked, changeSubject }: {
  st: ReturnType<typeof useAddState>; textLocked: boolean; changeSubject: (s: Subject) => void;
}) => {
  const { draft, topicNotice } = st.kept;
  return <>
    <KindButtons value={draft.kind} disabled={textLocked} onChange={(kind) => st.setDraft((d) => ({ ...d, kind }))} />
    <SubjectField value={draft.subject} disabled={textLocked} onChange={changeSubject} />
    <DayField label="日期" value={draft.day} disabled={textLocked} onChange={(day) => st.setDraft((d) => ({ ...d, day }))} />
    <TextAreaField label="题目" value={draft.question} max={600} rows={3} required disabled={textLocked} onChange={(question) => st.setDraft((d) => ({ ...d, question }))} />
    {draft.kind !== 'saved' && <TextAreaField label="孩子的答案" value={draft.student} max={200} disabled={textLocked} onChange={(student) => st.setDraft((d) => ({ ...d, student }))} />}
    <TextAreaField label="正确答案" value={draft.correct} max={200} disabled={textLocked} onChange={(correct) => st.setDraft((d) => ({ ...d, correct }))} />
    {draft.kind === 'wrong' && <ErrorTypeField value={draft.err} disabled={textLocked} onChange={(err) => st.setDraft((d) => ({ ...d, err }))} />}
    <TopicTagPicker subject={draft.subject} selected={draft.topics} disabled={textLocked} notice={topicNotice} onChange={(topics) => st.setDraft((d) => ({ ...d, topics }))} />
  </>;
};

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

const isKeptDirty = (k: AddKeptState) =>
  (!k.questionSaved && isAddDirty(k.draft, k.photo, k.initialDay)) || (k.questionSaved && k.photo.kind !== 'keep');

const discardAdd = async (st: ReturnType<typeof useAddState>, close: Props['close']) => {
  st.setConfirmClose(false);
  if (!st.kept.answerLost) { close(); return; }
  st.setBusy(true);
  const check = await cancelAfterLostAnswer(st.kept.id, getAttempt);
  st.setBusy(false);
  close({ refresh: true, message: check.message });
};

const useAddActions = (st: ReturnType<typeof useAddState>, close: Props['close'], saved: Props['saved']) => {
  const dirty = isKeptDirty(st.kept);
  const finishDiscard = () => void discardAdd(st, close);
  const requestClose = () => {
    if (st.kept.questionSaved) saved(infoOf(st.kept.draft, st.kept.savedSkill), st.kept.id);
    else if (dirty) st.setConfirmClose(true);
    else finishDiscard();
  };
  const changeSubject = (subject: Subject) => {
    if (subject === st.kept.draft.subject) return;
    st.setKept((prev) => ({ ...prev, topicNotice: prev.draft.topics.length ? '切换科目后已清空原来的知识点。' : '', draft: { ...prev.draft, subject, topics: [] } }));
  };
  return { dirty, finishDiscard, requestClose, changeSubject };
};

export const AddQuestionForm = ({ close, saved, closeSignal, onContinue }: Props) => {
  const st = useAddState();
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = useSubmitAdd(st, saved);
  const act = useAddActions(st, close, saved);
  const locked = st.busy || st.reading;
  useCloseGuard(closeSignal, act.requestClose);
  useBeforeUnload(act.dirty);
  useFocusFirst(formRef);
  const setPhoto = (ev: Parameters<typeof reducePhotoDraft>[1]) => st.setKept((p) => ({ ...p, photo: reducePhotoDraft(p.photo, ev) }));
  return (
    <form ref={formRef} className="attempt-editor add-question-form" aria-label="添加题目" onSubmit={(e) => void onSubmit(e)}>
      <h3>添加题目</h3>
      <AddFormFields st={st} textLocked={locked || st.kept.questionSaved} changeSubject={act.changeSubject} />
      <AttemptPhotoField draft={st.kept.photo} error={st.kept.photoError} disabled={locked} onChange={setPhoto} onError={(photoError) => st.setKept((p) => ({ ...p, photoError }))} onReading={st.setReading} />
      <FormFooter locked={locked} error={st.kept.error} confirmClose={st.confirmClose} onContinue={() => { st.setConfirmClose(false); onContinue?.(); }} onDiscard={act.finishDiscard} onCancel={act.requestClose} />
    </form>
  );
};
