import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Subject } from '@tutor/shared';
import { deleteAttemptPhoto, postAddedQuestion, putAttemptPhoto } from '../api';
import { keptValue, useKeptOrLocal, useOptionalKeepStore } from '../keep';
import type { AddedInfo } from '../list/attempts';
import { cancelAfterLostAnswer, saveAddedQuestion, type AddDraft } from './add-question';
import { friendlyError, getAttempt, patchAttempt } from './attempt-api';
import { reducePhotoDraft } from './attempt-photo';
import { DayField, ErrorTypeField, KindButtons, SubjectField, TextAreaField } from './AttemptFields';
import { AttemptPhotoField } from './AttemptPhotoField';
import { DirtyConfirm, useFocusFirst, useLastFieldFocus } from './DirtyConfirm';
import { applyAddCancelCheck, applyAddPhotoEvent, applyAddSaveResult, isReadingPhoto, setAddReading, type PhotoOwner } from './draft-save';
import { ADD_KEPT_KEY, freshAddKept, isAddKeptDirty, SAVED_EVENT_KEY, type AddKeptState } from './draft-store';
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
  const store = useOptionalKeepStore();
  const [kept, setKept] = useKeptOrLocal<AddKeptState>(ADD_KEPT_KEY, freshAddKept(true));
  const [confirmClose, setConfirmClose] = useState(false);
  const keptRef = useRef(kept); keptRef.current = kept;
  const readKept = () => (store ? keptValue(store.read(), ADD_KEPT_KEY, keptRef.current) : keptRef.current);
  const updateKept = (fn: (prev: AddKeptState) => AddKeptState) => {
    if (store) store.update((all) => { const cur = keptValue(all, ADD_KEPT_KEY, keptRef.current); const next = fn(cur); return next === cur ? all : { ...all, [ADD_KEPT_KEY]: next }; });
    else { const next = fn(keptRef.current); keptRef.current = next; setKept(next); }
  };
  const setDraft = (fn: (d: AddDraft) => AddDraft) => updateKept((prev) => ({ ...prev, draft: fn(prev.draft) }));
  return { store, kept, readKept, updateKept, setDraft, confirmClose, setConfirmClose };
};

const runAddSave = async (sub: AddKeptState) => {
  let photoUploadUnknown: boolean | undefined;
  try {
    const outcome = await saveAddedQuestion(sub.id, sub.draft, sub.photo, sub.questionSaved,
      { postAdded: postAddedQuestion, putPhoto: putAttemptPhoto, deletePhoto: deleteAttemptPhoto, getAttempt, patchAttempt },
      sub.savedSkill, {
        answerLost: sub.answerLost, serverExists: sub.serverExists, photoUploadUnknown: sub.photoUploadUnknown,
        onPhotoUploadUnknown: (u) => { photoUploadUnknown = u; },
      });
    return { outcome, photoUploadUnknown };
  } catch (err) {
    return { outcome: { ok: false as const, stage: 'text' as const, message: friendlyError(err, '保存失败，请重试。'), questionSaved: false, answerLost: true, serverExists: null }, photoUploadUnknown };
  }
};

const commitAddResult = (
  st: ReturnType<typeof useAddState>,
  sub: AddKeptState,
  { outcome, photoUploadUnknown }: Awaited<ReturnType<typeof runAddSave>>,
  saved: Props['saved'],
) => {
  if (st.store) {
    st.store.update((all) => {
      const cur = keptValue(all, ADD_KEPT_KEY, sub);
      const res = applyAddSaveResult(cur, sub, outcome, photoUploadUnknown);
      if (res.next === cur) return all;
      const base = { ...all, [ADD_KEPT_KEY]: res.next };
      return res.closed && outcome.ok ? { ...base, [SAVED_EVENT_KEY]: { kind: 'add', id: outcome.id, info: infoOf(sub.draft, outcome.skill) } } : base;
    });
    return;
  }
  let closed = false;
  st.updateKept((cur) => { const res = applyAddSaveResult(cur, sub, outcome, photoUploadUnknown); closed = res.closed; return res.next; });
  if (closed && outcome.ok) saved(infoOf(sub.draft, outcome.skill), outcome.id);
};

