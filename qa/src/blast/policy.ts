import { z } from 'zod';

export const POLICY_PATH = 'qa/blast-policy.json';
const pattern = z.string().min(1).transform(value => new RegExp(value, 'u'));
const schema = z.strictObject({
  schema: z.literal(1), large: z.array(pattern).min(1), medium: z.array(pattern).min(1),
  small: z.array(pattern).min(1), tests: pattern, web: pattern, product: pattern,
  externals: z.array(z.string().min(1)),
});
export type Policy = z.output<typeof schema>;
export const parsePolicy = (bytes: string): Policy => schema.parse(JSON.parse(bytes));
