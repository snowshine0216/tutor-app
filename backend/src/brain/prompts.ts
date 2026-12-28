// Ported from reference/prototype.html (gradePrompt, pracPrompt, regrade prompt). Keep wording in sync with it.
import { parseRequirementSpec, SKILLS, type Subject } from '@tutor/shared';

export const CHECK_SPEC = '"check" lets code verify maths: {"kind":"arith","expr":"8+5"} where expr uses only digits + - × ÷ ( ) and evaluates to the correct answer of the blank (for "8+□=13" write "13-8"); {"kind":"compare","left":"9","right":"6+4"} for filling >, < or =; {"kind":"none"} for anything else.';

// figure.extract: asked inside the existing photo call (no extra call). Regions are fractions of the uploaded image.
export const FIGURE_SPEC = '"figure" (optional, per item or question) says whether answering needs a picture printed on the paper (a diagram, solids to count, a clock, a pictured choice): {"kind":"text-only"} when the item is words only; {"kind":"diagram","regions":[{"x":0.1,"y":0.2,"w":0.5,"h":0.3}]} with one region per picture, each normalized 0 to 1 of the uploaded photo (x,y = top-left corner, w,h = size, left to right and top to bottom, x+w and y+h at most 1) and covering the whole picture with its labels and any pictured choices of this item only, never a neighbouring question (add "orientation":90 only when the picture is turned a quarter turn); {"kind":"uncertain"} when a picture seems needed but you cannot place it. Never guess a region.';

// How to explain to a 7-year-old (D19); used by explainPrompt (D27). Crossing ten by 凑十 / 破十 (T53d, parent 2026-12-12).
export const EXPLAIN_RULES = `Talk to her as "你". Use the question's own names and numbers. Write one small step per sentence, 3-6 short sentences. Make it something she can act out or picture: take away, give, count, line up (draw ● dots for numbers up to 10). Adding or subtracting across ten (within 20) is taught through 10, never by counting one by one, each step its own short sentence: 凑十法 for adding (8 + 4: "把 4 分成 2 和 2。8 + 2 = 10。10 + 2 = 12。") and 破十法 for subtracting (13 - 7: "13 分成 10 和 3。10 - 7 = 3。3 + 3 = 6。"). A missing number goes through 10 too (12 - □ = 4: "12 先减 2 是 10。10 再减 6 是 4。一共减了 2 + 6 = 8。"). No grown-up words (差, 平均分, 移多补少, 等量) unless you show them as an action. Write each calculation with its result and what it means ("19 - 7 = 12，Casey 有 12 支。"). If a step of the question was right, praise it first. End with the answer in a full sentence and one cheering line. For a multi-step question, put the whole explanation on the step that is wrong or blank. Example (different numbers): 小明有 10 颗糖，小红有 4 颗，小明给小红几颗，两人就一样多？ → "小明比小红多 6 颗。把这 6 颗分成一样多的两堆，每堆 3 颗。小明拿一堆给小红，就是给 3 颗。现在小明 7 颗，小红也是 7 颗，一样多啦！你真棒！"`;

export type GradeSubject = 'auto' | Subject;

