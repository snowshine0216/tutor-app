// The four voice tools (SPEC §4.6), declared in session.tools. Descriptions tell the voice model when to call them.
import { GRADE_1, type GradePack } from '@tutor/shared';
import type { ToolSpec } from '../seeduplex/events';
import { GET_METHOD_TALK } from './get-method';

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });
const makePracticeSpec = (pack: GradePack): ToolSpec => ({
  name: 'make_practice',
  description: '出一组练习题（6 道，从易到难），题目会显示在屏幕上。她想练习、或者讲完错题后调用。返回题目和提示，不含答案：她答题后用 record_attempt 判断对错。',
  parameters: obj({
    skill: { type: 'string', description: `知识点，例如${pack.practiceSkillExamples.map((s) => `“${s}”`).join('')}` },
    subject: { type: 'string', enum: ['math', 'english', 'chinese'], description: '数学 math，英语 english，语文 chinese' },
    from_mistake: { type: 'boolean', description: 'true = 照着最近做错的题出类似的题' },
  }, ['skill']),
});

const CHECK_HOMEWORK: ToolSpec = {
  name: 'check_homework',
  description: '孩子明确说想让你看作业、检查作业、批改作业时调用。她说的话是正在做的题的一个选项（比如 “Take a photo.”）时不要调用：那是她的答案，用 record_attempt。屏幕会请她拍一张作业照片，批改后返回每道题：读到的答案、要不要先确认、计算器核对过的对错和讲解。',
  parameters: obj({}),
};

const OTHER_SPECS: readonly ToolSpec[] = [
  {
    name: 'get_learner_summary',
    description: '查她的学习情况：哪些知识点比较弱、最近做错的题、应该先复习什么。她问“我哪里不会”或者你想决定练什么时调用。',
    parameters: obj({}),
  },
  {
    name: 'record_attempt',
    description: '记录并判断一个答案，对错以返回的计算器结果为准，不要自己判断。作业：她确认或更正了你读到的答案后调用；练习：她说出某道练习题的答案后调用。她问“什么意思”“怎么读”“怎么写”这类问题时不要调用：那是提问，不是答案。',
    parameters: obj({
      source: { type: 'string', enum: ['homework', 'practice'], description: 'homework = 作业题，practice = 练习题' },
      id: { type: 'integer', description: '题目编号：check_homework 或 make_practice 结果里的 id' },
      answer: { type: 'string', description: '她的答案（作业是确认后的读数）' },
    }, ['source', 'id', 'answer']),
  },
  {
    name: 'show_writing',
    description: '她问一个汉字怎么写、或者一个英语单词怎么读、怎么拼时调用：把字或单词大大地显示在屏幕上，汉字会播放笔顺动画。不判断对错，不记录。',
    parameters: obj({
      text: { type: 'string', description: '要显示的汉字（1 到 4 个，例如“树”），或者一个英语单词（例如 apple）' },
      kind: { type: 'string', enum: ['hanzi', 'word'], description: 'hanzi = 汉字，word = 英语单词' },
    }, ['text', 'kind']),
  },
  {
    name: 'read_sheet_text',
    description: '取回当前作业照片上的原文：题目、每题的选项、说明、知识点总结和方法提示、连线题右栏，按纸上的顺序。她问“这题有哪些选项”“再读一遍”“知识点是什么”时调用，不用重拍。',
    parameters: obj({ n: { type: 'integer', description: '只要某一题时填题号；不填就返回整页' } }),
  },
  GET_METHOD_TALK,
];

const specsForPack = (pack: GradePack): readonly ToolSpec[] => [CHECK_HOMEWORK, makePracticeSpec(pack), ...OTHER_SPECS];

export const TOOL_SPECS: readonly ToolSpec[] = specsForPack(GRADE_1);

export const MAKE_VIDEO: ToolSpec = {
  name: 'make_video',
  description: '她或家长说想看一个小视频、小动画演示时调用（每个约 ¥1.50，5 秒）。只在被要求时调用，不要主动做。视频要等几分钟，会出现在屏幕上。',
  parameters: obj({ topic: { type: 'string', description: '要演示的内容，一两句话，例如“用积木把 8 和 5 凑成 10 再加 3”。不要写答案。' } }, ['topic']),
};

// make_video exists only while the parent's 视频小演示 toggle is on (B2).
export const toolSpecsFor = (o: { video: boolean; gradePack?: GradePack }): readonly ToolSpec[] => {
  const base = o.gradePack ? specsForPack(o.gradePack) : TOOL_SPECS;
  return o.video ? [...base, MAKE_VIDEO] : base;
};