const useSubmitAdd = (st: ReturnType<typeof useAddState>, saved: Props['saved']) => async (e: FormEvent) => {
  e.preventDefault();
  const sub = st.readKept();
  if (!sub.open || sub.saving || sub.checking || isReadingPhoto(sub)) return;
  st.setConfirmClose(false);
  st.updateKept((cur) => (cur.open && cur.id === sub.id ? { ...cur, saving: true, error: '' } : cur));
  commitAddResult(st, sub, await runAddSave(sub), saved);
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

const FormFooter = ({ locked, saving, error, confirmClose, onContinue, onDiscard, onCancel }: {
  locked: boolean; saving: boolean; error: string; confirmClose: boolean; onContinue: () => void; onDiscard: () => void; onCancel: () => void;
}) => <>
  {confirmClose && <DirtyConfirm onContinue={onContinue} onDiscard={onDiscard} />}
  <p role="alert">{error}</p>
  <div className="row">
    <button type="button" className="btn" disabled={locked} onClick={onCancel}>取消</button>
    <button className="btn pri" disabled={locked}>{saving ? '正在保存…' : '保存'}</button>
  </div>
</>;

const commitCancelResult = (st: ReturnType<typeof useAddState>, sub: AddKeptState, message: string, close: Props['close']) => {
  if (st.store) {
    st.store.update((all) => {
      const cur = keptValue(all, ADD_KEPT_KEY, sub);
      const res = applyAddCancelCheck(cur, sub);
      if (res.next === cur) return all;
      const base = { ...all, [ADD_KEPT_KEY]: res.next };
      return res.closed ? { ...base, [SAVED_EVENT_KEY]: { kind: 'cancel', id: sub.id, refresh: true, message } } : base;
    });
    return;
  }
  let closed = false;
  st.updateKept((cur) => { const res = applyAddCancelCheck(cur, sub); closed = res.closed; return res.next; });
  if (closed) close({ refresh: true, message });
};

const discardAdd = async (st: ReturnType<typeof useAddState>, close: Props['close']) => {
  st.setConfirmClose(false);
  const sub = st.readKept();
  if (!sub.open || sub.saving || sub.checking) return;
  if (!sub.answerLost) { close(); return; }
  st.updateKept((cur) => (cur.open && cur.id === sub.id ? { ...cur, checking: true } : cur));
  const check = await cancelAfterLostAnswer(sub.id, getAttempt, sub.draft);
  commitCancelResult(st, sub, check.message, close);
};

const useAddActions = (st: ReturnType<typeof useAddState>, close: Props['close'], saved: Props['saved']) => {
  const dirty = isAddKeptDirty(st.kept);
  const finishDiscard = () => void discardAdd(st, close);
  const requestClose = () => {
    if (st.kept.saving || st.kept.checking) return;
    if (st.kept.questionSaved) saved(infoOf(st.kept.draft, st.kept.savedSkill), st.kept.id);
    else if (dirty) st.setConfirmClose(true);
    else finishDiscard();
  };
  const changeSubject = (subject: Subject) => {
    if (subject === st.kept.draft.subject) return;
    st.updateKept((prev) => ({ ...prev, topicNotice: prev.draft.topics.length ? '切换科目后已清空原来的知识点。' : '', draft: { ...prev.draft, subject, topics: [] } }));
  };
  return { finishDiscard, requestClose, changeSubject };
};

const useAddPhotoHandlers = (st: ReturnType<typeof useAddState>) => ({
  onStartPick: (): PhotoOwner | undefined => {
    const cur = st.readKept();
    if (!cur.open) return undefined;
    const pickSeq = cur.photoSeq + 1;
    st.updateKept((p) => (p.open && p.openId === cur.openId ? { ...p, photoSeq: pickSeq, readingPhotoSeq: null } : p));
    return { id: cur.id, openId: cur.openId, pickSeq };
  },
  onChange: (ev: Parameters<typeof reducePhotoDraft>[1], owner?: PhotoOwner) => st.updateKept((p) => applyAddPhotoEvent(p, owner, (c) => ({ ...c, photo: reducePhotoDraft(c.photo, ev) }))),
  onError: (photoError: string, owner?: PhotoOwner) => st.updateKept((p) => applyAddPhotoEvent(p, owner, (c) => ({ ...c, photoError }))),
  onReading: (r: boolean, owner?: PhotoOwner) => st.updateKept((p) => setAddReading(p, owner, r)),
});

export const AddQuestionForm = ({ close, saved, closeSignal, onContinue }: Props) => {
  const st = useAddState(), formRef = useRef<HTMLFormElement>(null);
  const onSubmit = useSubmitAdd(st, saved), act = useAddActions(st, close, saved), photo = useAddPhotoHandlers(st);
  const reading = isReadingPhoto(st.kept), locked = st.kept.saving || st.kept.checking || reading;
  const restoreField = useLastFieldFocus(formRef);
  useCloseGuard(closeSignal, act.requestClose);
  useFocusFirst(formRef);
  return (
    <form ref={formRef} className="attempt-editor add-question-form" aria-label="添加题目" onSubmit={(e) => void onSubmit(e)}>
      <h3>添加题目</h3>
      <AddFormFields st={st} textLocked={locked || st.kept.questionSaved} changeSubject={act.changeSubject} />
      <AttemptPhotoField ownerId={st.kept.id} draft={st.kept.photo} error={st.kept.photoError} disabled={locked} reading={reading} {...photo} />
      <FormFooter locked={locked} saving={st.kept.saving} error={st.kept.error} confirmClose={st.confirmClose} onContinue={() => { st.setConfirmClose(false); restoreField(); onContinue?.(); }} onDiscard={act.finishDiscard} onCancel={act.requestClose} />
    </form>
  );
};
