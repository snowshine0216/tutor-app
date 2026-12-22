// Curated pilot declarations (T107 slice 0a): code, not Markdown. Sources: tasks/tutor-verification-example.md.
import type { Binding, CheckDecl } from './types';

const PLAN = 'tasks/tutor-verification-example.md';
const T105 = { spec: 'docs/SPEC-reading-worksheet-regressions.md', ref: 'T105 A1' };

export const CHECKS: readonly CheckDecl[] = [
  { id: 'reading.next.listen', status: 'proposed', plan: PLAN + '#a--下一题--读题目和选项--自动语音追问',
    summary: 'With auto on, the first full Read after 下一题 listens once on the new question (one-use navigation intent).',
    counterexample: 'Resuming after 下一题 must preserve the ordinary same-question stop, auto-off and stale-completion protections.',
    paths: ['web/src/reading/ReadButton.tsx', 'web/src/reading/ReadAlong.tsx', 'web/src/reading/useReadAlong.ts', 'web/src/reading/ReadParts.tsx', 'web/src/reading/auto-conversation.ts', 'web/src/voice/reader.ts'] },
  { id: 'reading.receipt.source', status: 'proposed', plan: PLAN + '#b--show-who-saved-the-review',
    summary: 'One formatter shows 已手动加入学习情况 for review and 已自动加入学习情况 for help or wrong, from a confirmed server receipt.',
    counterexample: 'A successful manual save becomes automatic after returning to the question. A failed save must never show success.',
    paths: ['web/src/reading/Remember.tsx', 'web/src/reading/receipts.ts', 'web/src/reading/ReadAlong.tsx', 'web/src/reading/useReadAlong.ts', 'web/src/reading/ReadParts.tsx', 'web/src/reading/FollowUp.tsx', 'backend/src/memory/reading-decision.ts', 'backend/src/routes/reading.ts'] },
  { id: 'figure.extract', status: 'proposed', plan: PLAN + '#c--keep-the-original-几何体-diagram-in-学习情况',
    summary: 'Reading and grading contracts distinguish text-only, diagram present and region uncertain; crops use the original pixels.',
    counterexample: 'A known visual question must never be saved as complete when its figure is unavailable.',
    paths: ['backend/src/brain/reading.ts', 'backend/src/brain/parse.ts', 'web/src/photo.ts'] },
  { id: 'figure.attach', status: 'proposed', plan: PLAN + '#c--keep-the-original-几何体-diagram-in-学习情况',
    summary: 'A server-issued crop reference is bound to the item occurrence before saving; the voice payload never carries it.',
    counterexample: 'No image data, paths or private references may reach the voice provider, and a missing figure never borrows a nearby question\'s image.',
    paths: ['backend/src/routes/reading.ts', 'backend/src/routes/voice.ts', 'backend/src/voice/tools/sheet.ts', 'web/src/pages/Check.tsx', 'web/src/check/ConfirmPanel.tsx', 'web/src/photo.ts'] },
  { id: 'figure.history', status: 'proposed', plan: PLAN + '#c--keep-the-original-几何体-diagram-in-学习情况',
    summary: 'Attempts optionally link to a figure; matching uses source identity, item occurrence and figure identity.',
    counterexample: 'Two different figures with the same text must stay distinct while rechecking the same question still counts once.',
    paths: ['backend/src/memory/question.ts', 'backend/src/memory/attempts.ts', 'backend/src/memory/history.ts', 'backend/src/memory/summary.ts', 'backend/src/memory/reading.ts', 'backend/src/store/migrations.ts'] },
  { id: 'figure.display', status: 'proposed', plan: PLAN + '#c--keep-the-original-几何体-diagram-in-学习情况',
    summary: '答题记录 shows an enlargeable original figure; soft deletion revokes access; old rows stay readable.',
    counterexample: 'Never infer an old image from similar text, and a nonempty image URL alone proves nothing.',
    paths: ['web/src/dashboard/History.tsx', 'web/src/api.ts', 'backend/src/routes/attempt-management.ts'] },
];

const READING_JOURNEY = ['qa/e2e/journeys/j11-reading.spec.ts'];
const AUDIO = ['j11-auto-mode', 'j11-audio-owner', 'j11-voice-question', 'j11-turn-actions'];

export const BINDINGS: readonly Binding[] = [
  { paths: ['web/src/reading/ReadButton.tsx', 'web/src/reading/ReadAlong.tsx', 'web/src/reading/useReadAlong.ts', 'web/src/reading/ReadParts.tsx', 'web/src/reading/auto-conversation.ts', 'web/src/voice/reader.ts'],
    subFeatures: AUDIO, checks: ['reading.next.listen'], corrections: ['R127', 'R147'], criteria: [T105],
    controls: ['web/src/voice/reader.test.ts', 'web/src/reading/auto-conversation.test.ts', ...READING_JOURNEY] },
  { paths: ['web/src/reading/Remember.tsx', 'web/src/reading/receipts.ts', 'web/src/reading/FollowUp.tsx'],
    subFeatures: ['j11-first-answer', 'j11-english-fills', 'j11-follow-up'], checks: ['reading.receipt.source'], corrections: ['R150'],
    criteria: [{ spec: 'docs/SPEC-reading-worksheet-regressions.md', ref: 'T105 G4' }],
    controls: ['web/src/reading/receipts.test.ts', 'backend/src/routes/reading-actions.test.ts', ...READING_JOURNEY] },
  { paths: ['backend/src/memory/question.ts', 'backend/src/memory/summary.ts', 'backend/src/memory/reading.ts'],
    subFeatures: ['j9-dashboard', 'j12-select', 'j14-single', 'j14-bulk', 'j11-first-answer'], checks: ['figure.history'], corrections: [], criteria: [],
    controls: ['backend/src/memory/summary.test.ts', 'backend/src/memory/reading.test.ts', 'backend/src/memory/reading-model.test.ts'] },
];
