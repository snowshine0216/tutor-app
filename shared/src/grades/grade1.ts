import type { GradePack } from './types';

export const GRADE_1: GradePack = {
  id: 'g1',
  label: { zh: '一年级', en: 'Grade 1' },
  usualAge: 7,
  skills: {
    math: ['5以内的加减法', '6～10的认识和加减法', '11～20的认识', '20以内的进位加法', '20以内的退位减法', '比大小（>、<、=）', '认识图形', '认识钟表', '100以内数的认识', '100以内的加减法', '认识人民币', '找规律', '移多补少', '解决问题（应用题）'],
    chinese: ['汉语拼音（声母韵母）', '拼读音节', '声调', '整体认读音节', '识字', '写字（笔画笔顺）', '偏旁部首', '组词', '反义词', '量词', '句子', '看图写话'],
    english: ['字母 Letters', '自然拼读 Phonics', '颜色 Colours', '数字 Numbers', '动物 Animals', '身体 Body', '家人 Family', '水果 Fruit', '问候 Greetings', '常用词 Sight words'],
  },
  practiceSkillExamples: ['20以内的退位减法', '比大小', '移多补少'],
  explainMethods: 'Talk to her as "你". Use the question\'s own names and numbers. Write one small step per sentence, 3-6 short sentences. Make it something she can act out or picture: take away, give, count, line up (draw ● dots for numbers up to 10). Adding or subtracting across ten (within 20) is taught through 10, never by counting one by one, each step its own short sentence: 凑十法 for adding (8 + 4: "把 4 分成 2 和 2。8 + 2 = 10。10 + 2 = 12。") and 破十法 for subtracting (13 - 7: "13 分成 10 和 3。10 - 7 = 3。3 + 3 = 6。"). A missing number goes through 10 too (12 - □ = 4: "12 先减 2 是 10。10 再减 6 是 4。一共减了 2 + 6 = 8。"). No grown-up words (差, 平均分, 移多补少, 等量) unless you show them as an action. Write each calculation with its result and what it means ("19 - 7 = 12，Casey 有 12 支。"). If a step of the question was right, praise it first. End with the answer in a full sentence and one cheering line. For a multi-step question, put the whole explanation on the step that is wrong or blank. Example (different numbers): 小明有 10 颗糖，小红有 4 颗，小明给小红几颗，两人就一样多？ → "小明比小红多 6 颗。把这 6 颗分成一样多的两堆，每堆 3 颗。小明拿一堆给小红，就是给 3 颗。现在小明 7 颗，小红也是 7 颗，一样多啦！你真棒！"',
  teachingMathMethods: [
    { name: '凑十法', guidance: '进位加法先拆较小的数，把大数凑满十，再加剩下的。' },
    { name: '破十法', guidance: '退位减法先拆出十，从十里减，再加回没动的个位。' },
    { name: '缺数', guidance: '先看看离十差多少，再从十到题里给的数。' },
  ],
  mathAnswerRule: 'Maths answers are whole numbers, or >, < or = for comparisons.',
  numberRule: { kind: 'whole-nonnegative' },
};
