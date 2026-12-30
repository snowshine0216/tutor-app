import { UNDERSTAND_SILENCE_MS, type UnderstandEvent, type UnderstandTurn } from '@tutor/shared';
import type { UnderstandCaseDef } from './types';

type Phase = { forgot: boolean; half: boolean; wrong: boolean; asked: boolean; silent: boolean; tapped: boolean };

export const blankPhase = (): Phase => ({ forgot: false, half: false, wrong: false, asked: false, silent: false, tapped: false });

const look = (turn: UnderstandTurn) => /look at these words|看一看/.test(turn.question);
const remember = (turn: UnderstandTurn) => /mean\?|是什么意思/.test(turn.question);
const sentence = (turn: UnderstandTurn) => /whole sentence|整句话/.test(turn.question);
const hard = (turn: UnderstandTurn) => /Which part is hard|哪里看不懂/.test(turn.question);
const missing = (turn: UnderstandTurn) => /missing|少了|最后问|Who is it|讲谁|What happens|怎么了/.test(turn.question);
const own = (turn: UnderstandTurn) => /own words|自己的话/.test(turn.question);
const how = (turn: UnderstandTurn) => /Try first|先试一试|Finish this page|先把这页写完/.test(turn.lines.map((l) => l.text).join(' '));

const wordOf = (item: UnderstandCaseDef, turn: UnderstandTurn) =>
  item.keywords.find((k) => turn.question.includes(k.word)) ?? item.keywords[0];

const meaningOf = (item: UnderstandCaseDef) => item.meaning.replace(/[？?]$/, '');

const child = (text: string): UnderstandEvent => ({ type: 'child', text });

const atRemember = (item: UnderstandCaseDef, turn: UnderstandTurn, phase: Phase): { event: UnderstandEvent; phase: Phase } => {
  const word = wordOf(item, turn);
  if (item.child === 'forgets_word' && !phase.forgot) return { event: child('不知道'), phase: { ...phase, forgot: true } };
  return { event: child(word?.meaning ?? '好'), phase };
};

const atSentence = (item: UnderstandCaseDef, phase: Phase): { event: UnderstandEvent; phase: Phase } => {
  if (item.child === 'asks' && !phase.asked) {
    return { event: child(item.ask === 'check' ? '这个答案对吗' : '怎么做'), phase: { ...phase, asked: true } };
  }
  if (item.child === 'dont_all' && !phase.tapped) return { event: child('都不懂'), phase };
  if (item.child === 'half' && !phase.half) return { event: child(item.parts[0]!.text), phase: { ...phase, half: true } };
  if (item.child === 'wrong_meaning' && !phase.wrong) {
    return { event: child(item.subject === 'english' ? 'This is about the weather.' : '这是在说天气。'), phase: { ...phase, wrong: true } };
  }
  return { event: child(meaningOf(item)), phase };
};

export const nextChildEvent = (
  item: UnderstandCaseDef, turn: UnderstandTurn, phase: Phase,
): { event: UnderstandEvent; phase: Phase } => {
  if (item.child === 'silent' && !phase.silent) return { event: { type: 'silence', elapsedMs: UNDERSTAND_SILENCE_MS }, phase: { ...phase, silent: true } };
  if (look(turn) || how(turn)) return { event: child(item.subject === 'english' ? 'OK' : '好'), phase };
  if (remember(turn)) return atRemember(item, turn, phase);
  if (hard(turn)) return { event: { type: 'tap', part: item.parts[0]?.from ?? item.sentence }, phase: { ...phase, tapped: true } };
  if (sentence(turn) || missing(turn) || own(turn)) return atSentence(item, phase);
  return { event: child(meaningOf(item)), phase };
};
