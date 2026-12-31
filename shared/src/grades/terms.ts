export const KNOWLEDGE_GRADES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'] as const;
export const KNOWLEDGE_SEMESTERS = ['上半学期', '下半学期'] as const;
export const KNOWLEDGE_SEMESTER_VALUES = ['', '上半学期', '下半学期'] as const;
export type KnowledgeGrade = typeof KNOWLEDGE_GRADES[number];
export type KnowledgeSemester = typeof KNOWLEDGE_SEMESTER_VALUES[number];
export type KnowledgeSemesterFilter = typeof KNOWLEDGE_SEMESTERS[number];
export type KnowledgeTerm = KnowledgeGrade | `${KnowledgeGrade} 上半学期` | `${KnowledgeGrade} 下半学期`;

export const KNOWLEDGE_TERMS = [
  '一年级', '一年级 上半学期', '一年级 下半学期',
  '二年级', '二年级 上半学期', '二年级 下半学期',
  '三年级', '三年级 上半学期', '三年级 下半学期',
  '四年级', '四年级 上半学期', '四年级 下半学期',
  '五年级', '五年级 上半学期', '五年级 下半学期',
  '六年级', '六年级 上半学期', '六年级 下半学期',
] as const satisfies readonly KnowledgeTerm[];

export const DEFAULT_KNOWLEDGE_GRADE: KnowledgeGrade = '一年级';
export const DEFAULT_KNOWLEDGE_SEMESTER: KnowledgeSemester = '上半学期';
export const DEFAULT_KNOWLEDGE_TERM: KnowledgeTerm = '一年级 上半学期';

export const formatKnowledgeTerm = (grade: KnowledgeGrade, semester: KnowledgeSemester): KnowledgeTerm =>
  (semester ? `${grade} ${semester}` : grade) as KnowledgeTerm;

export const splitKnowledgeTerm = (term: KnowledgeTerm): { grade: KnowledgeGrade; semester: KnowledgeSemester } => {
  const space = term.indexOf(' ');
  if (space === -1) return { grade: term as KnowledgeGrade, semester: '' };
  return { grade: term.slice(0, space) as KnowledgeGrade, semester: term.slice(space + 1) as KnowledgeSemester };
};

const gradeSet: ReadonlySet<string> = new Set(KNOWLEDGE_GRADES);
const isGrade = (value: KnowledgeTerm): value is KnowledgeGrade => gradeSet.has(value);
export const matchingKnowledgeTerms = (filter: KnowledgeTerm): readonly KnowledgeTerm[] =>
  isGrade(filter) ? [filter, `${filter} 上半学期`, `${filter} 下半学期`] : [filter];
