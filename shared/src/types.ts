export type Check =
  | { kind: 'arith'; expr: string }
  | { kind: 'compare'; left: string; right: string }
  | { kind: 'representation'; target: string; form: 'addition' | 'subtraction' | 'predecessor' | 'tens_ones' }
  | { kind: 'match'; expected: string }
  | { kind: 'equation' } // the child's own formula, e.g. 19-7=12, checked for arithmetic truth
  | { kind: 'none' };

export type Cmp = '>' | '<' | '=';
export const SUBJECTS = ['math', 'english', 'chinese'] as const; // chinese = 语文 (D31)
export type Subject = (typeof SUBJECTS)[number];
export const READ_PAGE_LIMIT = 30;
export type ErrorType = 'careless' | 'concept' | 'reading' | 'spelling' | 'blank' | '';

export type GradedItem = {
  n?: number; // the printed question number: display only, never an identity (two sections may both print "1.")
  occ?: number; // the occurrence id the server stamped when it read the photo; every step of one printed question shares it
  part?: string; // one blank of a multi-step question, e.g. 算式 / 答
  question: string;
  translation?: string; // Chinese translation of an English math problem
  options?: string[]; // the question's printed choices, verbatim (B3)
  student_answer: string;
  read_confidence?: number;
  correct_answer: string;
  accepted_answers?: string[]; // the same answer in the instruction's other language or spelling (大小 for size, B1)
  is_correct: boolean;
  check?: Check;
  skill?: string;
  error_type?: string;
  explain_zh?: string;
  explain_en?: string;
  hint_zh?: string;
  hint_en?: string;
  verified?: boolean;
  calcFixed?: boolean;
  suspect?: boolean; // the calculator rejected the model's formula; a grown-up should look
  figure?: import('./figure').FigureInfo; // figure.extract: absent on old recordings
};

export type PracticeItem = {
  knowledgeId?: number; topic?: string;
  level: number;
  q_zh: string;
  q_en: string;
  answer: string;
  check?: Check;
  choices: string[];
  hint_zh?: string;
  hint_en?: string;
};
