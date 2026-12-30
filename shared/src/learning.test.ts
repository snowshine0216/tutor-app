import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KNOWLEDGE_TERM,
  KNOWLEDGE_GRADES,
  KNOWLEDGE_TERMS,
  matchingKnowledgeTerms,
  type KnowledgeTerm,
} from './learning';

describe('knowledge term vocabulary', () => {
  it('defines Grades 1-6 and 18 ordered unique canonical terms', () => {
    expect(KNOWLEDGE_GRADES).toEqual(['一年级', '二年级', '三年级', '四年级', '五年级', '六年级']);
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

  it('defaults to 一年级 上半学期', () => {
    expect(DEFAULT_KNOWLEDGE_TERM).toBe('一年级 上半学期');
    expect(KNOWLEDGE_TERMS).toContain(DEFAULT_KNOWLEDGE_TERM);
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
