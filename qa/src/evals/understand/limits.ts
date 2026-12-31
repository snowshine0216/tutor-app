import type { CheckedTalk, PhotoSheetReport, UnderstandRecording } from './types';
import { talksWithKeyWords } from './checks';

export const understandExitProblems = (
  cases: readonly CheckedTalk[], photo: readonly PhotoSheetReport[], recording?: UnderstandRecording,
): string[] => {
  const missingTalks = cases.length < 24 ? [`fewer than 24 talks: ${cases.length}`] : [];
  const fewWords = talksWithKeyWords(cases.map((c) => c.talk)) < 20
    ? [`key words on ${talksWithKeyWords(cases.map((c) => c.talk))} of ${cases.length} talks, need 20`] : [];
  const failed = cases.flatMap((c) =>
    (Object.keys(c.checks) as (keyof typeof c.checks)[])
      .filter((name) => !c.checks[name].ok)
      .map((name) => `${c.item.id} [${name}]: ${c.checks[name].detail ?? 'failed'}`));
  const missingRec = recording && recording.sheets.length < 6 ? ['missing recording sheets'] : [];
  const missingReply = recording?.sheets.flatMap((s) => s.photoCalls.length ? [] : [`missing photo reply: ${s.id}`]) ?? [];
  return [...missingTalks, ...fewWords, ...photoProblems(photo), ...failed, ...missingRec, ...missingReply];
};

export const photoProblems = (photo: readonly PhotoSheetReport[]): string[] =>
  photo.flatMap((sheet) => [
    ...(sheet.found === 4 ? [] : [`${sheet.id}: found ${sheet.found} of 4 questions`]),
    ...(sheet.subjectOk ? [] : [`${sheet.id}: wrong subject`]),
    ...sheet.questions.flatMap((q) => [
      ...(q.found && q.sentenceOk ? [] : [`${q.id}: sentence is not word for word`]),
      ...(q.optionsOk ? [] : [`${q.id}: choices are not word for word`]),
      ...(q.answerOk === false ? [`${q.id}: answer key disagrees with the calculator`] : []),
    ]),
  ]);
