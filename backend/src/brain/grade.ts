import { verifyItem, type GradedItem } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { gradePrompt, regradePrompt, type GradeSubject, type RegradeInput } from './prompts';
import { parseGrade, parseRegrade, type RegradeResult } from './parse';
import type { ImageInput } from './types';

export type GradeResult = {
  worksheetId: string; subject: 'math' | 'english'; title: string; items: GradedItem[]; model: string;
};

export const gradePhoto = async (
  d: BrainDeps, input: { image: ImageInput; subject: GradeSubject; purpose?: string; worksheetId?: string },
): Promise<GradeResult> => {
  const worksheetId = input.worksheetId ?? newId();
  const reply = await callAndParse(d, { prompt: gradePrompt(input.subject), images: [input.image] }, parseGrade,
    { purpose: input.purpose ?? 'grade', ref: worksheetId });
  if (!reply.items.length) throw new FriendlyError('no_items', 'No questions found in the photo');
  return { worksheetId, subject: reply.subject, title: reply.title, items: reply.items.map(verifyItem), model: d.provider.model };
};

export const regrade = (d: BrainDeps, input: { items: RegradeInput[]; worksheetId: string }): Promise<RegradeResult[]> =>
  callAndParse(d, { prompt: regradePrompt(input.items) }, parseRegrade, { purpose: 'regrade', ref: input.worksheetId });
