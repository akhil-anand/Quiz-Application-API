import { Catch, HttpException } from '@nestjs/common'
export class ErrorFilter {
  catch(error, host) {
    const http = host.switchToHttp()
    const response = http.getResponse()
    if (error instanceof HttpException) {
      const body = error.getResponse()
      return response.status(error.getStatus()).json({ error: body.message ?? error.message })
    }
    if (error.status === 413) return response.status(413).json({ error: 'Body too large' })
    http.getRequest().log.error({ type: error.name }, 'Unexpected failure')
    response.status(500).json({ error: 'Internal server error' })
  }
}
Catch()(ErrorFilter)
