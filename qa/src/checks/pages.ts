// C4 (R1, D13): a page component called as a function runs its hooks inside the caller, so state breaks on tab switches.
import { isTest, matchLines, type Check } from './types';

// Any no-argument call of a component-named value or a PAGES-style entry (Page(), PAGES[path](), Page?.()), wherever
// it is: T56 found the pageFor revert written inside the helper passed when only element={…} was searched (T56b).
const CALLED_NAME = /(?<![\w.$])(?<!new\s+)[A-Z]\w*(?:\[[^\]]*\])?\s*(?:\?\.)?\(\s*\)/;
const CALLED_COMPONENT = new RegExp(`element=\\{[^}]*(\\b[A-Z]\\w*|\\])\\(\\)|${CALLED_NAME.source}`);

export const pageCallCheck: Check = {
  id: 'C4',
  title: 'Pages render as components, never as function calls',
  run: (files) => files.filter((f) => f.path.startsWith('web/src/') && f.path.endsWith('.tsx') && !isTest(f.path))
    .flatMap((f) => matchLines('C4', f, CALLED_COMPONENT,
      'render the page as a component (<Page />, see pageFor in web/src/App.tsx), never call it as a function')),
};
