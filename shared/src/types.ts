export type Check =
  | { kind: 'arith'; expr: string }
  | { kind: 'compare'; left: string; right: string }
  | { kind: 'none' };

export type Cmp = '>' | '<' | '=';
export type Subject = 'math' | 'english';
export type ErrorType = 'careless' | 'concept' | 'reading' | 'spelling' | 'blank' | '';

export type GradedItem = {
  n?: number;
  question: string;
  student_answer: string;
  read_confidence?: number;
  correct_answer: string;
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
};

export type PracticeItem = {
  level: number;
  q_zh: string;
  q_en: string;
  answer: string;
  check?: Check;
  choices: string[];
  hint_zh?: string;
  hint_en?: string;
};
