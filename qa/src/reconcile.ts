// Playwright reports files relative to the journeys test directory. Only read sources from the feature map.
import { declaredSteps, type Reader } from './journey-steps';
import { attachedSteps } from './journeys';

export const stepGaps = (specs: string[], json: unknown, read: Reader): string[] => {
  const attached = attachedSteps(json).map(({ file, name }) => ({ spec: 'qa/e2e/journeys/' + file, name }));
  const declared = specs.flatMap(spec => declaredSteps(spec, read).map(name => ({ spec, name })));
  return [
    ...declared.filter(d => !attached.some(a => a.spec === d.spec && a.name === d.name))
      .map(d => `${d.spec} declared but not attached ${d.name}`),
    ...attached.filter(a => !declared.some(d => a.spec === d.spec && a.name === d.name))
      .map(a => `${a.spec} attached but not declared ${a.name}`),
  ];
};
