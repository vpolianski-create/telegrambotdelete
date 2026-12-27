import { z } from 'zod';
export const LIMIT = 5;
export const record = z.strictObject({
  v: z.literal(1), salt: z.string().length(24), verifier: z.string().length(44),
  changed: z.boolean(), failures: z.number().int().min(0).max(LIMIT - 1),
  until: z.number().int().nonnegative(),
});
