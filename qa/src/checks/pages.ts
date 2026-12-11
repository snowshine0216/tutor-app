// C4 (R1, D13): a page component called as a function runs its hooks inside the caller, so state breaks on tab switches.
import { isTest, matchLines, type Check } from './types';

const CALLED_COMPONENT = /element=\{[^}]*(\b[A-Z]\w*|\])\(\)|\{\s*[A-Z]\w*\(\s*\)\s*\}/;

export const pageCallCheck: Check = {
  id: 'C4',
  title: 'Pages render as components, never as function calls',
  run: (files) => files.filter((f) => f.path.startsWith('web/src/') && f.path.endsWith('.tsx') && !isTest(f.path))
    .flatMap((f) => matchLines('C4', f, CALLED_COMPONENT,
      'render the page as a component (<Page />, see pageFor in web/src/App.tsx), never call it as a function')),
};
