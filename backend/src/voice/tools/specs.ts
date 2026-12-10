// The four voice tools (SPEC §4.6), declared in session.tools. Descriptions tell the voice model when to call them.
import type { ToolSpec } from '../seeduplex/events';

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });

export const TOOL_SPECS: readonly ToolSpec[] = [
  {
    name: 'check_homework',
    description: '孩子想让你看作业、检查作业、批改作业时调用。屏幕会请她拍一张作业照片，批改后返回每道题：读到的答案、要不要先确认、计算器核对过的对错和讲解。',
    parameters: obj({}),
  },
  {
    name: 'make_practice',
    description: '出一组练习题（6 道，从易到难），题目会显示在屏幕上。她想练习、或者讲完错题后调用。返回题目和提示，不含答案：她答题后用 record_attempt 判断对错。',
    parameters: obj({
      skill: { type: 'string', description: '知识点，例如“20以内的退位减法”“比大小”“移多补少”' },
      subject: { type: 'string', enum: ['math', 'english'], description: '数学 math，英语 english' },
      from_mistake: { type: 'boolean', description: 'true = 照着最近做错的题出类似的题' },
    }, ['skill']),
  },
  {
    name: 'get_learner_summary',
    description: '查她的学习情况：哪些知识点比较弱、最近做错的题、应该先复习什么。她问“我哪里不会”或者你想决定练什么时调用。',
    parameters: obj({}),
  },
  {
    name: 'record_attempt',
    description: '记录并判断一个答案，对错以返回的计算器结果为准，不要自己判断。作业：她确认或更正了你读到的答案后调用；练习：她说出某道练习题的答案后调用。',
    parameters: obj({
      source: { type: 'string', enum: ['homework', 'practice'], description: 'homework = 作业题，practice = 练习题' },
      id: { type: 'integer', description: '题目编号：check_homework 或 make_practice 结果里的 id' },
      answer: { type: 'string', description: '她的答案（作业是确认后的读数）' },
    }, ['source', 'id', 'answer']),
  },
];
