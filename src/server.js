import pino from 'pino'
import { createApp } from './app.js'
import { readEnvironment } from './config/environment.js'
const env = readEnvironment()
const app = await createApp(env)
await app.listen(env.PORT, env.HOST)
pino({ level: env.LOG_LEVEL }).info({ host: env.HOST, port: env.PORT }, 'Quiz API ready')
