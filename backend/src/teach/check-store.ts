import { randomUUID } from 'node:crypto';
import type { GradeResult } from '../brain/grade';
import type { Prepared } from './check-prep';
import { needsTalk, publicCheck } from './check-view';

const CHECK_IDLE_MS = 24 * 60 * 60_000;

export type Check = {
  sheet: GradeResult;
  touched: number;
  readings?: string;
  marked?: Promise<MarkedCheck>;
};
export type MarkedCheck = { sheet: GradeResult; prepared: Map<number, Prepared> };

export const checkStore = () => {
  const checks = new Map<string, Check>();
  const sweep = (now = Date.now()) => {
    checks.forEach((check, id) => { if (now - check.touched >= CHECK_IDLE_MS) checks.delete(id); });
  };
  const keep = (sheet: GradeResult) => {
    sweep();
    const id = randomUUID();
    checks.set(id, { sheet, touched: Date.now() });
    return publicCheck(sheet, id, false);
  };
  const get = (id: string) => {
    sweep();
    const check = checks.get(id);
    if (check) check.touched = Date.now();
    return check;
  };
  return { keep, get };
};

export const preparedCheck = (sheet: GradeResult, schedule: (index: number, put: (result: Prepared) => void) => void): MarkedCheck => {
  const prepared = new Map<number, Prepared>();
  sheet.items.forEach((it, index) => {
    if (needsTalk(it)) schedule(index, result => prepared.set(index, result));
  });
  return { sheet, prepared };
};

export type CheckStore = ReturnType<typeof checkStore>;
