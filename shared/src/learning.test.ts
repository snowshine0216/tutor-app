import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KNOWLEDGE_GRADE,
  DEFAULT_KNOWLEDGE_SEMESTER,
  DEFAULT_KNOWLEDGE_TERM,
  formatKnowledgeTerm,
  KNOWLEDGE_GRADES,
  KNOWLEDGE_SEMESTERS,
  KNOWLEDGE_SEMESTER_VALUES,
  KNOWLEDGE_TERMS,
  matchingKnowledgeTerms,
  splitKnowledgeTerm,
  type KnowledgeTerm,
} from './learning';

describe('knowledge term vocabulary', () => {
  it('defines Grades 1-6, semesters, and 18 ordered unique canonical terms', () => {
    expect(KNOWLEDGE_GRADES).toEqual(['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']);
    expect(KNOWLEDGE_SEMESTERS).toEqual(['上半学期', '下半学期']);
    expect(KNOWLEDGE_SEMESTER_VALUES).toEqual(['', '上半学期', '下半学期']);
    const expected = [
      '一年级', '一年级 上半学期', '一年级 下半学期',
      '二年级', '二年级 上半学期', '二年级 下半学期',
      '三年级', '三年级 上半学期', '三年级 下半学期',
      '四年级', '四年级 上半学期', '四年级 下半学期',
      '五年级', '五年级 上半学期', '五年级 下半学期',
      '六年级', '六年级 上半学期', '六年级 下半学期',
    ];
    expect(KNOWLEDGE_TERMS).toEqual(expected);
    expect(new Set(KNOWLEDGE_TERMS).size).toBe(18);
  });

  it('defaults to 一年级 + 上半学期 (一年级 上半学期)', () => {
    expect(DEFAULT_KNOWLEDGE_GRADE).toBe('一年级');
    expect(DEFAULT_KNOWLEDGE_SEMESTER).toBe('上半学期');
    expect(DEFAULT_KNOWLEDGE_TERM).toBe('一年级 上半学期');
    expect(formatKnowledgeTerm(DEFAULT_KNOWLEDGE_GRADE, DEFAULT_KNOWLEDGE_SEMESTER)).toBe(DEFAULT_KNOWLEDGE_TERM);
    expect(KNOWLEDGE_TERMS).toContain(DEFAULT_KNOWLEDGE_TERM);
  });

  it('round-trips formatKnowledgeTerm and splitKnowledgeTerm for all 18 canonical terms', () => {
    for (const term of KNOWLEDGE_TERMS) {
      const { grade, semester } = splitKnowledgeTerm(term);
      expect(KNOWLEDGE_GRADES).toContain(grade);
      expect(KNOWLEDGE_SEMESTER_VALUES).toContain(semester);
      expect(formatKnowledgeTerm(grade, semester)).toBe(term);
    }
    expect(splitKnowledgeTerm('三年级')).toEqual({ grade: '三年级', semester: '' });
    expect(splitKnowledgeTerm('二年级 下半学期')).toEqual({ grade: '二年级', semester: '下半学期' });
  });

  it('matches whole grade plus both semesters for grades and exact tag for semesters', () => {
    const allMatched: KnowledgeTerm[] = [];
    for (const grade of KNOWLEDGE_GRADES) {
      const group = matchingKnowledgeTerms(grade);
      expect(group).toEqual([grade, `${grade} 上半学期`, `${grade} 下半学期`]);
      expect(matchingKnowledgeTerms(`${grade} 上半学期`)).toEqual([`${grade} 上半学期`]);
      expect(matchingKnowledgeTerms(`${grade} 下半学期`)).toEqual([`${grade} 下半学期`]);
      allMatched.push(...group);
    }
    expect(allMatched).toEqual(KNOWLEDGE_TERMS);
    for (const term of KNOWLEDGE_TERMS) {
      const matched = matchingKnowledgeTerms(term);
      expect(matched).toContain(term);
      expect(matched.every((t) => KNOWLEDGE_TERMS.includes(t))).toBe(true);
    }
  });
});
