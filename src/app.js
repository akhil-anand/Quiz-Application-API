import 'reflect-metadata'
import { Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { ExpressAdapter } from '@nestjs/platform-express'
import express from 'express'
import swagger from 'swagger-ui-express'
import { Store } from './config/database.js'
import { spec } from './docs/swagger.js'
import { ErrorFilter } from './common/errors/filter.js'
import { mountHttp } from './common/middleware/http.js'
import { quizController } from './modules/quiz/quiz.controller.js'
import { QuizService } from './modules/quiz/quiz.service.js'
import { QuizRepository } from './modules/quiz/quiz.repository.js'
export async function createApp(env) {
  class AppModule {}
  Module({
    controllers: [quizController(env.ADMIN_TOKEN)],
    providers: [
      { provide: Store, useFactory: () => new Store(env.DB_PATH) },
      { provide: QuizRepository, inject: [Store], useFactory: (db) => new QuizRepository(db) },
      {
        provide: QuizService,
        inject: [QuizRepository],
        useFactory: (repo) => new QuizService(repo),
      },
    ],
  })(AppModule)
  const server = express()
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  })
  mountHttp(server, env)
  server.use(express.json({ limit: '256kb' }))
  server.get('/health', (req, res) => {
    app.get(Store).prepare('SELECT id FROM quizzes LIMIT 1').get()
    res.json({ status: 'ok' })
  })
  server.get('/openapi.json', (req, res) => res.json(spec))
  server.use('/docs', swagger.serve, swagger.setup(spec))
  app.useGlobalFilters(new ErrorFilter())
  app.enableShutdownHooks()
  await app.init()
  return app
}
