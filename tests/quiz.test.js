import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { readEnvironment } from '../src/config/environment.js'
import { Store } from '../src/config/database.js'
import { gradeQuestions } from '../src/modules/quiz/quiz.service.js'
const token = randomBytes(32).toString('hex')
const admin = { Authorization: 'Bearer ' + token }
const settings = { ADMIN_TOKEN: token, DB_PATH: ':memory:', LOG_LEVEL: 'silent' }
const quiz = {
  title: 'Arithmetic',
  questions: [
    { prompt: '2 + 2?', options: ['3', '4'], correctIndex: 1, points: 2 },
    { prompt: '3 + 3?', options: ['6', '7'], correctIndex: 0 },
  ],
}
async function setup(t, overrides = {}) {
  const app = await createApp(readEnvironment({ ...settings, ...overrides }))
  t.after(() => app.close())
  return { api: request(app.getHttpServer()), db: app.get(Store) }
}
async function publish(api) {
  const { body } = await api.post('/quizzes').set(admin).send(quiz).expect(201)
  const path = '/quizzes/' + body.id
  const { body: detail } = await api.get(path).expect(200)
  assert.ok(!JSON.stringify([body, detail]).includes('correctIndex'))
  const answers = detail.questions.map((q, i) => ({
    questionId: q.id,
    optionIndex: quiz.questions[i].correctIndex,
  }))
  return { path, answers, detail }
}
test('configuration rejects unsafe values without exposing credentials', () => {
  for (const bad of [
    { PORT: 0 },
    { RATE_LIMIT: -1 },
    { CORS_ORIGIN: '*' },
    { ADMIN_TOKEN: 'short' },
  ])
    assert.throws(
      () => readEnvironment({ ...settings, ...bad }),
      (err) => !err.message.includes(token),
    )
  assert.throws(() => readEnvironment({}), /ADMIN_TOKEN/)
  assert.equal(readEnvironment(settings).PORT, 3000)
})
test('grading uses question IDs and weights', () => {
  const questions = quiz.questions.map((q, i) => ({ ...q, id: String(i) }))
  assert.deepEqual(
    gradeQuestions(questions, [
      { questionId: '1', optionIndex: 1 },
      { questionId: '0', optionIndex: 1 },
    ]),
    { score: 2, maxScore: 3, correct: 1 },
  )
})
test('health, OpenAPI, auth, rate limits and CORS', async (t) => {
  const origin = 'https://example.org'
  const { api } = await setup(t, { CORS_ORIGIN: origin, RATE_LIMIT: 3 })
  await api
    .get('/health')
    .set('Origin', origin)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('X-Content-Type-Options', 'nosniff')
    .expect(200, { status: 'ok' })
  await api.get('/docs/').expect(200)
  const { body } = await api.get('/openapi.json').expect(200)
  assert.ok(body.paths['/quizzes/{id}/attempts'].post)
  await api.post('/quizzes').send(quiz).expect(401)
  await api
    .patch('/quizzes/' + randomUUID() + '/close')
    .set('Authorization', 'Bearer wrong')
    .expect(401)
  await api.get('/quizzes/' + randomUUID() + '/attempts').expect(401)
  await api.get('/quizzes').expect(429)
})
test('submit, paginate history, close and retain scores', async (t) => {
  const { api, db } = await setup(t)
  const { path, answers } = await publish(api)
  const url = path + '/attempts'
  const submit = (choices) => api.post(url).send({ answers: choices }).expect(201)
  const perfect = (await submit([...answers].reverse())).body
  assert.equal(perfect.percentage, 100)
  assert.equal(perfect.correct, 2)
  const partial = (await submit([answers[0], { ...answers[1], optionIndex: 1 }])).body
  assert.equal(partial.score, 2)
  assert.equal(partial.maxScore, 3)
  assert.equal(partial.percentage, 66.67)
  const zero = (await submit(answers.map((a) => ({ ...a, optionIndex: 1 - a.optionIndex })))).body
  assert.equal(zero.percentage, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM answers').get().n, 6)
  const closed = (
    await api
      .patch(path + '/close')
      .set(admin)
      .expect(200)
  ).body
  assert.ok(closed.closedAt)
  await api
    .patch(path + '/close')
    .set(admin)
    .expect(200, closed)
  await api.post(url).send({ answers }).expect(409)
  await api.get('/quizzes').expect(200, { items: [], page: 1, limit: 20, total: 0, totalPages: 0 })
  await api
    .get(url + '?page=2&limit=1')
    .set(admin)
    .expect(200, { items: [partial], page: 2, limit: 1, total: 3, totalPages: 3 })
})
test('quiz pages are stable with equal timestamps and bounded', async (t) => {
  const { api } = await setup(t)
  const a = await publish(api)
  const b = await publish(api)
  for (const [page, id] of [
    [1, b.detail.id],
    [2, a.detail.id],
    [3, undefined],
  ]) {
    const { body } = await api.get('/quizzes').query({ page, limit: 1 }).expect(200)
    assert.equal(body.totalPages, 2)
    assert.equal(body.items[0]?.id, id)
  }
  for (const q of ['page=0', 'limit=101', 'page=1&page=2', 'other=x'])
    await api.get('/quizzes?' + q).expect(400)
  await api.get('/quizzes/bad').expect(400)
  await api.get('/quizzes/' + randomUUID()).expect(404)
})
test('reject malformed and invalid quizzes', async (t) => {
  const { api } = await setup(t)
  const post = () => api.post('/quizzes').set(admin)
  await post().type('json').send('{broken').expect(400)
  await post()
    .send({ title: 'x'.repeat(270000) })
    .expect(413)
  for (const extra of [
    { correctIndex: 2 },
    { points: 0 },
    { options: ['A', 'a '] },
    { prompt: '' },
  ]) {
    await post()
      .send({ title: 'bad', questions: [{ ...quiz.questions[0], ...extra }] })
      .expect(400)
  }
  await post()
    .send({ ...quiz, questions: [] })
    .expect(400)
})
test('foreign, repeated, incomplete and forged answers do not create attempts', async (t) => {
  const { api } = await setup(t)
  const { path, answers } = await publish(api)
  const other = await publish(api)
  for (const payload of [
    { answers, score: 99 },
    { answers: [] },
    { answers: [answers[0]] },
    { answers: [answers[0], answers[0]] },
    { answers: other.answers },
    { answers: [answers[0], { ...answers[1], optionIndex: 2 }] },
  ]) {
    await api
      .post(path + '/attempts')
      .send(payload)
      .expect(400)
  }
  const { body } = await api
    .get(path + '/attempts')
    .set(admin)
    .expect(200)
  assert.equal(body.total, 0)
})
test('answer insert failure rolls back the score and hides SQL details', async (t) => {
  const { api, db } = await setup(t)
  const { path, answers } = await publish(api)
  db.exec(
    "CREATE TRIGGER reject_answer BEFORE INSERT ON answers BEGIN SELECT RAISE(ABORT,'internal'); END",
  )
  await api
    .post(path + '/attempts')
    .send({ answers })
    .expect(500, { error: 'Internal server error' })
  assert.equal(db.prepare('SELECT count(*) AS n FROM attempts').get().n, 0)
})
test('quizzes persist when SQLite is reopened', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-check-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = readEnvironment({ ...settings, DB_PATH: join(dir, 'test.sqlite') })
  const app = await createApp(env)
  let saved
  try {
    saved = await publish(request(app.getHttpServer()))
  } finally {
    await app.close()
  }
  const reopened = await createApp(env)
  try {
    await request(reopened.getHttpServer()).get(saved.path).expect(200, saved.detail)
  } finally {
    await reopened.close()
  }
})
