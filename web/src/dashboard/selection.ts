import type { AttemptRow } from '../api';

export const toggleMistake = (selected: readonly AttemptRow[], row: AttemptRow): AttemptRow[] => {
  if (selected.some((x) => x.id === row.id)) return selected.filter((x) => x.id !== row.id);
  if (row.right || selected.length >= 50 || selected.some((x) => x.subject !== row.subject)) return [...selected];
  return [...selected, row];
};

export const practiceForSelection = (selected: readonly AttemptRow[]) => {
  if (!selected.length || selected.length > 50 || selected.some(x => x.right || x.subject !== selected[0].subject)) return null;
  const skills = [...new Set(selected.map((x) => x.skill))];
  return {
    attemptIds: selected.map(x => x.id),
    subject: selected[0].subject, skill: skills.length === 1 && skills[0].trim() ? skills[0] : '选中错题综合练习',
    mistakes: selected.map(({ question, student, correct }) => ({ question, student, correct })),
  };
};
