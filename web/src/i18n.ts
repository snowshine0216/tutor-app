// UI strings ported from reference/prototype.html.
export type Lang = 'zh' | 'en';

const zh = {
  hello: '你好！我是{t}。把作业拍下来给我看看吧～', looking: '让我仔细看看…', reading: '喵老师正在看作业…',
  confirmSay: '我先读一遍，你看看我有没有看错。', confirmTitle: '先确认我看得对不对', confirmHint: '黄色的是我不太确定的，看错了可以直接改。',
  iSaw: '我看到你写的是', confirmGo: '都对，开始批改', resultTitle: '批改结果', score: '答对 {a} / {b} 题', stamp: '棒',
  wrote: '写了', should: '应该是', listen: '听讲解', listenZh: '听中文', preparing: '准备中…', speaking: '正在讲…', explainFailed: '讲解没拿到，再点一次试试', practiceThis: '练一练', calc: '已用计算器复核',
  allRight: '全对！太厉害了！', someWrong: '做得不错！我们一起看看红色的题。', noItems: '没在照片里找到题目，换一张清楚点的照片吧。',
  errGen: '出了点问题，再试一次吧。', errBusy: '老师有点忙，过一会儿再试试。', upTitle: '拍下作业', upHint: '拍一张，或从相册选一张（纸要平，光线亮一点）', camera: '拍照', library: '从相册选',
  go: '开始检查', subjAuto: '自动', subjMath: '数学', subjEng: '英语', subjChi: '语文', hint: '提示', again: '再检查一张',
  making: '正在出题…', newSet: '新的一组题来啦，从简单的开始！', check: '检查', next: '下一题', level: '难度',
  wrong1: '差一点点！提示：', wrong2: '没关系，正确答案是 ', done: '这一组做完啦！', newSetBtn: '再来一组', print: '打印练习卷',
  typeAns: '在这里写答案', practiceSkill: '选一个知识点练习', practiceEmpty: '选一个知识点，喵老师给你出 6 道题。', fromMistake: '根据错题：', fromSheet: '根据刚才作业里的 {n} 道错题', fromSaved: '根据选中的 {n} 道收藏的题', fromMixed: '根据选中的 {w} 道错题和 {s} 道收藏的题', sheetBtn: '按刚才的错题出题',
  suspect: '这道题喵老师算不准，请爸爸妈妈帮忙看一下。',
  blank: '还没写',
  noSound: '没有声音，请再点一次。',
};
const en: typeof zh = {
  hello: "Hi! I'm {t}. Show me your homework!", looking: 'Let me take a good look…', reading: 'Reading the homework…',
  confirmSay: "I'll read it first. Tell me if I misread anything.", confirmTitle: 'First, did I read it right?',
  confirmHint: "Yellow ones I'm not sure about. Fix anything I misread.", iSaw: 'I read your answer as', confirmGo: 'Looks right, mark it',
  resultTitle: 'Results', score: '{a} of {b} right', stamp: 'Great', wrote: 'wrote', should: 'should be', listen: 'Explain',
  listenZh: 'In Chinese', preparing: 'Getting ready…', speaking: 'Speaking…', explainFailed: 'No explanation yet, tap again', practiceThis: 'Practise this', calc: 'Checked by calculator', allRight: 'All right! Amazing!',
  someWrong: "Nice work! Let's look at the red ones together.", noItems: 'No questions found. Try a clearer photo.',
  errGen: 'Something went wrong, please try again.', errBusy: 'The tutor is busy, try again in a moment.',
  upTitle: 'Snap the homework', upHint: 'Take a photo or pick one from your album (flat paper, good light)', camera: 'Take photo', library: 'From album', go: 'Check it',
  subjAuto: 'Auto', subjMath: 'Math', subjEng: 'English', subjChi: 'Chinese', hint: 'Hint', again: 'Check another page',
  making: 'Making questions…', newSet: 'Here is a new set, starting easy!', check: 'Check', next: 'Next', level: 'Level',
  wrong1: 'Almost! Hint: ', wrong2: "That's OK, the answer is ", done: 'Set finished!', newSetBtn: 'New set', print: 'Print sheet',
  typeAns: 'Type the answer', practiceSkill: 'Pick a skill to practise', practiceEmpty: 'Pick a skill and I will make 6 questions.', fromMistake: 'From a mistake: ', fromSheet: 'From {n} mistakes on the last sheet', fromSaved: 'From {n} saved questions', fromMixed: 'From {w} mistakes and {s} saved questions', sheetBtn: 'Practise the last mistakes',
  suspect: "I'm not sure about this one. Please ask a grown-up to check.",
  blank: 'not written yet',
  noSound: 'No sound. Please tap again.',
};

export const STRINGS = { zh, en } as const;
export type Key = keyof typeof zh;

export const t = (lang: Lang, key: Key, vars: Record<string, string | number> = {}): string =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), STRINGS[lang][key]);
