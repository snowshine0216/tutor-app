import { hasFalseEquation } from './math-claims';

export const childText = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

export const bareReply = (text: string): string =>
  text.trim().replace(/^[。.!?！？，, "'“”]+|[。.!?！？，, "'“”]+$/g, '');

const stop = /^(?:请)?(?:老师[,，\s]*)?(?:我)?(?:不想(?:再)?(?:听|学|做|玩)(?:了)?|不(?:听|做|学|玩)了|别(?:再)?说了|先停一下|结束|停止|停下?|拜拜|stop(?: please)?|please stop|bye)$/i;
const repeat = /^(?:(?:请|能不能|可以)?(?:再)?(?:说|念|读)(?:一)?(?:遍|次)|(?:再说一遍|重复一下)(?:好吗|吗)|(?:please )?(?:(?:say|read) (?:it |that )?again|repeat(?: that| it)?)(?: please)?|(?:one )?more time)$/i;
const waitLead = String.raw`(?:请)?(?:等(?:等|一?下|一等)|稍等(?:一下)?)`;
const waitAct = String.raw`(?:让)?我(?:再)?(?:想(?:一想|一下|想)|数(?:一数|一下|数))`;
const wait = new RegExp(`^(?:${waitLead}(?:[,，\\s]*${waitAct})?|${waitAct}|(?:please )?wait(?: a (?:second|moment))?|(?:give me|just) a (?:second|moment)|let me (?:think|count))$`, 'i');
const unknown = /^(?:(?:嗯|呃|额|啊|老师|我)[,\s]*)*(?:不(?:太)?会(?:算|做|写)?|不知道|忘(?:记)?[了啦]|记不得|没想出来|想不(?:到|出来)|i don'?t know|i do not know|idk|(?:i have )?no idea)[啊呀呢吧嘛]*$/i;
const understand = /^(?:我)?(?:不懂|听不懂(?:英文|英语)?|看不懂|没听懂|没看懂|不明白|不理解|(?:太|好)难(?:了)?|(?:i )?(?:don'?t|do not) understand|too hard)[啊呀呢吧]*$/i;
export const pureAck = /^(?:嗯+|哦+|啊+|懂了|明白了|知道了|会了)$/;
export const acknowledgement = /^(?:嗯+|哦+|啊+|好+|好的|行|可以|懂了|明白了|知道了|会了|是啊?|对啊?|ok|okay|got it|yes|yeah|sure)$/i;
export const yesNoQuestion = /((?<!不)是不是|(?<!不)对不对|好不好|行不行|能不能|可不可以|够不够|吗[？?\s]*$|\b(?:is|are|do|does|can|did|will)\b)/i;

const reveal = /^(?:我(?:想|要)(?:先)?|直接)?(?:看|告诉我)(?:正确)?答案$|^(?:show|tell) me the answer(?: please)?$/i;

export const asksForAnswer = (text: string): boolean =>
  reveal.test(bareReply(childText(text)));

export const immediateChildAction = (text: string) =>
  stop.test(bareReply(childText(text))) ? 'stop' : null;

export const childControl = (text: string) => {
  const bare = bareReply(text);
  if (stop.test(bare)) return 'stop';
  if (reveal.test(bare)) return 'answer_request';
  if (repeat.test(bare)) return 'repeat';
  if (wait.test(bare)) return 'wait';
  if (unknown.test(bare)) return 'dont_know';
  if (understand.test(bare)) return 'dont_understand';
  return null;
};

export const asksQuestion = (text: string): boolean =>
  /[?？]|为什么|为啥|怎么|(?<!不)是不是|能不能|可不可以|(?<!不)对不对|什么意思|啥意思|啥叫|什么叫|什么是|怎么读|解释一下|吗$|^几$|^什么$|^你说什么$|^我听不清$|^(?:我)?有一个问题$|\b(?:why|how|what|can you|could you|i have a question)\b/i.test(text);

export const offTopic = (text: string): boolean =>
  /^(?:(?:我)?(?:想|要|可以去|能去)(?:去)?(?:看(?:动画片|电视)|玩(?:游戏)?|吃冰淇淋|睡觉)|(?:我)?(?:肚子饿|饿了)|i(?: am|'m) (?:hungry|tired|sleepy))/.test(text);

// The reason has its own boundary. An alternative, correction, or second answer is ambiguous.
const reason = /^(.+?)[,.，。\s]*(?:因为|\s+because\s+)([^.!?。！？;；]{1,40})$/i;
const conflicting = /(?:还是|或者|不对|改成|答案(?:是|为)|\bor\b|\bthe answer is\b)/i;
const framing = [
  /^[,.，。\s]+|^[嗯哦啊呀呃额]+[,.，\s]*/,
  /^(?:我(?:觉得|认为|猜|想|算出来|知道了)|好像|肯定|当然|应该|大概|可能)/,
  /^(?:那个?|要(?=用)|只(?=有)|(?:就)?(?:是|用|选|填|写))/,
  /^(?:答案(?:是|为)?|等于|还?剩(?:下)?|(?:一共|总共|[合加]起来)(?:是|有)?|得(?:到)?)/,
  /^(?:i (?:think|guess|say|would choose)|(?:it|my answer) is|it's|use|choose|just|only)\b\s*/i,
];
const address = /(?:老师)[,，\s]*$/;
const suffix = /[\s,，]*(?:吧|啊|呀|啦|哦|呢|嘛)+$/;
const mildSuffix = /[的了]$/;

const shorterForms = (text: string): string[] => {
  const next = [address, suffix, ...framing].map((frame) => bareReply(text.replace(frame, '')))
    .find((form) => form && form !== text);
  return next && next !== text ? [text, ...shorterForms(next)] : [text];
};

const opinionDuplicate = /^(?:i (?:think|guess|say)|i'd say)\s+(?:it is|it's|the answer is)\s+([a-z]+)[.!?]*$/i;

export const answerShapes = (text: string): readonly string[] => {
  const bare = bareReply(text).replace(/^老师[,，\s]+/, '');
  const opinion = bare.match(opinionDuplicate);
  if (opinion) return [opinion[1]!];
  if (/\b([a-z]+) \1[.!?]*$/.test(text)) return [];
  const withReason = bare.match(reason);
  if (withReason && (conflicting.test(withReason[2]!) || hasFalseEquation(withReason[2]!))) return [];
  const clause = bareReply(withReason?.[1] ?? bare);
  return [...new Set(shorterForms(clause).flatMap((form) => [form, form.replace(mildSuffix, '')]))].filter(Boolean);
};
