import type { Check, Subject } from '@tutor/shared';

export const mathSubject = (subject: Subject, items: readonly { check?: Check }[]): Subject =>
  subject === 'english' && items.length > 0 && items.every(i => i.check?.kind === 'arith' || i.check?.kind === 'compare')
    ? 'math' : subject;
