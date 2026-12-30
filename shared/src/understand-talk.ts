import type { CheckTurn } from './check-talk';
import type { KeyWord } from './understand/words';
import type { MeaningPart } from './understand/parts';
import type { UnderstandEvent } from './understand/types';

export type UnderstandTalkEvent = Exclude<UnderstandEvent, { type: 'compared' } | { type: 'explained' }>;

export type UnderstandTurn = CheckTurn & {
  words?: readonly KeyWord[];
  pieces?: readonly string[];
  meaning?: string;
  parts?: readonly MeaningPart[];
  forgotten?: readonly KeyWord[];
};

export type UnderstandReply = UnderstandTurn | { kind: 'expired' | 'unavailable'; message: string };
