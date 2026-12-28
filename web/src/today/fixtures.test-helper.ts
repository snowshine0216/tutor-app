import type { Task } from './api';

export const day = '2026-12-28';
export const task: Task = {
  id: 'one', title: '口算练习', subject: 'math', detail: '练习册第 42 页',
  repeat: 'weekly', weekdays: [1, 3], startDay: day, endDay: null,
  done: false, minutes: null, difficulty: null, note: '',
};
