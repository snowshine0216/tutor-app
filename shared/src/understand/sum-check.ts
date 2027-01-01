// Reuse shared/src/teach arithmetic checkers, adding spoken formulations that omit operators.
import { hasFalseEquation } from '../teach/math-claims';
import { numberWord } from '../teach/numbers';

const EN_NUM = '(?:\\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)';
const ZH_NUM = '(\\d+|[零一二两三四五六七八九十百]+)';
const EN_SUM = new RegExp(`\\b(${EN_NUM})\\s+and\\s+(${EN_NUM})\\s+(?:makes?|gives?|equals?|is)\\s+(${EN_NUM})\\b`, 'gi');
const ZH_PUT_SUM = new RegExp(`把\\s*${ZH_NUM}\\s*(?:个|只|块|颗|支|根)?\\s*(?:和|与|跟)\\s*${ZH_NUM}\\s*(?:个|只|块|颗|支|根)?\\s*(?:加起来|合起来)\\s*(?:就)?\\s*(?:得到|得出|得|是|等于)\\s*${ZH_NUM}`, 'g');
const ZH_ADD_SUM = new RegExp(`${ZH_NUM}[^加。！？!?]{0,6}(?:再)?加(?:上)?\\s*${ZH_NUM}[^。！？!?]{0,8}(?:一共|就是|是)有?\\s*${ZH_NUM}`, 'g');

const UNIT = '(?=\\s*(?:个|只|块|颗|支|根|张|本|条|朵|棵|辆|人|元|[。！!，,]|$))';
const GAP = '[^。！？!?\\d]{0,14}?';
const TAKE_STORY = new RegExp(`${ZH_NUM}${GAP}(?:飞走|游走|拿走|吃掉|吃|送走|借走|用掉|减去|减)了?\\s*${ZH_NUM}${GAP}(?:还剩下?|剩下(?:的)?(?:就)?是?|还有)\\s*${ZH_NUM}${UNIT}`, 'g');
const ADD_STORY = new RegExp(`${ZH_NUM}${GAP}(?:又买|又来|再来|又给|买)了?你?\\s*${ZH_NUM}${GAP}(?:一共|现在)(?:就)?(?:有|是)?\\s*${ZH_NUM}${UNIT}`, 'g');

const hasBadSum = (text: string, regex: RegExp, sign: 1 | -1): boolean =>
  [...text.matchAll(regex)].some((m) => {
    const [a, b, c] = [numberWord(m[1]!), numberWord(m[2]!), numberWord(m[3]!)];
    return a !== null && b !== null && c !== null && a + sign * b !== c;
  });

export const hasWrongSum = (text: string): boolean =>
  hasFalseEquation(text)
  || [EN_SUM, ZH_PUT_SUM, ZH_ADD_SUM, ADD_STORY].some((regex) => hasBadSum(text, regex, 1))
  || hasBadSum(text, TAKE_STORY, -1);
