import { checkUnderstandReply, hasWrongSum, photoLeaks, type UnderstandItem, type UnderstandLanguage, type UnderstandTurn } from '@tutor/shared';

type TurnOptions = {
  session: string;
  item: UnderstandItem;
  text: string;
  language: UnderstandLanguage;
  ended?: boolean;
  wait?: boolean;
  failed?: boolean;
  showMeaning?: boolean;
};

// Single check for stored photo meaning before it is shown or spoken anywhere.
export const safeWholeMeaning = (item: UnderstandItem): string | undefined =>
  item.meaning && !photoLeaks(item.meaning, item) && !hasWrongSum(item.meaning) && checkUnderstandReply(item.meaning, item).ok
    ? item.meaning
    : undefined;

export const buildUnderstandTurn = (opts: TurnOptions): UnderstandTurn => {
  const meaning = opts.showMeaning ? safeWholeMeaning(opts.item) : undefined;
  return {
    kind: 'turn',
    session: opts.session,
    step: 0,
    steps: 0,
    question: '',
    lines: opts.text ? [{ text: opts.text, language: opts.language }] : [],
    ended: Boolean(opts.ended),
    wait: Boolean(opts.wait),
    ...(opts.item.keywords.length ? { words: opts.item.keywords } : {}),
    ...(meaning ? { meaning } : {}),
    ...(opts.failed ? { failed: true } : {}),
  };
};
