import swaggerJsdoc from 'swagger-jsdoc'
import { fileURLToPath } from 'node:url'
const uuid = { type: 'string', format: 'uuid' }
const index = { type: 'integer', minimum: 0, maximum: 5 }
const pagination = (name, value, max) => ({
  name,
  in: 'query',
  schema: { type: 'integer', minimum: 1, maximum: max, default: value },
})
export const spec = swaggerJsdoc({
  failOnErrors: true,
  apis: [fileURLToPath(import.meta.url).replaceAll('\\', '/')],
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Quiz Application API',
      version: '1.0.0',
      description:
        'Choose one option per question. Indices start at zero. Authorize with the raw admin token for restricted routes.',
    },
    components: {
      securitySchemes: { admin: { type: 'http', scheme: 'bearer' } },
      parameters: {
        Id: { name: 'id', in: 'path', required: true, schema: uuid },
        Page: pagination('page', 1, 1000000),
        Limit: pagination('limit', 20, 100),
      },
      schemas: {
        CreateQuiz: {
          type: 'object',
          required: ['title', 'questions'],
          additionalProperties: false,
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 150 },
            questions: {
              type: 'array',
              minItems: 1,
              maxItems: 50,
              items: {
                type: 'object',
                required: ['prompt', 'options', 'correctIndex'],
                additionalProperties: false,
                properties: {
                  prompt: { type: 'string', maxLength: 500 },
                  options: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 6,
                    items: { type: 'string', maxLength: 200 },
                  },
                  correctIndex: index,
                  points: { type: 'integer', minimum: 1, maximum: 100, default: 1 },
                },
              },
            },
          },
        },
        Submission: {
          type: 'object',
          required: ['answers'],
          additionalProperties: false,
          properties: {
            answers: {
              type: 'array',
              minItems: 1,
              maxItems: 50,
              items: {
                type: 'object',
                required: ['questionId', 'optionIndex'],
                additionalProperties: false,
                properties: { questionId: uuid, optionIndex: index },
              },
            },
          },
        },
      },
    },
  },
})
/**
 * @openapi
 * /health:
 *   get:
 *     summary: Check SQLite connectivity
 *     responses:
 *       200: {description: Ready}
 * /quizzes:
 *   post:
 *     summary: Publish an immutable quiz
 *     security: [{admin: []}]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: {$ref: '#/components/schemas/CreateQuiz'}
 *           example:
 *             title: Arithmetic
 *             questions:
 *               - {prompt: '2 + 2?', options: ['3','4'], correctIndex: 1, points: 2}
 *               - {prompt: '3 + 3?', options: ['6','7'], correctIndex: 0}
 *     responses:
 *       201: {description: Quiz ID, title and timestamps}
 *       401: {description: Admin token required}
 *   get:
 *     summary: List open quizzes newest first
 *     parameters:
 *       - {$ref: '#/components/parameters/Page'}
 *       - {$ref: '#/components/parameters/Limit'}
 *     responses:
 *       200: {description: Items with page, limit, total and totalPages}
 * /quizzes/{id}:
 *   get:
 *     summary: Read questions and choices without the answer key
 *     parameters:
 *       - {$ref: '#/components/parameters/Id'}
 *     responses:
 *       200: {description: Quiz details including question UUIDs}
 *       404: {description: Unknown quiz}
 * /quizzes/{id}/close:
 *   patch:
 *     summary: Stop accepting submissions and retain history
 *     security: [{admin: []}]
 *     parameters:
 *       - {$ref: '#/components/parameters/Id'}
 *     responses:
 *       200: {description: Quiz details with closedAt}
 *       401: {description: Admin token required}
 * /quizzes/{id}/attempts:
 *   parameters:
 *     - {$ref: '#/components/parameters/Id'}
 *   post:
 *     summary: Submit all answers and calculate weighted score
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: {$ref: '#/components/schemas/Submission'}
 *     responses:
 *       201:
 *         description: Saved result
 *         content:
 *           application/json:
 *             example: {id: 'attempt UUID', quizId: 'quiz UUID', score: 2, maxScore: 3, correct: 1, questionCount: 2, percentage: 66.67, submittedAt: '2026-01-01T10:00:00Z'}
 *       400: {description: Missing, duplicate or invalid answers}
 *       409: {description: Quiz closed}
 *   get:
 *     summary: List scored attempts newest first
 *     security: [{admin: []}]
 *     parameters:
 *       - {$ref: '#/components/parameters/Page'}
 *       - {$ref: '#/components/parameters/Limit'}
 *     responses:
 *       200: {description: Paginated results}
 *       401: {description: Admin token required}
 */
