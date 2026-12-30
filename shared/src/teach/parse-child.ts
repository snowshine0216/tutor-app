// Recognize a complete reply or ask again. Numbers embedded in prose never count as answers.
import { acknowledgement, answerShapes, asksQuestion, bareReply, childControl, childText, offTopic } from './child-language';
import { calcAnswer } from './child-math';
import { earlyComparisonReply } from './early-compare';
import { acceptedAnswer, listedOptionReply } from './child-options';
import type { TeachItem, TeachStep } from './types';

// “7 比较大。7 比较大。” is one reply said twice.
const saidOnce = (text: string): string => {
  const parts = text.split(/[。！!]+|\.(?=\s|$)/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 && parts.every((part) => part === parts[0]) ? parts[0]! : text;
};

export const readChildUtterance = (rawInput: string, step: TeachStep, item: TeachItem) => {
  const raw = rawInput.trim();
  if (raw.length > 180) return { kind: 'unclear' as const, text: raw };
  const text = saidOnce(childText(raw));
  const listed = listedOptionReply(text, step, item) ?? earlyComparisonReply(text, step, item);
  if (listed) return listed;
  const control = childControl(text);
  if (control) return { kind: control } as const;
  if (/^(?:is|are|do|does|can) (?:it|he|she|we|they|you)\b.*[?]$/.test(text)) return { kind: 'question' as const, text: raw };
  const forms = answerShapes(text);
  const read = (form: string) => step.check.kind === 'calc' ? calcAnswer(form, step, item) : acceptedAnswer(form, step, item);
  const sensitiveQuestion = /吗[?？]?$/.test(text) && !/^[-\d.零〇一二两三四五六七八九十百]+吗[?？]?$/.test(text);
  const result = sensitiveQuestion ? read(forms[0] ?? '') : forms.map(read).find(Boolean);
  if (result) return result;
  if (asksQuestion(text)) return { kind: 'question' as const, text: raw };
  if (acknowledgement.test(bareReply(text))) return { kind: 'ack_only' as const };
  if (offTopic(text)) return { kind: 'off_topic' as const, text: raw };
  return { kind: 'unclear' as const, text: raw };
};
