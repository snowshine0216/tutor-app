// An allow rule for what can fail a test: a matcher that exists, called on an expect call, or a real assert function.
// The names are those of vitest 5.1.2 (jest, chai and expectTypeOf styles), Playwright 1.66 and node:assert.
import nodeAssert from 'node:assert';
import { chain, literal, type N } from './ast';

const words = (text: string): ReadonlySet<string> => new Set(text.trim().split(/\s+/));

const MATCHERS = words(`
  toBe toBeCalled toBeCalledTimes toBeCalledWith toBeCloseTo toBeDefined toBeFalsy toBeFasterThan toBeGreaterThan
  toBeGreaterThanOrEqual toBeInstanceOf toBeLessThan toBeLessThanOrEqual toBeNaN toBeNull toBeNullable toBeOneOf toBeSlowerThan
  toBeTruthy toBeTypeOf toBeUndefined toContain toContainEqual toEqual toHaveBeenCalled toHaveBeenCalledAfter
  toHaveBeenCalledBefore toHaveBeenCalledExactlyOnceWith toHaveBeenCalledOnce toHaveBeenCalledTimes toHaveBeenCalledWith
  toHaveBeenExhausted toHaveBeenLastCalledWith toHaveBeenNthCalledWith toHaveLastResolvedWith toHaveLastReturnedWith toHaveLength
  toHaveNthResolvedWith toHaveNthReturnedWith toHaveProperty toHaveResolved toHaveResolvedTimes toHaveResolvedWith
  toHaveReturned toHaveReturnedTimes toHaveReturnedWith toMatch toMatchFileSnapshot toMatchInlineSnapshot toMatchObject
  toMatchSnapshot toReturn toReturnTimes toReturnWith toSatisfy toStrictEqual toThrow toThrowError
  toThrowErrorMatchingInlineSnapshot toThrowErrorMatchingSnapshot
  toBeAttached toBeChecked toBeDisabled toBeEditable toBeEmpty toBeEnabled toBeFocused toBeHidden toBeInViewport toBeOK
  toBeVisible toContainClass toContainText toHaveAccessibleDescription toHaveAccessibleErrorMessage toHaveAccessibleName
  toHaveAttribute toHaveCSS toHaveClass toHaveCount toHaveId toHaveJSProperty toHaveRole toHaveScreenshot toHaveText
  toHaveTitle toHaveURL toHaveValue toHaveValues toMatchAriaSnapshot toPass
  toBeAny toBeUnknown toBeNever toBeFunction toBeObject toBeArray toBeString toBeNumber toBeBoolean toBeVoid toBeSymbol
  toBeBigInt toMatchTypeOf toEqualTypeOf toBeConstructibleWith toMatchObjectType toExtend toBeCallableWith
  a an include includes contain contains containSubset equal equals eq eql eqls above gt greaterThan least gte below lt
  lessThan most lte within instanceof instanceOf property ownProperty haveOwnProperty ownPropertyDescriptor
  haveOwnPropertyDescriptor length lengthOf match matches string keys key throw throws Throw respondTo respondsTo satisfy
  satisfies closeTo approximately members oneOf change changes increase increases decrease decreases by calledWith
  calledOnceWith lastCalledWith nthCalledWith returnedWith lastReturnedWith nthReturnedWith returnedTimes callCount
  calledBefore calledAfter returned matchSnapshot`);

// What may stand between expect(...) and the matcher, besides a matcher that chains (`a`, `include`, `length`).
const LINKS = words(`
  not resolves rejects to be been is that which and has have with at of same but does still also deep nested own ordered
  any all itself iterable numeric callable withContext parameter parameters returns items guards asserts branded instance
  constructorParameters thisParameter map extract exclude pick omit`);

const CHAI_ASSERT = words(`
  ok equal strictEqual deepEqual deepStrictEqual fail include includeMembers includeDeepMembers sameMembers sameDeepMembers
  sameOrderedMembers property propertyVal deepPropertyVal nestedProperty ownInclude deepInclude lengthOf match exists
  throws Throw doesNotThrow closeTo approximately oneOf instanceOf typeOf containsAllKeys hasAllKeys hasAnyKeys containSubset
  changes increases decreases`);

export const isAssertFunction = (name: string) => CHAI_ASSERT.has(name) || /^(is|not)[A-Z]/.test(name)
  || (Object.hasOwn(nodeAssert, name) && typeof (nodeAssert as unknown as Record<string, unknown>)[name] === 'function');

export const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';
export const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
const nameOf = (member: N): string => (member.computed ? literal(member.property) : member.property.name) ?? '';

/** `isLocal` says the file declares its own function under that name at that call. */
type IsLocal = (name: string, at: N) => boolean;

const expectCall = (call: N, isLocal: IsLocal): boolean => {
  const { callee } = call;
  if (callee.type === 'Identifier') return (callee.name === 'expect' || callee.name === 'expectTypeOf') && !isLocal(callee.name, call);
  if (isCall(callee)) return chain(callee).join('.') === 'expect.configure';
  return ['expect.soft', 'expect.poll'].includes(chain(callee).join('.'));
};

const fromExpect = (object: N, isLocal: IsLocal): boolean => {
  if (isCall(object)) return expectCall(object, isLocal) || (isMember(object.callee) && fromExpect(object.callee, isLocal));
  if (!isMember(object)) return false;
  return (LINKS.has(nameOf(object)) || MATCHERS.has(nameOf(object))) && fromExpect(object.object, isLocal);
};

export const isMatcherCall = (callee: N, isLocal: IsLocal): boolean =>
  isMember(callee) && MATCHERS.has(nameOf(callee)) && fromExpect(callee.object, isLocal);
