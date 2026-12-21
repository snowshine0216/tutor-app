// Pure: deep classes are proven only by named witnesses the plan cites, never by a filename or an envelope label.
import type { CheckClass } from './check-evidence';
import type { Obligation } from './check-obligations';

export const DEEP_CLASSES: readonly CheckClass[] = ['property', 'fuzz', 'model', 'replay', 'integration'];

export const isDeep = (cls: CheckClass): boolean => DEEP_CLASSES.includes(cls);

export const witnessNames = (obligations: readonly Obligation[], cls: CheckClass): string[] =>
  obligations.filter((o) => o.class === cls).flatMap((o) => o.assertions ?? []);

export const deepUnproven = (
  required: readonly CheckClass[],
  obligations: readonly Obligation[],
): CheckClass[] => required.filter((cls) => isDeep(cls) && witnessNames(obligations, cls).length === 0);

export const witnessMessage = (cls: CheckClass, capabilities: readonly string[]): string =>
  `no named ${cls} witness for ${capabilities.join(', ') || '(unknown capability)'}`;
