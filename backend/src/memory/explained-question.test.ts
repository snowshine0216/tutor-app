import { expect, it } from 'vitest';
import { explainedIdentity, sameExplainedItem } from './explained-question';
import { sameQuestion } from './question';

const SAME = [
  ['小明买了苹果（每个３元），买了4个，一共要多少钱？', '小明买了苹果（每个三元），买了4个，一共要多少钱？'],
  ['小明有十二个苹果，又买了三个。', '小明有12个苹果，又买了3个。'],
  ['哪组有两只小兔子？', '哪组有2只小兔子？'],
  ['（第3题）一百零三加五等于多少？', '103加5等于多少？（第八题）'],
  ['小明买了4个桃子（5分），送掉1个，还剩多少？', '小明买了4个桃子，送掉1个，还剩多少？（8分）'],
  ['篮子里有6只橘子（第12页），取走3只还剩几只？', '篮子里有6只橘子，取走3只还剩几只？（页码 13）'],
  ['树上本来有7只小鸟，飞来3只，现在有几只小鸟？', '树上本来有7只小鸟，飞来3只，现在一共有几只小鸟？'],
  ['桌上两排积木的颜色一样，从左边数第3块是什么颜色？', '桌上两排积木的颜色相同，从左边数第3块是什么颜色？'],
  ['小明一边走一边数，前面还有7级台阶，他已经走了几级？', '小明走着数，前面还有7级台阶，他已经走了几级？'],
  ['计算：□＋（３×２）＝１２', '计算: □ + (3 * 2) = 12'],
  ['How many apples are left if you eat two of the twelve apples?', 'How many apples are left if you eat 2 of the 12 apples?'],
  ['How many apples will be left if Maya takes one apple away?', 'How many apples will be left if Maya takes 1 apple away?'],
  ['Count the dots in this picture (question 3).', 'Count the dots in this picture (question five).'],
  ['How many cubes are on the table? (5 marks)', 'How many cubes are on the table? (2 points)'],
  ['Find the missing number on the number line [Page 7].', 'Find the missing number on the number line [p. 8].'],
  ['Pick one of the red pencils from the box and count the pencils that are left.', 'Pick a red pencil from the box and count the pencils that are left.'],
  ['It costs (three dollars per ball). What do 4 balls cost?', 'It costs (3 dollars per ball). What do 4 balls cost?'],
  ['What is 3 x 4? (show your work)', 'What is 3 · 4?'],
  ['What is 8 ÷ 4? (Question 3)', 'What is 8 / 4?'],
  ['Fill in the blank: 12 — 5 ﹦ □.', 'Fill in the blank: 12-5=□.'],
  ['How many buttons are left if you start with twenty-one buttons?', 'How many buttons are left if you start with 21 buttons?'],
  ['one + two = □', '1 + 2 = □'],
  ['9－（ ）＝4', '9 - □ = 4'],
  ['12-5=', '12 − 5 = □'],
  ['小明拍了三下皮球，小红拍了五下。', '小明拍了3下皮球，小红拍了5下。'],
  ['There are thirty apples in the basket.', 'There are 30 apples in the basket.'],
  ['把12个苹果平均分给3个小朋友。', '把十二个苹果平均分给三个小朋友。'],
  ['一共有8只小鸟飞走了3只还剩几只？', '有8只小鸟飞走了3只还剩几只？'],
] as const;