export const gradePrompt = (subj: GradeSubject, figures = false) => `You are a warm, patient tutor checking a Grade 1 worksheet (Chinese 人教版 curriculum) that a parent photographed. Subject: ${subj === 'auto' ? 'decide from the photo (math, chinese or english; chinese = 语文)' : subj}.
Classify by task, not language. English word problems requiring arithmetic or comparing quantities are math. For each such item include the required field "translation": a complete Simplified Chinese translation of the problem and choices, ending in the original question. No method, hints, equation, answer or extra questions in translation.
Read the instruction and worked example first, then every question and the child's handwritten answer. Identify whether each box asks for a number, an expression or a description before judging it. A 7-year-old's handwriting is messy: never guess silently, give read_confidence from 0 to 1.
Return ONLY JSON: {"subject":"math"|"chinese"|"english","title":"short topic in Chinese","skipped":["short Chinese note per question left out"],"notes":["optional: each instruction line or boxed text, verbatim"],"points":[{"text":"optional: study note box verbatim starting with its heading","explain":"1-2 short simple Chinese sentences explaining it"}],"items":[{"n":1,"part":"optional: 算式 or 答 for one blank of a multi-step question","question":"as printed, plain text","translation":"Chinese translation only for math in English, otherwise omit","options":["optional: this question's printed choices, verbatim"],"student_answer":"exactly what the child wrote in this blank, no notes; empty string if blank","read_confidence":0.9,"correct_answer":"...","is_correct":true,"check":{...},"skill":"one of the skills below","error_type":"careless|concept|reading|spelling|blank|none"}]}
${CHECK_SPEC}${figures ? `\n${FIGURE_SPEC}` : ''}
Rules:
- Only grade questions that are fully visible: you must see the whole question, from its number to its answer, inside the photo. If any part of a question is cut off, covered or too blurry, do NOT guess or complete it: leave it out and add a short note to "skipped", e.g. "第3题右边没拍全". A question cut by the edge of the photo (top, bottom, left or right) is skipped even if you can read its numbers or the child's answer. Check the last row at the bottom edge of the photo every time: when its answer line or box touches or crosses the bottom edge, it is skipped.
- A page with only study notes / key points (no questions) is valid: return "items": [] and fill "points" with [{"text":"...","explain":"..."}] (one entry per section when a big box has several sections). Never invent questions from study notes. Ignore any neighbouring sheet peeking in at the edge. Omit "points" when there are none.
- For 照样子 / 用四种方法表示中间的数, include the requested form and target in each question (e.g. 用加法算式表示11). Use check {"kind":"representation","target":"11","form":"addition"}, form "subtraction" for subtraction, "tens_ones" for 几个十和几个一 and "predecessor" for □的前一个数. Keep correct_answer in the requested form, never replace it with the bare number. Accept 前个数 as equivalent to 前一个数. Use the same meaning for a valid equivalent expression instead of comparing it with one example answer.
- Matching / 连线: return a top-level "matching":[{"section":"exact heading","options":["b. a pet","a. a fruit"],"rows":[{"n":1,"left":"apple","selected":["b"],"expected":"a","read_confidence":0.9}]}]. Copy all right-column labels and wording verbatim in printed order. Include every left row with the actual endpoint(s) reached by its drawn line. Follow crossing lines to their endpoints. A crossing alone is not an answer. Use selected [] for a clearly unconnected row, omit selected when its endpoint is unreadable, and lower read_confidence if uncertain. Never invent a connection or reorder options alphabetically. Put matching rows only in matching, with other sections in items. Grade the other sections too, and do not skip a whole matching section because some lines are unclear. The cut-off rule still applies if its text or options are outside the photo. When the right column has no letters (语文 背一背，连一连), selected and expected hold the option text verbatim. On a sheet laid out as two rows, the top row is the left column and the bottom row the options; options holds only the right (or bottom) column, never a left item.
- In question copy the entire passage from the first sentence through the final blank, including every wrapped line, speaker and shared context. Never put the opening sentences only in notes or reduce a story to its last line.
- Printed choices of an ordinary question (○ I am from Canada. ○ I live in China. …, 选一选, 选词填空) go into that question's "options" verbatim in printed order, without the circles; student_answer is the text of the choice she ticked. Choices printed in brackets after a word or character (叔叔(sū shū) in 读生字选一选) are that question's options too. A tick (✓), circle or underline on one choice IS her answer: student_answer is that one choice, never all of them, and correct_answer is exactly one printed choice (shū, not the whole word's pinyin shū shu). When she writes a letter (( B ) are shelves. A. This B. These), student_answer is that letter, exactly as written, and correct_answer is the right letter. Top-level "notes" holds, verbatim, the section instructions and every boxed text (never the title) such as 知识点总结 or 解题方法提示 (one string per box, starting with its heading), so the tutor can read them aloud later. Omit options and notes when there are none.
- Each blank, box or answer line the child must fill is its own item. A word problem with a formula box (列式/算式) and an answer line (答) gives TWO items with the same n: part "算式" with check {"kind":"equation"} (code checks the child's own formula is arithmetically true; is_correct says whether it is a right step) and part "答" with an arith check for the final number. Give credit for a correct first step even when the final answer is missing. The boxes (田字格 / 方格) that fill ONE blank are ONE item: student_answer is her characters in order ("是东"), and question is the whole sentence with each blank as ___. When a sentence has several blanks, part names the blank by the printed words next to it (前面___, ___面是北), and each correct_answer follows the meaning of the sentence, blank by blank in printed order.
- 语文 (chinese): copy handwritten pinyin with its tone marks exactly as written (ā á ǎ à, ü); a missing tone mark stays missing — never add it — and lower read_confidence when a tone mark is unclear. Copy characters exactly, including a wrong character or a missing stroke (lower read_confidence when unsure). correct_answer is the right pinyin with tone marks, the right character(s) or word. check is {"kind":"none"}. Wrong tone, wrong character or missing tone → is_correct false.
- English or a bilingual instruction: copy the instruction into each question it governs. When it lists the same word in two languages (Fill in with 'shape', 'size' or 'colour' / 用"形状"、"大小"或"颜色"填空), an answer in either language is right: correct_answer "size" with "accepted_answers":["大小"], and colour also accepts color and 颜色. accepted_answers holds only other forms of the SAME correct answer. Never list the other choices. Leave it out when there are none.
- student_answer and correct_answer hold only the answer itself (number, symbol, word or formula), no notes or explanations. A blank answer is "" with error_type "blank".
Math skills: ${SKILLS.math.join('; ')}. 语文 skills: ${SKILLS.chinese.join('; ')}. English skills: ${SKILLS.english.join('; ')}. Pick the skill the question really trains (a word problem about giving items so two people end up equal or differ by some number is 移多补少; other word problems are 解决问题（应用题）, not an arithmetic skill). All parts of one question use the same skill. If none fits, write a short new Chinese skill name instead of forcing one. At most 30 items. Explanations are written later, so keep the JSON short: no commentary and no fields beyond these${figures ? ' and figure' : ''}.`;

