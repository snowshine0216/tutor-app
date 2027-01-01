// Refuse judgements of her answer while allowing non-judgement uses of 对/错/正确/right/wrong/correct.
const normalizeQuotes = (text: string): string =>
  text.normalize('NFKC').replace(/[’‘]/g, "'");

const BENIGN_PATTERNS: readonly RegExp[] = [
  /对不对|是不是对的|对的?(?:或者?|还是)(?:不对|错)的?|(?:不对|错)的?(?:或者?|还是)对的?|对错/g,
  /别怕\s*(?:算|做|写|选|答|说|填)?错(?:了)?/g,
  /没关系[，,。！!]?\s*(?:算|做|写|选|答|说|填)?错(?:了)?/g,
  /错(?:了)?也没关系/g,
  /(?<!你的|是|完全|非常|很|都)正确的\s*(?:做法|偏旁|读音|选项|意思|词|字|数|写法|方法|顺序|句子|步骤|答案)/g,
  /^对了[，,]\s*(?=\S)/g,
  /^对[，,]\s*(?=(?:要|题目|这道?题|我们)(?!就?选))/g,
  /\b(?:okay|ok|fine|all right)\s+to\s+get\s+(?:it\s+)?wrong\b/gi,
  /\bdon't\s+worry\s+about\s+getting\s+(?:it\s+)?wrong\b/gi,
  /\b(?:which|what)\b[^.!?]*\b(?:sounds?|is|seems?|looks?)\s+(?:correct|right)\b[^.!?]*\?/gi,
];

const VERDICT = /^(?:对的|对[，,!！]|不对|没错|错了)|答对|答错|没错|说得对|说错了|写对了|写错了|选对了|选错了|填对了|填错了|做对了|做错了|算对了|算错了|回答正确|回答错误|完全正确|非常正确|很正确|这句话(?:说得|就)?是?(?:对|错)的(?!吗)|你的?答案[^，,。！!]{0,6}(?:正确|对|错)|你[^，,。！!]{0,6}错[啦了]|不对|(?<![a-z])(?:you(?:'re| are)|it(?:'s| is))\s+(?:right|wrong|correct)\b|\bthat(?:'s| is)\s+(?:not\s+)?(?:right|wrong|correct)\b|\byou got it (?:right|wrong)\b|^(?:对|对了|错|错了|正确|right|wrong|correct)[!！。.。]*$/i;

const stripBenign = (text: string): string =>
  BENIGN_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, ' '), normalizeQuotes(text).trim());

export const isVerdict = (text: string): boolean =>
  VERDICT.test(stripBenign(text));
