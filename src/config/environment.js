import { z } from 'zod'
const schema = z.object({
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_PATH: z.string().trim().min(1).default('quizzes.sqlite'),
  RATE_LIMIT: z.coerce.number().int().min(1).max(10000).default(60),
  LOG_LEVEL: z.enum(['silent', 'debug', 'info', 'warn', 'error']).default('info'),
  CORS_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .refine((value) => new URL(value).origin === value)
    .optional(),
  ADMIN_TOKEN: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
})
export function readEnvironment(env = process.env) {
  const result = schema.safeParse(env)
  if (!result.success)
    throw Error(
      'Invalid or missing configuration: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    )
  return result.data
}
