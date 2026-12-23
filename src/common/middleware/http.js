import { randomUUID, createHash, timingSafeEqual } from 'node:crypto'
import { UnauthorizedException } from '@nestjs/common'
import helmet from 'helmet'
import cors from 'cors'
import pinoHttp from 'pino-http'
import { rateLimit } from 'express-rate-limit'
const digest = (value) => createHash('sha256').update(value).digest()
export class AdminGuard {
  constructor(token) {
    this.expected = digest(token)
  }
  canActivate(context) {
    const http = context.switchToHttp()
    const token = http.getRequest().headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token || !timingSafeEqual(digest(token), this.expected)) {
      http.getResponse().set('WWW-Authenticate', 'Bearer')
      throw new UnauthorizedException()
    }
    return true
  }
}
export function mountHttp(app, env) {
  app.disable('x-powered-by')
  app.disable('etag')
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }))
  app.use(
    pinoHttp({
      level: env.LOG_LEVEL,
      genReqId: () => randomUUID(),
      serializers: {
        req: (r) => ({ id: r.id, method: r.method }),
        res: (r) => ({ status: r.statusCode }),
      },
    }),
  )
  app.use(cors({ origin: env.CORS_ORIGIN ?? false }))
  app.use(
    '/quizzes',
    rateLimit({
      windowMs: 60000,
      limit: env.RATE_LIMIT,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many requests' },
    }),
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      next()
    },
  )
}
