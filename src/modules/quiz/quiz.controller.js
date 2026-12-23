import { Controller, Inject, Body, Query, Param, Get, Post, Patch, UseGuards } from '@nestjs/common'
import { QuizService } from './quiz.service.js'
import { AdminGuard } from '../../common/middleware/http.js'

// Decorator functions keep the module executable as native JavaScript.
export function quizController(token) {
  class QuizController {
    constructor(service) {
      this.service = service
    }
    create(body) {
      return this.service.create(body)
    }
    list(query) {
      return this.service.list(query)
    }
    get(id) {
      return this.service.get(id)
    }
    close(id) {
      return this.service.close(id)
    }
    submit(id, body) {
      return this.service.submit(id, body)
    }
    attempts(id, query) {
      return this.service.attempts(id, query)
    }
  }
  Controller('quizzes')(QuizController)
  Inject(QuizService)(QuizController, undefined, 0)
  const proto = QuizController.prototype
  function route(method, handler, ...params) {
    method(proto, handler, Object.getOwnPropertyDescriptor(proto, handler))
    params.forEach((param, index) => param(proto, handler, index))
  }
  route(Post(), 'create', Body())
  route(Get(), 'list', Query())
  route(Get(':id'), 'get', Param('id'))
  route(Patch(':id/close'), 'close', Param('id'))
  route(Post(':id/attempts'), 'submit', Param('id'), Body())
  route(Get(':id/attempts'), 'attempts', Param('id'), Query())
  const admin = UseGuards(new AdminGuard(token))
  for (const name of ['create', 'close', 'attempts'])
    admin(proto, name, Object.getOwnPropertyDescriptor(proto, name))
  return QuizController
}