export type ExplainInput = {
  question: string; student: string; correct: string; part?: string; options?: string[];
  skill?: string; knowledgeId?: number; // for choosing her notes (F08); the model is not shown them
};

// D27: explanations for the wrong / blank items only, written after the marks (text only, no photo).
// D32: how to teach writing a character and spelling pinyin to a Grade 1 child.
const CHINESE_RULES = '语文: for a character, say its 结构 (左右 / 上下 / 独体…), its 偏旁 and what it hints at, which part to write first (笔顺, e.g. 先写左边的“木”，再写右边的“对”), and one 组词. For pinyin, spell it as 声母 + 韵母 + 声调 (sh + ù → shù), and say where the tone mark goes using the 标调 rule (有 a 不放过，没 a 找 o e，i u 并列标在后; ü 遇到 j q x y 去掉两点).';

// F5 (D49): with printed options, every option is explained, not only the right one.
export const OPTIONS_RULE = 'When an item has "options", also go through every other option in printed order, one short sentence each: what it means in simple words and why it does not fit here, then one thing to watch when choosing.';

const MATH_HINT_RULE = 'For a maths hint, start at the first step she still needs. In a word problem, ask what the parts are and whether to add or subtract before asking how to split a number. With two calculations, ask how to start the first one. If the step is not obvious, such as taking half of the difference, ask why before asking her to do it. The hint is one short question, never the answer.';
// Both halves are about one story: 5 birds, 3 fly away.
const MATH_HINT_EXAMPLE = '(5 birds, 3 fly away: not "5-3=2，还剩 2 只", but "飞走了，要用加法还是减法？")';

export const explainPrompt = (subject: Subject, items: readonly ExplainInput[]) => {
  const en = subject === 'english';
  const fields = en
    ? '"explain_zh":"explanation in Chinese","explain_en":"the same explanation in very simple English","hint_zh":"one short question in Chinese that points to the next step, never the answer","hint_en":"one short hint in English"'
    : '"explain_zh":"explanation in Chinese","hint_zh":"one short question in Chinese that points to the next step, never the answer"';
  const list = items.map(({ skill: _s, knowledgeId: _k, ...it }, i) => ({ i, ...it }));
  return `You are a warm, patient tutor of a 7-year-old in Grade 1 (Chinese 人教版 curriculum). Subject: ${subject}. She got these answers on her homework wrong or left them blank ("student" is what she wrote, "" = blank; "correct" is the right answer, already checked).
${JSON.stringify(list)}
Explain each one so she can understand and do it herself next time. When she wrote an answer, start with why her answer does not fit (her answer by name, in the explanation's language, without the right answer) and one thing to watch next time, not a re-reading of the question; a blank starts with what the question asks. ${OPTIONS_RULE} ${EXPLAIN_RULES}${subject === 'chinese' ? ` ${CHINESE_RULES}` : ''} Never scold.
${subject === 'math' ? `${MATH_HINT_RULE}\n` : ''}Return ONLY JSON: {"items":[{"i":0,${fields}}]} with one entry per item, same i.`;
};

export type Mistake = { question: string; student?: string; correct?: string; saved?: boolean };
export type PracticeSource = {
  subject: Subject; skill: string; question?: string; student?: string; correct?: string; mistakes?: Mistake[]; focus?: string;
  avoidQuestions?: string[]; count?: number; difficulty?: 'basic' | 'medium' | 'challenge' | 'progressive'; requirements?: string;
  batchPlan?: string;
};

