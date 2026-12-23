import { BadRequestException, ConflictException } from '@nestjs/common'
import {
  validate,
  defaultPoints,
  idSchema,
  quizSchema,
  pageSchema,
  attemptSchema,
} from '../../common/utils/validation.js'

export function gradeQuestions(questions, answers) {
  const selected = new Map(answers.map((a) => [a.questionId, a.optionIndex]))
  if (selected.size !== answers.length || answers.length !== questions.length)
    throw new BadRequestException('Answer each question exactly once')
  let score = 0,
    correct = 0,
    maxScore = 0
  for (const question of questions) {
    const choice = selected.get(question.id)
    if (choice === undefined || choice >= question.options.length)
      throw new BadRequestException('Unknown question or choice')
    const points = question.points ?? defaultPoints
    maxScore += points
    if (choice === question.correctIndex) {
      score += points
      correct++
    }
  }
  return { score, maxScore, correct }
}
const withPercentage = (row) => ({
  ...row,
  percentage: Math.round((10000 * row.score) / row.maxScore) / 100,
})
export class QuizService {
  constructor(repo) {
    this.repo = repo
  }
  create(body) {
    return this.repo.create(validate(quizSchema, body))
  }
  list(query) {
    return this.repo.list(validate(pageSchema, query))
  }
  get(id) {
    const quiz = this.repo.find(validate(idSchema, id))
    const questions = this.repo
      .questions(id)
      .map(({ id, prompt, options, points }) => ({ id, prompt, options, points }))
    return { ...quiz, questions }
  }
  close(id) {
    return this.repo.close(validate(idSchema, id))
  }
  submit(id, body) {
    const { answers } = validate(attemptSchema, body)
    const row = this.repo.record(validate(idSchema, id), answers, (quiz, questions) => {
      if (quiz.closedAt) throw new ConflictException('Quiz is closed')
      return gradeQuestions(questions, answers)
    })
    return withPercentage(row)
  }
  attempts(id, query) {
    const page = this.repo.attempts(validate(idSchema, id), validate(pageSchema, query))
    return { ...page, items: page.items.map(withPercentage) }
  }
}
