import { acceptanceFindings, isAcceptance } from './acceptance';
import { withoutComments, withoutStrings } from './css';
import { hasSeededFaults } from './mutations';
import type { Policy } from './policy';
import type { Reach } from './reach';
import { usesPlainRunner } from './plain-runner';
import { testFile } from '../checks/types';
import { testFindings } from './tests';

export const LEVELS = ['Small', 'Medium', 'Large'] as const;
export type Level = typeof LEVELS[number];
export type Change = { path: string; lines: number; removed?: number; deleted?: boolean; before?: string; after?: string; special?: boolean };
export type Finding = { level: Level; reason: string };
export type Classification = { level: Level; reasons: string[]; journeys: string[] };

export const webPath = (policy: Policy, path: string) =>
  policy.web.test(path) && !policy.tests.test(path) && !policy.medium.some(pattern => pattern.test(path));

const matches = (rules: RegExp[], path: string) => rules.some(rule => rule.test(path));
const ruleFinding = ({ path, special }: Change, policy: Policy): Finding => {
  if (special || matches(policy.large, path)) return { level: 'Large', reason: 'protected path or unsupported file type' };
  if (policy.tests.test(path)) return { level: 'Small', reason: 'test path' };
  if (matches(policy.medium, path)) return { level: 'Medium', reason: 'behavior, shared configuration or agent instructions' };
  if (hasSeededFaults(path)) return { level: 'Medium', reason: 'rule with its own seeded faults' };
  if (webPath(policy, path)) return { level: 'Small', reason: 'web path with limited page reach' };
  if (matches(policy.small, path)) return { level: 'Small', reason: 'documentation or task record' };
  return { level: 'Large', reason: 'path absent from policy' };
};

// Only simple class-scoped rules have local CSS reach. At-rules, nested rules, escapes and composes-from may have global effects.
const scopedCss = (text = '') => {
  if (withoutComments(text).includes('\\')) return false;
  const css = withoutStrings(text).trim();
  if (/[:](?:global|root)\b|@|\bcomposes\s*:[^;{}]*\bfrom\b/i.test(css)) return false;
  const rule = /([^{}]+)\{[^{}]*\}/g;
  const selectors = [...css.matchAll(rule)].flatMap(match => match[1].split(','));
  return !css.replace(rule, '').trim() && selectors.every(selector => /^\s*\.[a-z_][\w-]*/i.test(selector));
};

const isRecord = (path: string) => /^qa\/(?:evidence|verdicts)\//.test(path);
const deletedRecord = (change: Change) =>
  isRecord(change.path) && (!!change.deleted || (change.before !== undefined && change.after === undefined));

const findingsOf = (change: Change, policy: Policy): Finding[] => {
  if (deletedRecord(change)) return [{ level: 'Large', reason: 'evidence or verdict file deleted' }];
  if (isAcceptance(change.path)) return acceptanceFindings(change);
  const ordinary = ruleFinding(change, policy);
  if (ordinary.level === 'Large') return [ordinary];
  if (change.path.endsWith('.module.css') && ![change.before, change.after].every(scopedCss)) {
    return [{ level: 'Medium', reason: 'stylesheet has unproved page scope' }];
  }
  const test = testFile(change.path);
  const proofs = test || /\.[cm]?[jt]sx?$/.test(change.path) ? testFindings(change, test) : [];
  const aliased = test && change.before !== change.after && !proofs.some(f => f.level === 'Large') &&
    [change.before, change.after].some(text => text !== undefined && !usesPlainRunner(change.path, text));
  return [ordinary, ...proofs, ...(aliased
    ? [{ level: 'Large' as const, reason: 'aliased test registration cannot be matched' }] : [])];
};

export const large = (reason: string): Classification => ({ level: 'Large', reasons: [reason], journeys: [] });

const reachFindings = (reach: Reach): Finding[] => {
  if ('error' in reach) return [{ level: 'Large', reason: reach.error }];
  return reach.pages.length > 1 ? [{ level: 'Medium', reason: 'web changes reach ' + reach.pages.join(', ') }] : [];
};

export const classify = (changes: readonly Change[], policy: Policy | undefined, reach: Reach): Classification => {
  if (!policy) return large('blast policy missing from the comparison base');
  const product = changes.filter(c => policy.product.test(c.path) && !policy.tests.test(c.path));
  const lines = product.reduce((sum, c) => sum + c.lines, 0);
  const findings: Finding[] = [
    ...changes.flatMap(c => findingsOf(c, policy).map(f => ({ ...f, reason: c.path + ': ' + f.reason }))),
    ...reachFindings(reach),
    ...(lines > 150 ? [{ level: 'Medium' as const, reason: `${lines} changed lines of product code` }] : []),
  ];
  const level = [...LEVELS].reverse().find(l => findings.some(f => f.level === l)) ?? 'Small';
  return { level, reasons: findings.filter(f => f.level === level).map(f => f.reason), journeys: 'journeys' in reach ? reach.journeys : [] };
};
