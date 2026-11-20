import * as z from 'zod/mini'

export function summarizeIssues(error: z.core.$ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length === 0 ? issue.message : `${issue.path.join('.')} ${issue.message}`))
    .join('\n')
}

export function safeNumber(): z.ZodMiniNumber<number> {
  return z.number().check(z.gte(Number.MIN_SAFE_INTEGER), z.lte(Number.MAX_SAFE_INTEGER))
}

export function nonNegativeSafeNumber(): z.ZodMiniNumber<number> {
  return safeNumber().check(z.gte(0))
}

export function positiveSafeNumber(): z.ZodMiniNumber<number> {
  return safeNumber().check(z.gt(0))
}

export function nonNegativeCount(): z.ZodMiniNumberFormat {
  return z.int().check(z.gte(0))
}

export function positiveCount(): z.ZodMiniNumberFormat {
  return z.int().check(z.gt(0))
}
