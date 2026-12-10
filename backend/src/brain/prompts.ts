// Ported from reference/prototype.html (gradePrompt, pracPrompt, regrade prompt). Keep wording in sync with it.
import { SKILLS } from '@tutor/shared';

export const CHECK_SPEC = '"check" lets code verify maths: {"kind":"arith","expr":"8+5"} where expr uses only digits + - × ÷ ( ) and evaluates to the correct answer of the blank (for "8+□=13" write "13-8"); {"kind":"compare","left":"9","right":"6+4"} for filling >, < or =; {"kind":"none"} for anything else.';

export type GradeSubject = 'auto' | 'math' | 'english';

export const gradePrompt = (subj: GradeSubject) => `You are a warm, patient tutor checking a Grade 1 worksheet (Chinese 人教版 curriculum) that a parent photographed. Subject: ${subj === 'auto' ? 'decide from the photo (math or english)' : subj}.
Read every question and the child's handwritten answer. A 7-year-old's handwriting is messy: never guess silently, give read_confidence from 0 to 1.
Return ONLY JSON: {"subject":"math"|"english","title":"short topic in Chinese","items":[{"n":1,"question":"as printed, plain text","student_answer":"exactly what the child wrote, empty if blank","read_confidence":0.9,"correct_answer":"...","is_correct":true,"check":{...},"skill":"one of the skills below","error_type":"careless|concept|reading|spelling|blank|none","explain_zh":"2-4 short warm sentences in Simplified Chinese a 7-year-old understands, step by step with objects like fingers or apples","explain_en":"the same explanation in very simple English","hint_zh":"one short hint in Chinese","hint_en":"one short hint in English"}]}
${CHECK_SPEC}
Math skills: ${SKILLS.math.join('; ')}. English skills: ${SKILLS.english.join('; ')}. At most 30 items. Write explanations as a kind teacher, never scold.`;

export type Mistake = { question: string; student?: string; correct?: string };
export type PracticeSource = {
  subject: 'math' | 'english'; skill: string; question?: string; student?: string; correct?: string; mistakes?: Mistake[];
};

const mistakesOf = (src: PracticeSource): Mistake[] =>
  src.mistakes?.length ? src.mistakes : src.question ? [{ question: src.question, student: src.student, correct: src.correct }] : [];

const mistakeLine = (ms: Mistake[]) => {
  if (!ms.length) return '';
  const list = ms.map((m) => `"${m.question}" (child wrote "${m.student ?? ''}", correct "${m.correct ?? ''}")`).join('; ');
  return ms.length === 1 ? `They just got this wrong: ${list}. Target the same idea.`
    : `They just got these wrong on their homework: ${list}. Target the same ideas, mixing them across the levels.`;
};

export const practicePrompt = (src: PracticeSource) => `Make 6 practice questions for a Grade 1 child (Chinese 人教版 curriculum). Subject: ${src.subject}. Skill: ${src.skill}.
${mistakeLine(mistakesOf(src))}
Levels 1-2 easier (smaller numbers, or dots like ●●● as picture help), levels 3-4 the same difficulty, levels 5-6 a bit harder or a very short word problem with animals.
Return ONLY JSON: {"items":[{"level":1,"q_zh":"question in Simplified Chinese","q_en":"question in simple English","answer":"...","check":{...},"choices":[],"hint_zh":"...","hint_en":"..."}]}
${CHECK_SPEC}
Maths answers are whole numbers, or >, < or = for comparisons. For English questions give 3 short choices and the answer must be exactly one of them; q_en is the main question and q_zh a Chinese helper line. Keep every question short.`;

export type RegradeInput = { n: number; question: string; answer: string };

export const regradePrompt = (items: readonly RegradeInput[]) => `A Grade 1 child's answers were re-read by a parent. Re-mark each one. Return ONLY JSON {"items":[{"n":1,"is_correct":true,"correct_answer":"...","error_type":"careless|concept|reading|spelling|blank|none"}]}
${JSON.stringify(items)}`;
