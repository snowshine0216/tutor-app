import { extractMeaningWord, extractPronounceWord, isHelpQuestion, optionIndex, type Subject } from '@tutor/shared';
import { needsHelp } from './reading-intent';
import { isMethodQuestion } from './note-intent';

const READING_NEXT = /^(?:(?:耶|好|嗯|那|走吧|继续)[，,\s]*)*(?:下一题|换下一题|我?[想要]?换一题|跳过|跳过这题|next|next one|skip|go to the next one|go next)(?:[，,\s]*(?:下一题|next|next one))*[.!。！？\s]*$/i;
const ANSWER_NEXT = /(?:[，,\s]+(?:next one|next)|下一题|跳过)[.!。！？\s]*$/i;
const VERIFY = /对吗|对不对|正确吗|是不是对的|是对的吗|有没有答对|^(?:am i right|is my answer (?:right|correct)|is it|is that|is this)\b[^.!]*$|\bright[?？]$/i;
// “不要跳过” ends like a move, so a refusal is read first. “不会，跳过” is a move: the comma ends the refusal.
const STAY = /(?:不想|不要|不用|先不|别)[^，,。.!！?？\s]{0,4}(?:下一题|换一题|跳过)|\b(?:don['’]?t|do not|not)\b(?!\s*(?:know|understand|get))[^,.!?，。]{0,20}\b(?:next|skip)\b/i;
const AGAIN = /再说一?[遍次]|没听(?:清|见|到)|\b(?:say|read) (?:it|that|this) again\b|\b(?:didn['’]?t|did not|can['’]?t|cannot) hear\b/i;
// A guess put as a question, or a wish to see the answer: both wait for 检查作业, and neither may reach the model.
const VERIFY_ZH = /(?:[做写答算选填]|答案)对(?:了吗|了没|没)|这样(?:[做写填选])?(?:行|可以|对)吗|(?<!怎么|如何)(?:检查|批改)(?:一下|一遍|吧|$)/;
const VERIFY_EN = /^is .{1,30}\b(?:right|correct)\b|\bdid i get (?:it|this|that) right\b/i;
const GUESS = /^(?:那|这个?|答案|我[写选填]的?)?(?:应该)?(?:是不是.{1,12}|是.{1,12}吗)[?？。\s]*$/;
const ABOUT_THE_QUESTION = /[问用让读念]|意思|什么|怎么|哪|几|多少|加法|减法/;
const WANTS_ANSWER = /(?:告诉我|给我|[想要]?看一?下?)(?:正确)?答案|答案(?:是|等于)(?:什么|多少|啥|几)|\b(?:tell|show|give) me the answer\b|\bwhat(?:['’]s| is) the answer\b/i;
const asksCheck = (s: string) => VERIFY.test(s) || VERIFY_ZH.test(s) || VERIFY_EN.test(s) || WANTS_ANSWER.test(s)
  || (GUESS.test(s) && !ABOUT_THE_QUESTION.test(s));
const ASKS = /是不是|先.{0,4}哪|哪[个一]步?$|怎么|[吗呢?？]$/;
const READ = /问(?:的是|的)?(?:什么|啥)|(?:读|念)(?:给我听|一[下读念]|这)|[读讲念]{2}这|\bread (?:it |this |that )?to me\b|\bwhat (?:does|is) (?:it|this|that|the question|this question)(?: asking| ask| mean)\b|\bexplain\b|读题|读一遍|读一下|念题|念一遍|读这|念这|再读|重读|题意|选项.*(?:原文|是什么)|再举个例子|举(?:个|一个)例子|这题.*问什么|\bread (?:it|this|the|question|again)\b|\brepeat\b/i;

// Only the printed options can disambiguate an utterance that sounds like a question.
export const readingIntent = (text: string, options: readonly string[]) => {
  const words = text.trim();
  if (!words) return 'help';
  if (optionIndex(words, options) >= 0) return 'answer';
  if (STAY.test(words) || AGAIN.test(words)) return 'help';
  if (READING_NEXT.test(words) || ANSWER_NEXT.test(words)) return 'next';
  if (extractMeaningWord(words) || extractPronounceWord(words)) return 'help';
  if (asksCheck(words)) return 'check';
  if (/^(?:how|why)$/i.test(words) || READ.test(words) || ASKS.test(words) || needsHelp(words) || isMethodQuestion(words) || isHelpQuestion(words)) return 'help';
  return 'answer';
};

export const readingReceipt = (subject: Subject, kind: 'answer' | 'check', invite = false) => {
  if (subject === 'english') return kind === 'check'
    ? "Let's finish this page first, then check it together, okay?"
    : "Okay, write it down! We'll check when the page is done." + (invite ? ' Shall we look at the next question?' : '');
  return kind === 'check' ? '先把这页写完，再去检查作业一起看，好吗？'
    : '好，把它写在纸上吧。整页写完，去检查作业看看。' + (invite ? '要看下一题吗？' : '');
};

export const readingEnd = (subject: Subject) => subject === 'english' ? 'That was the last question!' : '这已经是最后一题啦！';