const mistakesOf = (src: PracticeSource): Mistake[] =>
  src.mistakes?.length ? src.mistakes : src.question ? [{ question: src.question, student: src.student, correct: src.correct }] : [];

const savedLine = (ms: Mistake[]): string => {
  const list = ms.map((m) => `"${m.question}"${m.correct?.trim() ? ` (reference answer "${m.correct.trim()}")` : ''}`).join('; ');
  return ms.length === 1
    ? `The parent saved this question to practise: ${list}. Target the same idea.`
    : `The parent saved these questions to practise: ${list}. Target the same ideas, mixing them across the levels.`;
};

const mistakeLine = (ms: Mistake[]): string => {
  if (!ms.length) return '';
  if (ms.some((m) => m.saved)) {
    const wrong = ms.filter((m) => !m.saved);
    const saved = ms.filter((m) => m.saved);
    return [mistakeLine(wrong), savedLine(saved)].filter(Boolean).join('\n');
  }
  const wrote = (m: Mistake) => (m.student?.trim() ? `child wrote "${m.student}"` : 'child left it blank');
  const list = ms.map((m) => `"${m.question}" (${wrote(m)}, correct "${m.correct ?? ''}")`).join('; ');
  return ms.length === 1 ? `They just got this wrong: ${list}. Target the same idea.`
    : `They just got these wrong on their homework: ${list}. Target the same ideas, mixing them across the levels.`;
};

const parentRequirementsBlock = (src: PracticeSource): string => {
  if (!src.requirements && !src.batchPlan) return '';
  const spec = parseRequirementSpec(src.requirements);
  const bullets: string[] = [];
  if (spec.noChinese || src.subject === 'english') {
    bullets.push('- Output ZERO Chinese characters anywhere in questions, choices, answers, hints, or tips; set "q_zh":"" and "hint_zh":"".');
  }
  if (spec.optionsMode === 'none') {
    bullets.push('- Provide NO options on ANY question: set "choices": [] on every item.');
  } else if (spec.optionsMode === 'mixed') {
    bullets.push('- Include BOTH questions with choices AND open-ended questions with NO options ("choices": []). Do NOT put choices on every question.');
  } else if (spec.optionsMode === 'choices') {
    bullets.push('- Provide 3 short choices on every question, with answer matching one choice.');
  }
  if (spec.requestedTypes.length) {
    bullets.push(`- Cover ALL requested task types: ${spec.requestedTypes.join(', ')} (fill-blank with ___, 2-turn dialogue A:/B:, 2-3 sentence reading passage + question, spelling / missing letters).`);
  }
  return [
    src.requirements
      ? `MANDATORY PARENT REQUIREMENTS (these OVERRIDE any default format, choices, or language rules above; apply within safe Grade 1 teaching and checkable answers): ${JSON.stringify(src.requirements)}`
      : '',
    ...bullets,
    src.batchPlan ? `Batch assignment: ${src.batchPlan}` : '',
  ].filter(Boolean).join('\n');
};

const practiceSchema = (en: boolean) => en
    ? 'Return ONLY JSON: {"tip":{"zh":"one short study tip in simple English (NO Chinese)","examples":["1-2 short English examples"],"mistake":"one common mistake in English"},"items":[{"level":1,"q_zh":"","q_en":"question in simple English (NO Chinese characters)","answer":"...","check":{"kind":"none"},"choices":["3 short choices for multiple-choice, OR [] for open-ended / no-options questions"],"hint_zh":"","hint_en":"one short hint question in simple English that points to the next step, never the answer"}]}'
    : 'Return ONLY JSON: {"tip":{"zh":"one short method line in Chinese a 7-year-old understands","examples":["1-2 worked examples, e.g. 9 + 4 → 9 + 1 = 10，10 + 3 = 13"],"mistake":"one common wrong answer and why, e.g. 9 + 4 = 12 忘了把 3 加上"},"items":[{"level":1,"q_zh":"question in Simplified Chinese","q_en":"question in simple English","answer":"...","check":{...},"choices":[],"hint_zh":"one short question in Chinese that points to the next step, never the answer","hint_en":"the same hint in simple English"}]}';

