// Test helper: one missing-letter question on readingKit, what the tutor says and whether an answer was saved right.
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

export const session = (sentence: string, answer: string, accepted: readonly string[] = [], evidence = '') => {
  const lesson: KeyedLesson = { id: 'spelled', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
    { kind: 'fill', sentence, answer, accepted, evidence, options: [], meaning: '补全单词', prompt: '缺哪个字母？' },
  ] })) };
  const saved: boolean[] = [];
  const kit = readingKit(lesson, { focus: () => 1, onAnswer: (_q, _answer, v) => saved.push(v.right) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, 1);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    await kit.run([{ callId: answer, name: 'check_answer', args: { n: 1, answer } }]);
    return saved.length;
  };
  return { say, check, saved };
};