const DIFFERENT = [
  ['这盒有12个糖果（每个3元），一共要多少元？', '这盒有12个糖果（每个5元），一共要多少元？'],
  ['这盒有12个糖果（每个三元），一共要多少元？', '这盒有12个糖果（每个五元），一共要多少元？'],
  ['小明有十二个苹果，又买了三个。', '小明有十八个苹果，又买了三个。'],
  ['小明有十二个苹果，又买了三个。', '小明有三个苹果，又买了十二个。'],
  ['桌上有一盒红笔和五盒蓝笔，哪种更多？', '桌上有二盒红笔和五盒蓝笔，哪种更多？'],
  ['一根绳子1.2米，另一根有1.25米，两根共多长？', '一根绳子1.3米，另一根有1.25米，两根共多长？'],
  ['圈出图中有三边的图形，再把它们涂上蓝色。', '圈出图中有四边的图形，再把它们涂上蓝色。'],
  ['请算一算，12−5=□，把答案写在方格里。', '请算一算，12＋5=□，把答案写在方格里。'],
  ['在下面算式中，8×5=□，把答案写在方格里。', '在下面算式中，8÷5=□，把答案写在方格里。'],
  ['这根绳子有一百零三厘米，另一根比它长三厘米。', '这根绳子有一百零五厘米，另一根比它长三厘米。'],
  ['How many apples are left if you eat two of the twelve apples?', 'How many apples are left if you eat two of the twenty apples?'],
  ['Maya buys 5 apples (two dollars each). What does she pay?', 'Maya buys 5 apples (three dollars each). What does she pay?'],
  ['Maya buys 2 apples [3 dollars each]. What does she pay?', 'Maya buys 2 apples [4 dollars each]. What does she pay?'],
  ['Find the sum of one hundred and two.', 'Find the sum of two hundred and two.'],
  ['How many buttons are left if you start with thirty red buttons?', 'How many buttons are left if you start with forty red buttons?'],
  ['Count the cubes. There are twenty-one red cubes and 5 yellow ones.', 'Count the cubes. There are twenty-two red cubes and 5 yellow ones.'],
  ['Sam had 5.01 litres of water before adding 2 litres.', 'Sam had 5.1 litres of water before adding 2 litres.'],
  ['Mark the comparison 6 ≤ 7 on the right side of the board.', 'Mark the comparison 6 ≥ 7 on the right side of the board.'],
  ['Write 12 ≈ 10 in the bottom right corner of the chalkboard.', 'Write 12 = 10 in the bottom right corner of the chalkboard.'],
  ['Look first at 12 □ 5 and put the sign in the box.', 'Look first at 12 □ 6 and put the sign in the box.'],
  ['There are fifteen birds in the tree.', 'There are fifty birds in the tree.'],
  ['盒子里有二十支铅笔。', '盒子里有十二支铅笔。'],
  ['Share 12 sweets with 3 friends.', 'Share 12 sweets with 4 friends.'],
  ['（每个4元）买5个要多少钱？', '（每个6元）买5个要多少钱？'],
  ['左边有6个，右边有6个，一样多吗？', '左边有6个，右边有5个，一样多吗？'],
  ['小明拍了三下皮球，小红拍了五下，他们共拍了多少下？', '小明拍了四下皮球，小红拍了五下，他们共拍了多少下？'],
  ['小明拍了一下皮球，小红拍了五下，他们共拍了多少下？', '小明拍了两下皮球，小红拍了五下，他们共拍了多少下？'],
  ['妈妈买了三样水果，每样2个，共几个？', '妈妈买了四样水果，每样2个，共几个？'],
  ['9－（ ）＝4', '（ ）－9＝4'],
  ['10-（4-2）=□', '（10-4）-2=□'],
  ['5 + ___ = 12', '___ + 5 = 12'],
] as const;

it('matches equivalent Chinese and English question wording and separates different arithmetic', { meta: { guards: ['R363.35', 'R363.39'] } }, () => {
  for (const [expected, pairs] of [[true, SAME], [false, DIFFERENT]] as const) {
    for (const [a, b] of pairs) {
      const first = explainedIdentity({ question: a }), second = explainedIdentity({ question: b });
      expect.soft(sameExplainedItem(first, second, 'math'), `${a} / ${b}`).toBe(expected);
      expect.soft(sameExplainedItem(second, first, 'math'), `${b} / ${a}`).toBe(expected);
    }
  }
});

it('leaves mistake matching on the older rule that drops bracketed notes', { meta: { guards: ['R363.36'] } }, () => {
  expect(sameQuestion('这盒有12个糖果（每个3元），一共要多少元？', '这盒有12个糖果（每个5元），一共要多少元？')).toBe(true);
  expect(sameQuestion('小明有十二个苹果，又买了三个。', '小明有十八个苹果，又买了三个。')).toBe(true);
});

const CHINESE_ENGLISH_SAME = [
  ['chinese', '“林”是什么结构？', '“林”是什么结构'],
  ['chinese', '（第3题）林的部首是什么？', '林的部首是什么'],
  ['english', 'He ___ a cup.', 'He ____ a cup.'],
  ['english', 'He ___ a cup.', 'he ___ a cup.'],
  ['english', '（第3题）She ___ a cup.', 'She ___ a cup.'],
] as const;

const CHINESE_ENGLISH_DIFFERENT = [
  ['chinese', '“林”是什么结构？', '“木”是什么结构？'],
  ['chinese', '林的部首是什么', '明的部首是什么'],
  ['english', 'He ___ a cup.', 'She ___ a cup.'],
  ['english', 'What is the first letter of apple?', 'What is the first letter of maple?'],
  ['chinese', '给（木）字组词。', '给（林）字组词。'],
  ['english', 'Write the plural of (cat).', 'Write the plural of (dog).'],
  ['english', 'She ___ (go) to school.', 'She ___ (come) to school.'],
] as const;

it('keeps 语文 and English explained questions apart when one character or word differs', { meta: { guards: ['R363.37', 'R363.40'] } }, () => {
  for (const [expected, pairs] of [[true, CHINESE_ENGLISH_SAME], [false, CHINESE_ENGLISH_DIFFERENT]] as const) {
    for (const [subject, a, b] of pairs) {
      const first = explainedIdentity({ question: a }), second = explainedIdentity({ question: b });
      expect.soft(sameExplainedItem(first, second, subject), `${subject}: ${a} / ${b}`).toBe(expected);
      expect.soft(sameExplainedItem(second, first, subject), `${subject}: ${b} / ${a}`).toBe(expected);
    }
  }
});
