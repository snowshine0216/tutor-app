import type { CheckTurn } from './check-talk';
import type { KeyWord } from './understand/words';
import type { UnderstandEvent } from './understand/types';

export type UnderstandTalkEvent = UnderstandEvent;

export type UnderstandTurn = CheckTurn & {
  words?: readonly KeyWord[];
  meaning?: string;
  failed?: boolean;
};

export type UnderstandReply = UnderstandTurn | { kind: 'expired' | 'unavailable'; message: string };
