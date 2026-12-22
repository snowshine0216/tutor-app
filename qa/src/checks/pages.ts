// C4 (R1, D13): a page component called as a function runs its hooks inside the caller, so state breaks on tab switches.
import { isTest, matchLines, type Check } from './types';

// Any no-argument call of a component-named value or a PAGES-style entry (Page(), PAGES[path](), Page?.(), Page!()),
// wherever it is: T56 found the pageFor revert written inside the helper passed when only element={…} was searched
// (T56b). A member call (views.Render()) is a method, and the built-in globals are not pages (T57 C4-2, C4-3, X4-9).
const GLOBALS = 'Symbol|Date|Error|TypeError|RangeError|Object|Array|String|Number|Boolean|BigInt|Map|Set|WeakMap|WeakSet|Promise|RegExp|Function|URLSearchParams|AbortController';
// Pages.Check is a component reference just like PAGES[path]. Ordinary object methods remain outside C4.
const PAGE = String.raw`(?:Pages\.)?[A-Z]\w*(?:\[[^\]]*\])?`;
const TARGET = String.raw`(?:${PAGE}|\(\s*${PAGE}\s*\))`;
const CALLED_COMPONENT = new RegExp(String.raw`(?<![\w.$])(?<!new\s+)(?!(?:${GLOBALS})\s*\()${TARGET}\s*(?:\?\.|!)?\(\s*\)`);

export const pageCallCheck: Check = {
  id: 'C4', guards: ['R1.1'],
  title: 'Pages render as components, never as function calls',
  run: (files) => files.filter((f) => f.path.startsWith('web/src/') && f.path.endsWith('.tsx') && !isTest(f.path))
    .flatMap((f) => matchLines('C4', f, CALLED_COMPONENT,
      'render the page as a component (<Page />, see pageFor in web/src/App.tsx), never call it as a function')),
};
