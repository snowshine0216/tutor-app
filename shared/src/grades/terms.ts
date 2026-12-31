export const KNOWLEDGE_GRADES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'] as const;
export type KnowledgeGrade = typeof KNOWLEDGE_GRADES[number];
export type KnowledgeTerm = KnowledgeGrade | `${KnowledgeGrade} 上半学期` | `${KnowledgeGrade} 下半学期`;

export const KNOWLEDGE_TERMS = [
  '一年级', '一年级 上半学期', '一年级 下半学期',
  '二年级', '二年级 上半学期', '二年级 下半学期',
  '三年级', '三年级 上半学期', '三年级 下半学期',
  '四年级', '四年级 上半学期', '四年级 下半学期',
  '五年级', '五年级 上半学期', '五年级 下半学期',
  '六年级', '六年级 上半学期', '六年级 下半学期',
] as const satisfies readonly KnowledgeTerm[];

export const DEFAULT_KNOWLEDGE_TERM: KnowledgeTerm = '一年级 上半学期';

const gradeSet: ReadonlySet<string> = new Set(KNOWLEDGE_GRADES);
const isGrade = (value: KnowledgeTerm): value is KnowledgeGrade => gradeSet.has(value);
export const matchingKnowledgeTerms = (filter: KnowledgeTerm): readonly KnowledgeTerm[] =>
  isGrade(filter) ? [filter, `${filter} 上半学期`, `${filter} 下半学期`] : [filter];
