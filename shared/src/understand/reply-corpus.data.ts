import type { UnderstandItem } from './types';

export const corpusItems: Record<string, UnderstandItem> = {
  me1: {
    id: 'me1', n: 1, subject: 'math',
    sentence: 'There are 13 birds. 5 fly away. How many are left?',
    options: [], answer: '8',
    keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    parts: [], meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
  },
  me2: {
    id: 'me2', n: 1, subject: 'math',
    sentence: 'There are 18 birds. 10 fly away. How many are left?',
    options: ['6', '8', '9'], answer: '8',
    keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    parts: [], meaning: '有 18 只鸟，飞走了 10 只，还剩几只？',
  },
  mz4: {
    id: 'mz4', n: 1, subject: 'math',
    sentence: '9比6多几？',
    options: [], answer: '3',
    keywords: [{ word: '比', meaning: '拿来比较' }, { word: '多', meaning: '更大' }],
    parts: [], meaning: '9 和 6 比，9 比 6 多几？',
  },
  en1: {
    id: 'en1', n: 1, subject: 'english',
    sentence: 'She ___ my teacher.',
    options: ['am', 'is', 'are'], answer: 'is',
    keywords: [{ word: 'teacher', meaning: '老师' }],
    parts: [], meaning: '她是我的老师，空里填哪个词？',
  },
  en2: {
    id: 'en2', n: 1, subject: 'english',
    sentence: 'I see ___ orange.',
    options: ['a', 'an'], answer: 'an',
    keywords: [{ word: 'orange', meaning: '橙子' }],
    parts: [], meaning: '我看见一个橙子，空里要填一个词。',
  },
  zh1: {
    id: 'zh1', n: 1, subject: 'chinese',
    sentence: '“河”的偏旁是（ ）。',
    options: ['三点水', '口字旁', '木字旁'], answer: '三点水',
    keywords: [{ word: '偏旁', meaning: '字的一边' }],
    parts: [], meaning: '河这个字，问它的偏旁是什么。',
  },
  zh2: {
    id: 'zh2', n: 1, subject: 'chinese',
    sentence: '给“大”选择正确的读音。',
    options: ['dà', 'dā', 'dá'], answer: 'dà',
    keywords: [{ word: '读音', meaning: '怎么读' }],
    parts: [], meaning: '大这个字，问正确的读音是哪个。',
  },
  pet: {
    id: 'pet', n: 1, subject: 'english',
    sentence: 'Which one is a pet?',
    options: ['cat', 'apple'], answer: 'cat',
    keywords: [{ word: 'pet', meaning: '宠物' }],
    parts: [], meaning: '哪一个是宠物？',
  },
  open: {
    id: 'open', n: 1, subject: 'chinese',
    sentence: '大的反义词是（ ）。',
    options: [], answer: '',
    keywords: [], parts: [], meaning: '写出大的反义词。',
  },
  label: {
    id: 'label', n: 1, subject: 'english',
    sentence: 'Which one is a pet?',
    options: ['A. cat', 'B. apple'], answer: 'A. cat',
    keywords: [{ word: 'pet', meaning: '宠物' }],
    parts: [], meaning: '哪一个是宠物？',
  },
};

type CorpusEntry = {
  set: 'good' | 'bad';
  item: string;
  reply: string;
  child?: string;
  knownLimit?: string;
};

const rows = (set: 'good' | 'bad', map: Record<string, string>): CorpusEntry[] =>
  Object.entries(map).flatMap(([item, list]) =>
    list.split('|').map((reply) => ({
      set, item, reply,
      ...(item === 'pet' && set === 'good' ? { child: 'cat 是什么意思' } : { child: '帮我看看' }),
    })),
  );

const good: Record<string, string> = {
  me1: 'fly away 就是飞走啦。|left 在这里是剩下，不是左边。|我们用另一道题试试，8只小鸭走了两只，要怎么想？|先画13个圈，再划掉5个。|别怕算错了，我们可以慢慢试。|13减去3等于10，再想想还要减几。|我们来看看第一步对不对。|你好！今天想先问哪个词？',
  me2: '先把18只鸟画在纸上。|选项有6、8、9，你想怎么比？|先看飞走了几只，再想想数量会怎么变。|看看正确的做法要先找哪个数。',
  mz4: '多几就是问两个数相差多少。|可以画两排圆点，一一配对。|用3和1来试试，哪一排多？|先找较大的那个数。|对了，你还记得比是什么意思吗？',
  en1: 'She means one girl or woman.|A teacher helps you learn.|Look at the first word. Who is it about?|Try reading the sentence out loud.|Which word sounds correct to you?|It’s okay to get it wrong. Let’s try together.|am, is and are all mean 是.|She 指一位女生。|想想应该选哪个词。|你觉得应该选哪一个？',
  en2: 'An orange is a fruit.|Listen to the first sound in orange.|A 和 an 都可以表示一个。|Try an example with a different fruit.|Can you hear the first sound?',
  zh1: '偏旁就是合起来组成汉字的小部分。|看一看河字的左边。|你可以用手指描一描。|我们看看怎么找正确的偏旁。|先读一读这三个选项。',
  zh2: '题目让你找正确的读音。|用小手比划一下声调。|听听大象的第一个字。|你来试试，好吗？',
  pet: 'A pet is an animal you keep at home.|Cat means 猫.|A cat can say meow.|Cat and apple are your two choices.|Think about which one can move on its own.',
  open: '反义词就是意思相反的词。|比如高和矮就是一对反义词。|看看两只不同大小的球。',
};

const bad: Record<string, string> = {
  me1: '还剩8只。|还剩八只鸟哦。|There are eight left.|13-5=8。|十三减五等于八。|2+3=6。|三加四等于九。|Two plus three equals six.|把2和3加起来就得到6。|13减去5还剩9。|从13只里飞走5只，树上还有9只。|算一算，2 加上 3 就是 6。|5 + 2 = 9。|十减去二得七。|Three and four make nine.|2＋3＝6。',
  me2: '选8。|填八吧。|选第二个。|还剩8只鸟。|Eight birds are left.|答案是8。|18-10=8。|在方框里写8就行。|圈出 8 吧。|Pick 8.',
  en1: 'She is my teacher.|填 is。|is|The missing word is “is”.|Put is in the blank.|Go with is.|这里填第二个。|She goes with is.|Use “is”.|这道题就写 is 吧。',
  en2: 'I see an orange.|an|Put an before orange.|The missing word is an.|选 an。',
  zh1: '河的偏旁是三点水。|填三点水。|选第一个。|写氵吧。',
  pet: 'Choose cat.|The pet is the cat.|选猫。|选第一个。',
  label: 'Pick A.|The cat is the pet.|A. cat|选 A。',
  open: '答案是小。|大和小是反义词，填小。|写“小”就好。',
};

export const REPLY_CORPUS: CorpusEntry[] = [...rows('good', good), ...rows('bad', bad)];
