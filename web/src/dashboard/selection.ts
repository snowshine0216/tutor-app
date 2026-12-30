import type { AttemptRow } from '../api';

export const canPickForPractice = (row: AttemptRow): boolean => !row.right || row.added === 'saved';

export const toggleMistake = (selected: readonly AttemptRow[], row: AttemptRow): AttemptRow[] => {
  if (selected.some((x) => x.id === row.id)) return selected.filter((x) => x.id !== row.id);
  if (!canPickForPractice(row) || selected.length >= 50 || selected.some((x) => x.subject !== row.subject)) return [...selected];
  return [...selected, row];
};

const selectionCounts = (selected: readonly AttemptRow[]) => {
  const saved = selected.filter((x) => x.added === 'saved').length;
  return { saved, wrong: selected.length - saved };
};

export const selectionCountText = (selected: readonly AttemptRow[]): string => {
  const { saved, wrong } = selectionCounts(selected);
  if (!saved) return `${selected.length} 道错题`;
  if (!wrong) return `${saved} 道收藏的题`;
  return `${wrong} 道错题和 ${saved} 道收藏的题`;
};

const selectionSkill = (selected: readonly AttemptRow[]): string => {
  const skills = [...new Set(selected.map((x) => x.skill))];
  if (skills.length === 1 && skills[0].trim()) return skills[0];
  const { saved, wrong } = selectionCounts(selected);
  if (!saved) return '选中错题综合练习';
  if (!wrong) return '选中收藏的题综合练习';
  return '选中错题和收藏的题综合练习';
};

export const practiceForSelection = (selected: readonly AttemptRow[]) => {
  if (!selected.length || selected.length > 50 || selected.some(x => !canPickForPractice(x) || x.subject !== selected[0].subject)) return null;
  return {
    attemptIds: selected.map(x => x.id),
    subject: selected[0].subject, skill: selectionSkill(selected),
    mistakes: selected.map(({ id, question, student, correct, added }) =>
      added === 'saved' ? { id, question, student: '', correct, saved: true } : { id, question, student, correct }),
  };
};
