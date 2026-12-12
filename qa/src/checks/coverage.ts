// C6 (QD6): the verification map names every nav tab and every /api and /ws route, so a new screen or route cannot
// land without either a journey that drives it or an honest "Not driven yet" line. Named paths must also exist.
import { isTest, type Check, type Finding, type SourceFile } from './types';

export const MAP_PATH = '.claude/skills/verify-tutor/features/README.md';
const NAV_PATH = 'web/src/nav.ts';
const MAP_SECTIONS = ['Features', 'Not driven yet'];

type Place = { path: string; line: number; name: string };

const TAB = /\bpath:\s*'(?<name>\/[^']*)'/g;
// Any receiver (app, fastify, server…) and any quotes (P2 review #6); generic types nested three deep, and a
// declaration spread over several lines (T57 C6): routes are read from the whole file, not line by line.
const GENERIC = String.raw`<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>`;
const ROUTE = new RegExp(String.raw`\b\w+\.(?:get|post|put|patch|delete)(?:${GENERIC})?\(\s*(['"\`])(?<name>\/(?:api|ws)\/[^'"\`]*)\1`, 'g');
const NAMED = /`(?<name>\/[^`\s]*)`/g;

const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;

const placesInText = (file: SourceFile, pattern: RegExp): Place[] =>
  [...file.text.matchAll(pattern)].map((m) => ({ path: file.path, line: lineAt(file.text, m.index), name: m.groups?.name ?? '' }));

const placesIn = (file: SourceFile, pattern: RegExp): Place[] =>
  file.text.split('\n').flatMap((text, i) => [...text.matchAll(pattern)].map((m) => ({ path: file.path, line: i + 1, name: m.groups?.name ?? '' })));

// Lines of the map that belong to the sections C6 reads, with their 1-based line numbers.
const sectionLines = (map: SourceFile): { text: string; line: number }[] =>
  map.text.split('\n').reduce<{ inside: boolean; lines: { text: string; line: number }[] }>((acc, text, i) => {
    const heading = /^## (.+?)\s*$/.exec(text);
    if (heading) return { ...acc, inside: MAP_SECTIONS.includes(heading[1]) };
    return acc.inside ? { ...acc, lines: [...acc.lines, { text, line: i + 1 }] } : acc;
  }, { inside: false, lines: [] }).lines;

// Exact names only: a wildcard would cover routes nobody has looked at (P2 review #6).
const isWildcardPlace = (n: Place) => n.name.includes('*');

const finding = (p: { path: string; line: number }, message: string): Finding => ({ check: 'C6', path: p.path, line: p.line, message });

const run = (files: readonly SourceFile[]): Finding[] => {
  const tabs = files.filter((f) => f.path === NAV_PATH).flatMap((f) => placesIn(f, TAB));
  const routes = files.filter((f) => f.path.startsWith('backend/src/') && !isTest(f.path)).flatMap((f) => placesInText(f, ROUTE));
  const map = files.find((f) => f.path === MAP_PATH);
  if (!map) return tabs.length + routes.length ? [finding({ path: MAP_PATH, line: 1 }, 'the verification map is missing: C6 reads its Features and Not driven yet sections')] : [];
  const named = sectionLines(map).flatMap(({ text, line }) => placesIn({ path: MAP_PATH, text }, NAMED).map((n) => ({ ...n, line })));
  const unnamed = (p: Place) => !named.some((n) => n.name === p.name);
  const exists = (n: Place) => [...tabs, ...routes].some((p) => p.name === n.name);
  return [
    ...tabs.filter(unnamed).map((p) => finding(p, `tab ${p.name} is not in the verification map: add it to a journey's Routes, or to Not driven yet with the reason`)),
    ...routes.filter(unnamed).map((p) => finding(p, `${p.name} is not in the verification map: add it to a journey's Routes, or to Not driven yet with the reason`)),
    ...named.filter(isWildcardPlace).map((n) => finding(n, `${n.name} is a wildcard: name each route`)),
    ...named.filter((n) => !isWildcardPlace(n) && !exists(n)).map((n) => finding(n, `${n.name} is named in the map but is not a tab or a route: fix or remove it`)),
  ];
};

export const coverageCheck: Check = { id: 'C6', title: 'The verification map names every nav tab and /api, /ws route', run };
