import { describe, it, expect } from 'vitest';
import { personaFor, READ_ALOUD } from './persona';

describe('personaFor (voice instructions from Settings)', () => {
  const p = personaFor({ tutorName: '喵老师', childName: '小雨' });
  it('names the tutor and the child, and keeps to the house rules', () => {
    expect(p).toContain('你是喵老师');
    expect(p).toContain('小雨');
    expect(p).toMatch(/一年级/);
    expect(p).toMatch(/默认说简体中文/);
    expect(p).toMatch(/英语课用英语/);
    expect(p).toMatch(/不要直接说答案/);
    expect(p).toMatch(/先确认/); // never mark wrong before confirming the reading
    expect(p).toMatch(/计算器/); // the calculator result wins
  });
  it('tells the tutor when to use each tool, and that record_attempt judges answers', () => {
    ['check_homework', 'make_practice', 'get_learner_summary', 'record_attempt'].forEach((t) => expect(p).toContain(t));
    expect(p).toMatch(/record_attempt[^\n]*不要自己判断/);
    expect(p).toMatch(/我拍好了[^\n]*check_homework/); // she can give the photo first, then say so
  });
  it('has three help modes that are never marked (D29): meaning, pronunciation, writing', () => {
    expect(p).toMatch(/什么意思[^\n]*只读题/);
    expect(p).toMatch(/怎么读[^\n]*慢慢/);
    expect(p).toMatch(/怎么写[^\n]*show_writing/);
    expect(p).toMatch(/提问不是答案[^\n]*不要调用 record_attempt/);
  });
  it('B4 (R50): English questions and options are read in English as printed, never translated first', { meta: { guards: ['R50.1'] } }, () => {
    expect(p).toMatch(/英语题[^\n]*英文原文[^\n]*不要先翻译/);
  });
  it('B5a (R51): never stops silently between questions; asks whether to go on', { meta: { guards: ['R51.1'] } }, () => {
    expect(p).toMatch(/不要默默停下[^\n]*要做下一题吗/);
    expect(p).toContain('Shall we do the next one?');
  });
  it('B5b (R52): a wrong answer gets why and what to watch, then "Do you understand?", Chinese only after no', { meta: { guards: ['R52.1'] } }, () => {
    expect(p).toMatch(/答错[^\n]*为什么不对[^\n]*注意/);
    expect(p).toMatch(/不要只是把题再读一遍/);
    expect(p).toMatch(/Do you understand\?[^\n]*不懂[^\n]*中文/);
  });
  it('B3 (R49): photo text comes from read_sheet_text, and the tutor never says it cannot see text the tool has', () => {
    expect(p).toMatch(/知识点[^\n]*read_sheet_text[^\n]*原文/);
    expect(p).toMatch(/不要说“看不到”/);
  });
  it('F4 (R60): when she asks to read the questions, the knowledge boxes are taught first and never skipped', { meta: { guards: ['R60.4'] } }, () => {
    expect(p).toMatch(/读题[^\n]*知识点总结[^\n]*先[^\n]*像老师[^\n]*不能跳过/);
  });
  it('F5 (R59): a wrong answer to an options question goes through every option, its meaning and why not', { meta: { guards: ['R59.7'] } }, () => {
    expect(p).toMatch(/选项的题[^\n]*每个选项[^\n]*意思[^\n]*为什么不选/);
  });
  it('F7 (R58): words that repeat an option are her answer, never a command; check_homework only on a clear request', { meta: { guards: ['R58.5'] } }, () => {
    expect(p).toMatch(/选项一样[^\n]*答案[^\n]*record_attempt[^\n]*不要当成/);
    expect(p).toMatch(/Take a photo/);
  });
  it('F4 (R61): in 拍照读题 the knowledge points on the page are taught before the question', { meta: { guards: ['R61.3'] } }, () => {
    const r = personaFor({ tutorName: '喵老师', childName: '小雨', reading: '{"lesson":{}}' });
    expect(r).toMatch(/points[^\n]*知识点[^\n]*先讲/);
  });
  it('D69 (R73): in 拍照读题 her answer is checked by check_answer and explained, never left unjudged', { meta: { guards: ['R73.1'] } }, () => {
    const r = personaFor({ tutorName: '喵老师', childName: '小雨', judgeAnswers: true, reading: '{"lesson":{}}' });
    expect(r).not.toMatch(/不判分/);
    expect(r).toMatch(/答案[^\n]*对吗[^\n]*check_answer[^\n]*next/);
    expect(r).toMatch(/拍照读题[^\n]*答错[^\n]*正确答案[^\n]*每个选项/);
    expect(r).toMatch(/lesson\.questions[^\n]*每一道题/);
    expect(r).toMatch(/at[^\n]*屏幕上[^\n]*第 at 题/); // D70
    expect(r).toMatch(/n 是第几道[^\n]*label 是纸上的题号[^\n]*2\(1\)[^\n]*第 2 题第 1 小题/); // D71
    expect(personaFor({ tutorName: '喵老师', childName: '小雨' })).not.toMatch(/check_answer/);
  });
  it('H1 (R69): asked to read a question or what it says, the tutor only reads it; tips only when she asks how', { meta: { guards: ['R69.1'] } }, () => {
    [p, personaFor({ tutorName: '喵老师', childName: '小雨', reading: '{"lesson":{}}' })].forEach((x) => {
      expect(x).toMatch(/读题[^\n]*什么意思[^\n]*只读题[^\n]*不讲方法/);
      expect(x).toMatch(/英文写的数学题[^\n]*先只用中文逐句翻译完整题意/);
      expect(x).toMatch(/考英语的题[^\n]*英语[^\n]*所有选项[^\n]*不加解释/);
      expect(x).toMatch(/怎么做[^\n]*才[^\n]*提示[^\n]*我不会/);
      expect(x).toMatch(/读纸上原文[^\n]*不算在两句/);
      expect(x).not.toMatch(/她问题目时，不要直接说答案：先问她怎么想/);
      expect(x).not.toMatch(/只讲题目在问什么/);
    });
  });
  it('H2 (R70): numbers inside English sentences are said in English', { meta: { guards: ['R70.6'] } }, () => {
    expect(p).toMatch(/英语句子里的数字[^\n]*英语[^\n]*eight cards/);
  });
  it('works without a child name', () => {
    expect(personaFor({ tutorName: '喵老师', childName: '' })).toContain('小朋友');
  });
  it('the read-aloud persona only reads the text as given', () => {
    expect(READ_ALOUD).toMatch(/一字不差/);
  });
  it('in 拍照读题, bare option answers without 对吗 still call check_answer and record_attempt is not mentioned', { meta: { guards: ['R89.3'] } }, () => {
    const r = personaFor({ tutorName: '喵老师', childName: '小雨', judgeAnswers: true, reading: '{"lesson":{}}' });
    expect(r).toContain('Yes, I am');
    expect(r).toContain('就算没加“对吗”');
    expect(r).not.toContain('record_attempt');
    expect(r).toContain('每轮最多连续说两句短句');
  });
  it('in 拍照读题, skips Do you understand when teaching is complete and explains requested English words in context first', { meta: { guards: ['R126.3'] } }, () => {
    const r = personaFor({ tutorName: '喵老师', childName: '小雨', judgeAnswers: true, reading: '{"lesson":{}}' });
    expect(r).toMatch(/答对|讲完[^\n]*不要[^\n]*Do you understand/);
    expect(r).toMatch(/单词[^\n]*什么意思[^\n]*先[^\n]*解释/);
  });
});
