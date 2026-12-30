// R65 (G1a, D55): a question with printed choices (叔叔(sū shū), A. This B. These, ①爷爷 ②叔叔). Her answer and the key are
// each ONE printed choice: a key that is the whole word's pinyin (shū shu) becomes the choice it contains (shū), and a reading
// that names several choices is confirmed by a grown-up, never marked wrong. Pure.
import type { GradedItem } from './types';
import { samePinyin, syllablesOf } from './pinyin';
import { toAscii } from './width';

// A label needs its delimiter (A. / b) / 1、), except a circled number: "I live…" or "sū" has no label.
const LABELLED = /^\s*(?:([①-⑳])|([A-Za-z]|\d{1,2})[.)．、:：])\s*(.*)/s;
const BARE_LABEL = /^\s*([A-Za-z]|\d{1,2})[.)．、:：]\s*$/;
const matchLabel = (s: string) => toAscii(s).match(LABELLED);
const flat = (s: string) => toAscii(s).toLowerCase().replace(/[.!?。！？,，\s]/g, '');
const same = (a: string, b: string) => (flat(a) !== '' && flat(a) === flat(b)) || samePinyin(a, b);

const namesOf = (option: string): string[] => {
  const m = matchLabel(option);
  return m ? [option, m[1] ?? m[2] ?? '', m[3] ?? ''] : [option];
};

const matchesOption = (text: string, option: string): boolean => {
  const names = namesOf(option);
  const bare = toAscii(text).match(BARE_LABEL)?.[1];
  return names.some((x) => same(text, x)) || Boolean(bare && names.length > 1 && same(bare, names[1] ?? ''));
};

/** An option without its label: "1. 始于足下" → 始于足下. */
export const optionText = (option: string): string => matchLabel(option)?.[3]?.trim() || option.trim();

/** The option a text names (whole option, its label or its text without the label), or -1. */
export const optionIndex = (text: string, options: readonly string[]): number => {
  const hits = options.flatMap((o, k) => (matchesOption(text, o) ? [k] : []));
  return hits.length === 1 ? hits[0] ?? -1 : -1;
};

const partsOf = (token: string, options: readonly string[]): number[] => {
  if (optionIndex(token, options) >= 0) return [optionIndex(token, options)];
  return syllablesOf(token).map((s) => optionIndex(s, options)).filter((k) => k >= 0);
};

/** The options a reading names, in order, once each: "sū shū" → both; parts that name no option are skipped. */
export const pickedOptions = (text: string, options: readonly string[]): number[] =>
  [...new Set(text.split(/[\s,，、;；/]/).flatMap((t) => partsOf(t, options)))];

const keyIndex = (it: GradedItem, options: readonly string[]): { k: number; key: string } | null => {
  const direct = optionIndex(it.correct_answer, options);
  if (direct >= 0) return { k: direct, key: it.correct_answer };
  const inKey = pickedOptions(it.correct_answer, options);
  const [k] = inKey;
  if (inKey.length !== 1 || k === undefined) return null;
  const key = options[k];
  return key === undefined ? null : { k, key };
};

const confirmFirst = (it: GradedItem, key: string): GradedItem =>
  ({ ...it, correct_answer: key, suspect: true, is_correct: false, read_confidence: Math.min(it.read_confidence ?? 0, 0.5) });

const marked = (it: GradedItem, key: string, ok: boolean): GradedItem =>
  ({ ...it, correct_answer: key, suspect: false, is_correct: ok, error_type: ok ? '' : it.error_type || 'concept' });

/** Only for a written answer with no maths check (verifyItem decides that). Returns `it` itself when it decides nothing. */
export const verifyChoice = (it: GradedItem): GradedItem => {
  const options = it.options;
  const found = options && options.length >= 2 ? keyIndex(it, options) : null;
  if (!options || !found) return it;
  const picked = optionIndex(it.student_answer, options);
  if (picked >= 0) return marked(it, found.key, picked === found.k);
  if (pickedOptions(it.student_answer, options).length >= 2) return confirmFirst(it, found.key);
  return found.key === it.correct_answer ? it : { ...it, correct_answer: found.key }; // undecided: the model's mark stays
};
