import { expect, it } from 'vitest';
import { givenAwaySign } from './giving';

// Every mix of who has the things, how that is said, who gives and who gets. The truth comes from the people, not the words.
type Person = { name: string; third: boolean };
const people: Person[] = [{ name: '我', third: false }, { name: '你', third: false }, { name: '小红', third: true }, { name: '小明', third: true }, { name: '妈妈', third: true }];
const holds = ['#有', '#手里有', '#现在有', '今天#有', '#原来有', '#家里有', '#的盒子里有', '#一共有', '#昨天买来，有', '#买了', '#摘了', '#昨天折了', '#收到', '#的盘子里放着'];
const gives = ['给', '给了', '送给', '又给', '分给了', '借给', '先给了', '拿给了', '就给', '还给了'];
const asks = ['还有几个？', '现在有几个？', '#现在有几个？', '#还有几个？', '现在有多少个？'];

type Row = { question: string; truth: 1 | -1 };
// The other one is always named, so a pronoun is the owner.
const called = (owner: Person) => (owner.third ? [owner.name, '她'] : [owner.name]);
const pairs = <A, B>(as: readonly A[], bs: readonly B[]): [A, B][] => as.flatMap((a) => bs.map((b): [A, B] => [a, b]));
const frames = pairs(pairs(holds, gives), asks).map(([[hold, give], ask]) => ({ hold, give, ask }));
const rowsOf = (owner: Person, other: Person) => ({ hold, give, ask }: (typeof frames)[number]): Row[] => {
  const [start, end] = [`${hold.replace('#', owner.name)}12个苹果，`, `5个，${ask.replace('#', owner.name)}`];
  const away = [...called(owner), ''].map((who): Row => ({ question: `${start}${who}${give}${other.name}${end}`, truth: -1 }));
  const got = called(owner).map((who): Row => ({ question: `${start}${other.name}${give}${who}${end}`, truth: 1 }));
  return [...away, ...got];
};
const rows = pairs(people, people).filter(([owner, other]) => owner !== other).flatMap(([owner, other]) => frames.flatMap(rowsOf(owner, other)));

it('PLAN: giving and receiving are never read the wrong way round, whoever has the things', { meta: { guards: ['R367.172'] } }, () => {
  expect(rows.length).toBeGreaterThan(50_000);
  expect(rows.filter(({ question, truth }) => givenAwaySign(question) === -truth).slice(0, 5)).toEqual([]);
});

it('PLAN: the plain ways to say it are still judged', { meta: { guards: ['R367.173'] } }, () => {
  const plain = rows.filter(({ question }) => /^(?:今天)?(?:我|你|小红|小明|妈妈)(?:手里|现在|原来|家里|一共)?(?:有|买了|摘了)/.test(question) && !/[拿就还]给/.test(question));
  expect(plain.filter(({ question }) => givenAwaySign(question) === null).slice(0, 5)).toEqual([]);
  expect(givenAwaySign('我手里有12个苹果，我给了他5个，还有几个？')).toBe(-1);
  expect(givenAwaySign('我手里有12个苹果，他给我5个，现在有几个？')).toBe(1);
  expect(['小明买了12个苹果，我又给了他5个，小明现在有几个？', '小红摘了12个苹果，我又给了她5个，小红现在有几个？'].map(givenAwaySign)).toEqual([1, 1]);
  expect(['12个苹果送给小明5个，还有几个？', '我买了12个苹果，送给小明5个，还有几个？', '小明有12本书，先给妹妹5本，还有几本？'].map(givenAwaySign)).toEqual([-1, -1, -1]);
});

it('PLAN: a place, two pronouns or a run-on sentence leaves the owner open, and nothing is judged', { meta: { guards: ['R367.174'] } }, () => {
  const open = ['小明收到12个苹果，我又给了他5个，小明现在有几个？', '小明有12个苹果，拿给了他5个，还有几个？', '有12个苹果，你给我5个，现在有几个？', '盘子里有12个苹果，妈妈给她5个，现在有几个？', '桌上有12个苹果，她给我5个，现在有几个？', '小红有12个，她给他5个，现在有几个？',
    '小红有12个苹果妈妈给了5个，现在有几个？', '我的盒子里有12个，他给我5个，现在有几个？', '小红的妈妈有12个，小红给她5个，小红现在有几个？'];
  expect(open.filter((question) => givenAwaySign(question) !== null)).toEqual([]);
});
