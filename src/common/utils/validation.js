import { BadRequestException } from '@nestjs/common'
import { z } from 'zod'
const text = (max) => z.string().trim().min(1).max(max)
export const idSchema = z.uuidv4()
const index = z.number().int().min(0).max(5)
export const defaultPoints = 1
const question = z
  .strictObject({
    prompt: text(500),
    options: z
      .array(text(200))
      .min(2)
      .max(6)
      .refine(
        (items) => new Set(items.map((v) => v.normalize().toLowerCase())).size === items.length,
        'Options must be distinct',
      ),
    correctIndex: index,
    points: z.number().int().min(1).max(100).default(defaultPoints),
  })
  .refine((q) => q.correctIndex < q.options.length, 'Correct index outside options')
export const quizSchema = z.strictObject({
  title: text(150),
  questions: z.array(question).min(1).max(50),
})
export const attemptSchema = z.strictObject({
  answers: z
    .array(z.strictObject({ questionId: idSchema, optionIndex: index }))
    .min(1)
    .max(50),
})
const positive = (max) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .pipe(z.coerce.number().int().max(max))
export const pageSchema = z.strictObject({
  page: positive(1000000).default(1),
  limit: positive(100).default(20),
})
export function validate(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success)
    throw new BadRequestException(
      result.error.issues.map((issue) => issue.path.join('.') + ' ' + issue.message),
    )
  return result.data
}
