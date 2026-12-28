// Direct kit and persistence seams for historical reading correction guards.
import { assessTurn, askJudgingLesson, parseLesson, type Conversation } from '../brain/reading';
import type { BrainDeps } from '../brain/call';
import { needsHelp } from '../brain/reading-intent';
import { OFF, type FigureArg, type FigureFeature } from '../figures/feature';
import { recordTurn } from '../memory/reading';
import { tryLinkPhotos } from '../photos/link';
import type { Db } from '../store/db';
import { readingFor } from './voice';
import { personaFor } from '../voice/persona';
import { fakeVoice } from '../voice/fake-provider';
import { startRelay } from '../voice/relay';
import { readingKit, type ReadingKitOptions } from '../voice/tools/reading';

export const judgingPage = (sheet: object | string, id = 'historical'): Conversation => ({
  lesson: { ...parseLesson(typeof sheet === 'string' ? sheet : JSON.stringify(sheet)), id },
  turns: [], recorded: new Map(), solved: new Map(),
});

export const recordJudgingText = (db: Db, dataDir: string, page: Conversation, n: number, question: string, figure?: FigureArg, feature: FigureFeature = OFF) => {
  const assessment = assessTurn(page, question, n);
  const mistake = recordTurn(db, { feature, dataDir }, page, n, assessment.kind === 'verdict'
    ? { kind: 'answer', ...assessment.verdict } : { kind: needsHelp(question) ? 'help' : 'ignore' }, new Date(), figure);
  if (mistake && dataDir) tryLinkPhotos(db, dataDir);
  return { assessment, mistake };
};

export const judgingText = async (d: BrainDeps, db: Db, dataDir: string, page: Conversation, n: number, question: string) => {
  const { assessment, mistake } = recordJudgingText(db, dataDir, page, n, question);
  return { ...await askJudgingLesson(d, page, question, async () => '', n, undefined, assessment), mistake };
};

type Voice = ReturnType<typeof fakeVoice>;
export const openJudgingRelay = async (db: Db, voice: Voice, page: Conversation, opts: ReadingKitOptions & {
  at?: number; dataDir?: string; receive?: (m: Record<string, unknown>) => void;
} = {}) => {
  let focus = opts.at ?? 1;
  const show = (m: object) => opts.receive?.(m as Record<string, unknown>);
  const save = (n: number, event: Parameters<typeof recordTurn>[4]) => {
    const mistake = recordTurn(db, { feature: OFF, dataDir: opts.dataDir ?? '' }, page, n, event);
    if (mistake && opts.dataDir) tryLinkPhotos(db, opts.dataDir);
    if (mistake) show({ type: 'mistakeSaved', ...mistake });
  };
  const kit = readingKit(page.lesson, { ...opts, judgeAnswers: true, show, focus: () => focus,
    onAnswer: (n, _answer, verdict) => save(n, { kind: 'answer', ...verdict }),
    onHelp: n => save(n, { kind: 'help' }), onAdvance: n => { focus = n; } });
  const settings = { tutorName: '喵老师', childName: '', voice: 'v', speed: 0 };
  return startRelay({ provider: voice.provider, kit, socket: { sendJson: show, sendBinary() {}, close() {} },
    settings: { ...settings, reading: readingFor(page, focus) },
    updateInstructions: n => personaFor({ ...settings, reading: readingFor(page, n), judgeAnswers: true }),
    initialFocus: focus, focus: n => { focus = n; }, record() {}, now: () => new Date() });
};

export const collectJudgingRelay = async (db: Db, voice: Voice, page: Conversation, opts?: Parameters<typeof openJudgingRelay>[3]) => {
  const received: Record<string, unknown>[] = [];
  const relay = await openJudgingRelay(db, voice, page, { ...opts, receive: m => received.push(m) });
  return { relay, received };
};
