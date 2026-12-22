// Playwright reports files relative to the journeys test directory. Only read sources from the feature map.
import { caseSteps, type Reader } from './journey-steps';
import { attachedSteps } from './journeys';

export const stepGaps = (specs: string[], json: unknown, read: Reader): string[] => {
  const attached = attachedSteps(json).map(({ file, title, name }) => ({ title, spec: 'qa/e2e/journeys/' + file, name }));
  const declared = specs.flatMap(spec => Object.entries(caseSteps(spec, read))
    .flatMap(([title, names]) => names.map(name => ({ spec, title, name }))));
  return [
    ...declared.filter(d => !attached.some(a => a.spec === d.spec && a.title === d.title && a.name === d.name))
      .map(d => `${d.spec} declared but not attached ${d.name}`),
    ...attached.filter(a => !declared.some(d => a.spec === d.spec && a.title === d.title && a.name === d.name))
      .map(a => `${a.spec} attached but not declared ${a.name}`),
  ];
};
