// What the Talk page shows while the tutor uses its tools (pure reducer over relay messages; see voice/relay.ts).
import type { GradedItem, StudyPoint, Subject } from '@tutor/shared';
import type { PracticeSet } from '../api';
import type { VideoTask } from '../reading/video';

export type Mark = 'right' | 'hint' | 'wrong';
export type ToolView = {
  busy: string[];
  photo: { callId: string } | null; // check_homework is waiting for her photo
  sheet: { subject: Subject; title: string; items: GradedItem[]; rightOptions?: string[]; notes?: string[]; points?: StudyPoint[]; skipped?: string[]; pending: number[] } | null;
  practice: { set: PracticeSet; marks: Record<number, Mark> } | null;
  writing: { kind: 'hanzi' | 'word'; text: string } | null; // show_writing (D30)
  video: { topic: string; task: VideoTask } | null; // make_video (B2)
};
type Verdict = { right?: boolean; hint?: string; correct_answer?: string; error?: string };
export type ToolEvent =
  | { type: 'tool'; name: string; callId: string }
  | { type: 'toolDone'; names: string[]; callIds: string[] }
  | { type: 'photoSent' }
  | { type: 'ended' }
  | { type: 'reset' }
  | { type: 'show'; view: 'sheet'; subject: Subject; title: string; items: GradedItem[]; rightOptions?: string[]; notes?: string[]; points?: StudyPoint[]; skipped?: string[]; pending: number[] }
  | { type: 'show'; view: 'practice'; set: PracticeSet }
  | { type: 'show'; view: 'practiceMark'; id: number; verdict: Verdict }
  | { type: 'show'; view: 'writing'; kind: 'hanzi' | 'word'; text: string }
  | { type: 'show'; view: 'video'; topic: string; task: VideoTask }
  | { type: string };

export const NO_TOOLS: ToolView = { busy: [], photo: null, sheet: null, practice: null, writing: null, video: null };
const QUICK = new Set(['record_attempt']);

export const practiceMark = (v: Verdict | undefined): Mark | '' =>
  !v || v.error ? '' : v.right ? 'right' : v.correct_answer ? 'wrong' : v.hint ? 'hint' : '';

const show = (s: ToolView, ev: Extract<ToolEvent, { type: 'show' }>): ToolView => {
  if ('pending' in ev) return { ...s, sheet: { subject: ev.subject, title: ev.title, rightOptions: ev.rightOptions, notes: ev.notes, points: ev.points, skipped: ev.skipped, items: ev.items, pending: ev.pending } };
  if ('task' in ev) return { ...s, video: { topic: ev.topic, task: ev.task } };
  if ('kind' in ev) return { ...s, writing: { kind: ev.kind, text: ev.text } };
  if ('set' in ev) return { ...s, practice: { set: ev.set, marks: {} } };
  if ('verdict' in ev && s.practice) {
    const m = practiceMark(ev.verdict);
    return m ? { ...s, practice: { ...s.practice, marks: { ...s.practice.marks, [ev.id]: m } } } : s;
  }
  return s;
};

export const toolsReduce = (s: ToolView, ev: ToolEvent): ToolView => {
  if (ev.type === 'tool' && 'name' in ev) {
    const busy = QUICK.has(ev.name) ? s.busy : [...s.busy, ev.name];
    return { ...s, busy, photo: ev.name === 'check_homework' ? { callId: ev.callId } : s.photo };
  }
  if (ev.type === 'toolDone' && 'names' in ev) {
    const photo = s.photo && ev.callIds.includes(s.photo.callId) ? null : s.photo; // a newer request stays open
    return { ...s, busy: s.busy.filter((n) => !ev.names.includes(n)), photo };
  }
  if (ev.type === 'photoSent') return { ...s, photo: null };
  if (ev.type === 'ended') return { ...s, busy: [], photo: null };
  if (ev.type === 'reset') return NO_TOOLS; // F6: the new photo's sheet follows
  if (ev.type === 'show') return show(s, ev as Extract<ToolEvent, { type: 'show' }>);
  return s;
};

const STATUS: Record<string, string> = {
  check_homework: '喵老师在看你的作业…', make_practice: '喵老师在出题…', get_learner_summary: '喵老师在翻学习记录…',
};
export const toolStatus = (s: ToolView): string =>
  s.photo ? '拍一张作业照片给喵老师看吧 📷' : s.busy.map((n) => STATUS[n]).find(Boolean) ?? '';
