import { randomUUID } from 'node:crypto'
import { NotFoundException } from '@nestjs/common'

function paginate(db, table, quizId, { page, limit }) {
  // Both table names and predicates are fixed by the repository.
  const attempts = table === 'attempts'
  const source = attempts ? 'attempts WHERE quizId=?' : 'quizzes WHERE closedAt IS NULL'
  const params = attempts ? [quizId] : []
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM ' + source).get(...params)
  const items = db
    .prepare('SELECT * FROM ' + source + ' ORDER BY rowid DESC LIMIT ? OFFSET ?')
    .all(...params, limit, (page - 1) * limit)
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) }
}

export class QuizRepository {
  constructor(db) {
    this.db = db
  }
  create({ title, questions }) {
    return this.db.transaction(() => {
      const id = randomUUID()
      this.db
        .prepare('INSERT INTO quizzes(id,title,createdAt) VALUES(?,?,?)')
        .run(id, title, new Date().toISOString())
      const insert = this.db.prepare(
        'INSERT INTO questions(id,quizId,position,prompt,options,correctIndex,points) VALUES(?,?,?,?,?,?,?)',
      )
      questions.forEach((q, i) =>
        insert.run(
          randomUUID(),
          id,
          i,
          q.prompt,
          JSON.stringify(q.options),
          q.correctIndex,
          q.points,
        ),
      )
      return this.find(id)
    })
  }
  find(id) {
    const row = this.db.prepare('SELECT * FROM quizzes WHERE id=?').get(id)
    if (!row) throw new NotFoundException('Quiz not found')
    return row
  }
  questions(id) {
    return this.db
      .prepare(
        'SELECT id,prompt,options,points,correctIndex FROM questions WHERE quizId=? ORDER BY position',
      )
      .all(id)
      .map((row) => ({ ...row, options: JSON.parse(row.options) }))
  }
  list(page) {
    return paginate(this.db, 'quizzes', null, page)
  }
  close(id) {
    this.find(id)
    return this.db
      .prepare('UPDATE quizzes SET closedAt=coalesce(closedAt,?) WHERE id=? RETURNING *')
      .get(new Date().toISOString(), id)
  }
  attempts(id, page) {
    this.find(id)
    return paginate(this.db, 'attempts', id, page)
  }
  record(quizId, answers, grade) {
    return this.db.transaction(() => {
      const quiz = this.find(quizId)
      const result = grade(quiz, this.questions(quizId))
      const id = randomUUID()
      const row = this.db
        .prepare(
          'INSERT INTO attempts(id,quizId,score,maxScore,correct,questionCount,submittedAt) VALUES(?,?,?,?,?,?,?) RETURNING *',
        )
        .get(
          id,
          quizId,
          result.score,
          result.maxScore,
          result.correct,
          answers.length,
          new Date().toISOString(),
        )
      const insert = this.db.prepare(
        'INSERT INTO answers(attemptId,questionId,optionIndex) VALUES(?,?,?)',
      )
      for (const a of answers) insert.run(id, a.questionId, a.optionIndex)
      return row
    })
  }
}
