// Pure helpers for the Costs page.
export type DaySum = { key: string; calls: number; usd: number; cny: number };

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fillDays = (since: number, now: Date, days: readonly DaySum[]): DaySum[] => {
  const start = new Date(since);
  const count = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - start.getTime()) / 86_400_000) + 1;
  const have = new Map(days.map((d) => [d.key, d]));
  return Array.from({ length: Math.max(count, 1) }, (_, i) => {
    const key = dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    return have.get(key) ?? { key, calls: 0, usd: 0, cny: 0 };
  });
};

export const barPct = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0);

export const PURPOSE_ZH: Record<string, string> = {
  read: '拍照读题', 'read-followup': '读题追问', 'read-understand': '读懂题目', video: '视频演示（预估）',
  'teach-plan': '讲题备课', 'teach-speak': '讲题答疑', 'teach-read': '辨认讲题回答', 'teach-asr': '讲题语音识别',
  grade: '批改作业', regrade: '确认后重判', practice: '出练习题', explain: '讲解错题', 'note-pick': '挑选知识点', voice: '语音聊天', lab: '识别测试', ping: '模型测试', speak: '朗读',
  dictation: '语音转文字', 'dictation-fix': '语音纠错',
};
