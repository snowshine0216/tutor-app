// Grade 1 skills (人教版), from reference/prototype.html.
export const SKILLS = {
  math: ['5以内的加减法', '6～10的认识和加减法', '11～20的认识', '20以内的进位加法', '20以内的退位减法', '比大小（>、<、=）', '认识图形', '认识钟表', '100以内数的认识', '100以内的加减法', '认识人民币', '找规律', '移多补少', '解决问题（应用题）'],
  english: ['字母 Letters', '自然拼读 Phonics', '颜色 Colours', '数字 Numbers', '动物 Animals', '身体 Body', '家人 Family', '水果 Fruit', '问候 Greetings', '常用词 Sight words'],
} as const;

export const ERROR_LABELS: Record<string, readonly [zh: string, en: string]> = {
  careless: ['粗心', 'Careless'], concept: ['没弄懂', 'Concept'], reading: ['读题', 'Reading'],
  spelling: ['拼写', 'Spelling'], blank: ['没写', 'Blank'],
};