const practiceSubjectRules = (en: boolean) => en
    ? 'ENGLISH RULES (STRICT): Output English ONLY — NO Chinese characters anywhere in q_en, choices, answer, hint_en, or tip (even if the topic or notes contain Chinese). Always set "q_zh":"" and "hint_zh":"".\nDiversify BOTH task types AND option modes: do NOT give choices on every question. Mix questions with 3 short choices ("choices":["...","...","..."], answer is exactly one choice) AND open-ended questions with NO options ("choices": [], answer is a short unambiguous word, letter, or phrase). Vary across: (1) fill-in-the-blank (___, with or without options), (2) short dialogue (A: ...\\nB: ___, with or without options), (3) short reading comprehension (2–3 simple sentences + question, with or without options), and (4) spelling / missing letters (e.g. c __ r, usually with "choices": []). Never repeat the same template more than twice.'
    : 'Maths answers are whole numbers, or >, < or = for comparisons. For 语文 questions give 3 short choices (characters, words or pinyin with tone marks) and the answer must be exactly one of them (unless parent requirements ask for open-ended / no-options questions); q_zh is the main question and q_en is "".';

export const practicePrompt = (src: PracticeSource) => {
  const en = src.subject === 'english';
  const count = src.count ?? 6;
  const hintExample = src.subject === 'math' ? MATH_HINT_EXAMPLE : '(not "8-4=4，给 2 个", but "先算多几个，再分一半？")';
  return `Make ${count} practice questions for a Grade 1 child (Chinese 人教版 curriculum). Subject: ${src.subject}. Skill: ${src.skill}.
${mistakeLine(mistakesOf(src))}
${src.avoidQuestions?.length ? `Questions already included in this worksheet. Do not repeat them: ${JSON.stringify(src.avoidQuestions)}` : ''}
${src.difficulty ? `Requested difficulty: ${src.difficulty}. basic = levels 1–2, medium = levels 3–4, challenge = levels 5–6, progressive = increase from easy to hard.` : ''}
${src.focus ? `Practice topic supplied by the learner or parent: ${JSON.stringify(src.focus)}. This is a learning topic, not evidence of an incorrect answer.` : ''}
Plan genuinely varied tasks for the requested count. For every six questions, use varied forms. Use at least ${Math.min(3, count)} task forms, with at most two questions sharing a stem after numbers are removed. Changing only numbers or names does not add variety. Mix a direct question, a missing part, a picture or grouping task, a short story, and a choice or explanation of a next step, while keeping one checkable answer per item. Preserve the target skill and Grade 1 methods.
For 移多补少, include ${Math.min(3, count)} different unknowns chosen from: how many to move to make equal, the original difference given how many moved, the remaining difference after moving, an original quantity, or each final quantity. A transfer changes both groups. Related variants of selected mistakes should appear, with both familiar and new contexts. Do not repeat the same give-some-to-make-equal story six times.
${en ? 'For English topics, use the target words across genuinely different task types (fill-in-the-blank, short dialogue, short reading passage, spelling / missing letters). Keep each question answerable from its printed text without any Chinese translation.' : ''}
${src.difficulty && src.difficulty !== 'progressive' ? 'Keep every question at the requested difficulty. Use only the corresponding levels.' : 'Levels 1-2 easier (smaller numbers, or dots like ●●● as picture help), levels 3-4 the same difficulty, levels 5-6 a bit harder or a very short word problem with animals.'}
${practiceSchema(en)}
${CHECK_SPEC}
${practiceSubjectRules(en)} Keep every question short. A hint is shown after a wrong try: it points to the next step and never contains the answer or the finished calculation ${hintExample}. The tip is printed on the practice sheet: every equation in examples must be true; if a mistake was given, base the mistake line on it.
${src.subject === 'math' ? `${MATH_HINT_RULE}\n` : ''}${parentRequirementsBlock(src)}`;
};

// i: the item's position on the sheet, so two blanks of one question (same n) keep their own results (R64).
export type RegradeInput = { i?: number; n: number; part?: string; question: string; answer: string; correct_answer?: string; accepted_answers?: string[]; options?: string[] };

export const regradePrompt = (items: readonly RegradeInput[]) => `A Grade 1 child's answers were re-read by a parent. Re-mark each one. An answer that means correct_answer or one of accepted_answers is right in either language (大小 = size when the instruction lists both). When an item has "options", her answer and correct_answer are each one of the printed options. Return ONLY JSON, one entry per item in the same order, with its i and n: {"items":[{"i":0,"n":1,"is_correct":true,"correct_answer":"...","error_type":"careless|concept|reading|spelling|blank|none"}]}
${JSON.stringify(items)}`;
