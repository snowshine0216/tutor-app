export type Tab = { path: string; zh: string; en: string };

export const CHILD_TABS: readonly Tab[] = [
  { path: '/today', zh: '今天', en: 'Today' },
  { path: '/check', zh: '检查作业', en: 'Check homework' },
  { path: '/read', zh: '拍照读题', en: 'Read a question' },
  { path: '/practice', zh: '练一练', en: 'Practice' },
  { path: '/talk', zh: '聊一聊', en: 'Talk' },
];

export const childTabs = (followup: boolean | undefined) => CHILD_TABS.filter(({ path }) => path !== '/talk' || followup);

export const PARENT_TABS: readonly Tab[] = [
  { path: '/parent/dashboard', zh: '学习情况', en: 'Progress' },
  { path: '/parent/knowledge', zh: '知识库', en: 'Learning notebook' },
  { path: '/parent/settings', zh: '设置', en: 'Settings' },
  { path: '/parent/lab', zh: '识别测试', en: 'Handwriting lab' },
  { path: '/parent/costs', zh: '费用', en: 'Costs' },
  { path: '/parent/trace', zh: '调用记录', en: 'Model calls' },
];

export const HTML_TAB_PAGE = { path: '/html' } as const;
