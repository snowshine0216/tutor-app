// 检查作业 · confirm step: her readings plus the staged figure crops, and the save that carries the figures (figure.attach).
// Split from pages/Check.tsx to keep that page under the code limits (T107 review #17).
import { useMemo, type ReactNode } from 'react';
import { homeworkOccurrences, visualOccurrences, type GradedItem } from '@tutor/shared';
import { ApiError, saveAttempts, type GradeResult } from '../api';
import type { Photo } from '../photo';
import { t, type Lang } from '../i18n';
import { homeworkAttempts } from './view';
import { ConfirmList } from './Items';
import { useFigures } from '../figure/useFigures';
import { slotKey, blockers, withFigures } from '../figure/binding';
import { FigureCard } from '../figure/FigureCard';
import { figureNotice } from '../figure/notice';

type Figs = ReturnType<typeof useFigures>;

// figure.extract / figure.attach: crops of the uploaded photo are staged while she confirms her readings.
export const useCheckFigures = (res: GradeResult | null, photo: Photo | null) => {
  const occurrences = useMemo(() => (res ? visualOccurrences(res) : []), [res]);
  const figs = useFigures('check.figures', res?.worksheetId ?? '', photo, occurrences, res);
  return { figs, figureWait: figureNotice(blockers(figs.state)) };
};

// A save that fails must be visible: an expired or foreign crop ref rejects the whole save and nothing is written.
const saveFailure = (e: unknown): string =>
  e instanceof ApiError && (e.body.code === 'figure_expired' || e.body.code === 'figure_unknown')
    ? '配图已过期，没有保存到学习情况，请重新批改这张照片。'
    : '没能保存到学习情况，请检查网络后重新批改。';

export const saveWithFigures = (res: GradeResult, marked: GradedItem[], figs: Figs, onFail: (message: string) => void) => {
  const toSave = homeworkAttempts({ ...res, items: marked }); // saved after confirmation (SPEC §4.1)
  if (!toSave.length) return;
  const withFigure = withFigures(toSave, homeworkOccurrences({ ...res, items: marked }), figs.state);
  void saveAttempts(withFigure).catch((e) => onFail(saveFailure(e)));
};

const figureCardFor = (res: GradeResult, figs: Figs) => (it: GradedItem, i: number): ReactNode => {
  const slot = it.occ === undefined ? undefined : figs.state.slots[slotKey(it.occ)]; // the steps of one question share an occurrence id
  const first = res.items.findIndex((x) => x.occ === it.occ) === i;
  return slot && first ? <FigureCard slot={slot} onStage={(r) => figs.stage(slot, r)} onUpload={(f) => figs.upload(slot, f)} onMissing={() => figs.markMissing(slot)} /> : null;
};

type Props = {
  res: GradeResult; lang: Lang; edits: Record<number, string>; onEdit: (i: number, v: string) => void;
  figs: Figs; figureWait: string; busy: boolean; onConfirm: () => void;
};

export const ConfirmPanel = ({ res, lang, edits, onEdit, figs, figureWait, busy, onConfirm }: Props) => (
  <>
    <h2 style={{ marginTop: 16 }}>{t(lang, 'confirmTitle')}</h2>
    <p className="note">{t(lang, 'confirmHint')}</p>
    {res.rightOptions?.length ? <details open className="choices-read"><summary>右边的选项 · 请确认连线的字母</summary>
      {res.rightOptions.map((line, i) => <div key={i}>{line}</div>)}</details> : null}
    <ConfirmList items={res.items} lang={lang} edits={edits} onEdit={onEdit} figureOf={figureCardFor(res, figs)} />
    {figureWait && <div className="note figure-wait" role="status">{figureWait}</div>}
    <div className="row" style={{ marginTop: 14 }}>
      <button className="btn pri" disabled={busy || Boolean(figureWait)} onClick={onConfirm}>{t(lang, 'confirmGo')}</button>
    </div>
  </>
);
