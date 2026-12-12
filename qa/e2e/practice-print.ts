// J3 reads the rendered PDF with Poppler. DOM checks alone cannot detect an answer key on the child's page.
export const ANSWERS = ['10', '10', '13', '13', '16', '14'];
const QUESTIONS = ['19+1=', '2+2=12', '37+6=', '47+=20', '5从9开始向前走7步', '6小猫钓了'];
const KEY = '答案（给爸爸妈妈）';

export const printProblems = (info: string, text: string): string[] => {
  const sizes = info.split('\n').filter((line) => /^Page\s+\d+ size:/.test(line));
  const pages = text.trim().split('\f').map((s) => s.replace(/\s/g, ''));
  const [questions = '', key = ''] = pages;
  const entries = ANSWERS.map((a, i) => `${i + 1}.${a}`);
  return [
    ...(pages.length === 2 && sizes.length === 2 && sizes.every((s) => s.includes('(A4)')) ? [] : ['page size']),
    ...(QUESTIONS.every((q) => questions.includes(q) && !key.includes(q)) ? [] : ['questions']),
    ...([KEY, ...entries].every((k) => key.includes(k) && !questions.includes(k)) ? [] : ['answer key']),
  ];
};
