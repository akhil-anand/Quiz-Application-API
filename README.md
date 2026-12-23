# Quiz Application API

Publish a multiple-choice quiz, collect anonymous attempts and calculate weighted scores. The API uses NestJS 11 on Express 5, JavaScript ES modules, Node.js 24 and SQLite.

## Quick start

Run these Bash commands in the project root with Node.js 24 or later. The token grants administrator access. Keep the same shell open for the examples.

```bash
npm ci
export ADMIN_TOKEN=$(openssl rand -hex 32)
npm start &
```

Wait for the ready message. Open [Swagger UI](http://127.0.0.1:3000/docs/) or [the OpenAPI document](http://127.0.0.1:3000/openapi.json). Use **Authorize** with the raw token for admin routes. Stop the background job with `fg` and Ctrl+C. For development in the foreground use `npm run dev` or `npm run dev | npx pino-pretty`.

## Publish and play a quiz

The administrator supplies a zero-based correct option index for each question. The create response contains a quiz ID. Fetching that quiz returns public question IDs and choices.

```bash
base=http://127.0.0.1:3000/quizzes
auth="Authorization: Bearer $ADMIN_TOKEN"
created=$(curl -fsS -H "$auth" --json @- "$base" <<'JSON'
{
  "title": "Arithmetic",
  "questions": [
    {"prompt":"2 + 2?", "options":["3","4"], "correctIndex":1, "points":2},
    {"prompt":"3 + 3?", "options":["6","7"], "correctIndex":0}
  ]
}
JSON
)
id=$(printf '%s' "$created" | node -p 'JSON.parse(require("node:fs").readFileSync(0,"utf8")).id')
quiz=$(curl -fsS "$base/$id")
echo "$quiz"
```

Choose the second option for both questions. A participant only submits question IDs and choice indices. The server checks the stored answer key.

```bash
answers=$(printf '%s' "$quiz" | node -e '
  const {questions} = JSON.parse(require("node:fs").readFileSync(0,"utf8"))
  console.log(JSON.stringify({answers: questions.map(q => ({questionId:q.id, optionIndex:1}))}))
')
curl -fsS --json "$answers" "$base/$id/attempts"
```

The first choice earns two points and the second earns zero. The result is **2 out of 3 points (66.67%)** with one correct answer out of two. The percentage is rounded to two decimal places. A question defaults to one point. There are no penalties for incorrect choices.

Inspect the first page of results and close the quiz as an administrator.

```bash
curl -fsS -H "$auth" "$base/$id/attempts?page=1&limit=10"
curl -fsS -X PATCH -H "$auth" "$base/$id/close"
```

## Endpoints

| Method and path            | Access | Result                                                                    |
| -------------------------- | ------ | ------------------------------------------------------------------------- |
| POST /quizzes              | Admin  | Publish a quiz with immutable questions. Returns 201.                     |
| GET /quizzes               | Public | List open quizzes newest first.                                           |
| GET /quizzes/:id           | Public | Read prompts, choices and point values without the answer key.            |
| POST /quizzes/:id/attempts | Public | Save all answers and return a new score with status 201.                  |
| GET /quizzes/:id/attempts  | Admin  | List scored attempts newest first, including after closure.               |
| PATCH /quizzes/:id/close   | Admin  | Stop accepting attempts. Repeating this preserves the first closing time. |
| GET /health                | Public | Check SQLite read access.                                                 |

Both lists accept `page` (1–1,000,000) and `limit` (1–100). Defaults are page 1 and 20 records. Each response includes `items`, `page`, `limit`, `total` and `totalPages`. A page beyond the final result contains an empty array.

A quiz has a title up to 150 characters and 1–50 questions. Each prompt supports 500 characters, 2–6 distinct options of up to 200 characters each and 1–100 integer points. Every attempt must answer each question exactly once. Answer order does not matter. The API rejects duplicate, missing, foreign and out-of-range choices and client-supplied scores.

Invalid input returns 400, missing or incorrect admin credentials 401, unknown quizzes 404, submissions to a closed quiz 409, JSON bodies over 256 KiB 413 and excessive requests 429. A closed quiz remains readable by ID. A failed submission rolls back without adding an attempt.

## Backend flow

Edit the diagrams in [BACKEND_FLOW.md](BACKEND_FLOW.md) and run `npm run docs:generate`. CI checks the generated section for differences.

<!-- BACKEND_FLOW:START -->

### Quiz lifecycle

```mermaid
flowchart TD
  A[Client] --> B[Express logging, headers, CORS and rate limits]
  B --> C{Quiz route}
  C -->|Create, close or view attempts| D{Admin token valid?}
  D -->|No| E[401 Unauthorized]
  D -->|Yes| F[Validate input and perform admin operation]
  F --> G[(SQLite)]
  C -->|Browse| H[List open quizzes or load one by UUID]
  H --> I[Return public fields only]
  C -->|Submit| J[Validate answer payload]
  J --> K{Quiz open?}
  K -->|No| L[409 Closed]
  K -->|Yes| M{One valid choice per question?}
  M -->|No| N[400 Invalid submission]
  M -->|Yes| O[Compare choices with stored key and sum points]
  O --> P[Save attempt and answers in one transaction]
  P --> G
  P --> Q[201 Score and percentage]
```

### SQLite relationships

```mermaid
erDiagram
  QUIZZES ||--|{ QUESTIONS : contains
  QUIZZES ||--o{ ATTEMPTS : receives
  ATTEMPTS ||--|{ ANSWERS : records
  QUESTIONS ||--o{ ANSWERS : identifies
  QUIZZES {
    text id PK
    text title
    text createdAt
    text closedAt
  }
  QUESTIONS {
    text id PK
    text quizId FK
    int position
    text prompt
    text options
    int correctIndex
    int points
  }
  ATTEMPTS {
    text id PK
    text quizId FK
    int score
    int maxScore
    int correct
    int questionCount
    text submittedAt
  }
  ANSWERS {
    text attemptId PK,FK
    text questionId PK,FK
    int optionIndex
  }
```

### Scoring a submission

```mermaid
sequenceDiagram
  participant P as Participant
  participant S as Quiz service
  participant R as Repository
  participant D as SQLite
  P->>S: Submit question IDs and zero-based choice indices
  S->>R: Start attempt
  R->>D: Begin transaction and load quiz plus answer key
  R->>S: Check status and grade answers by question ID
  alt Invalid or closed
    R->>D: Roll back
    S-->>P: Error without a saved attempt
  else Valid
    S-->>R: Earned points, possible points and correct count
    R->>D: Insert attempt and answers, then commit
    R-->>S: Stored result
    S-->>P: Aggregate score with percentage
  end
```

<!-- BACKEND_FLOW:END -->

## Configuration and Docker

Use environment variables or an ignored local `.env` file. See [.env.example](.env.example). Never commit tokens or database files.

| Variable    | Purpose                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------- |
| ADMIN_TOKEN | Required. Use 32–256 random letters, digits, underscores or hyphens.                        |
| HOST        | Local address, default 127.0.0.1. The container listens internally on all interfaces.       |
| PORT        | Local or Compose host port, default 3000.                                                   |
| DB_PATH     | Local SQLite path, default quizzes.sqlite. Docker uses /data/quizzes.sqlite.                |
| CORS_ORIGIN | One exact browser origin without trailing slash. Cross-origin requests disabled by default. |
| RATE_LIMIT  | Requests per minute per IP across quiz routes, default 60.                                  |
| LOG_LEVEL   | silent, error, warn, info or debug. Defaults to info.                                       |

Stop the local server before using the same port in Docker. Compose persists the SQLite database in a named volume.

```bash
export ADMIN_TOKEN=$(openssl rand -hex 32)
docker compose up --build --wait
curl -fsS http://127.0.0.1:3000/health
docker compose down
```

This is a practice quiz service. Participants can retry and infer answers from scores. There are no individual accounts or exam controls. All administrators share one token. Use TLS, managed credentials, a trusted proxy configuration and SQLite-aware backups before public deployment. Use a single instance with persistent storage. Rate limits are process-local. Monitor disk usage and plan retention for attempts. Nest handles shutdown signals and closes SQLite.

## Checks and delivery

```bash
npm run lint
npm run format:check
npm test
npm run coverage
npm run audit:deps
```

Use `npm run lint:fix` and `npm run format` for fixes. Use `npm run test:watch` for continuous tests. Husky runs lint-staged on commit and the coverage suite on push. Coverage requires at least 90% each for lines, branches and functions for loaded files in src. The standalone server is checked separately in Docker.

[CI](.github/workflows/ci.yml) runs on every push and on pull requests to main. It disables Git hooks, checks documentation, lint, formatting, coverage and high or critical advisories, and uploads coverage.info. The [Docker workflow](.github/workflows/docker-publish.yml) verifies container health. Successful main pushes publish the tested Linux/AMD64 image to GHCR under the commit SHA and latest tags. The workflow pushes a single manifest per tag without a multi-platform index or attached attestations.

## Package installation

Run npm ci for this checkout. These Bash commands show the package choices when starting a fresh project with this configuration. The scoped glob override addresses advisories in the Swagger dependency tree. Review it when upgrading swagger-jsdoc.

```bash
npm pkg set overrides.swagger-jsdoc.glob=^15.0.10
npm install @nestjs/common@11 @nestjs/core@11 @nestjs/platform-express@11 reflect-metadata rxjs
npm install express@5 cors helmet express-rate-limit zod swagger-ui-express swagger-jsdoc pino pino-http
npm install -D eslint@10 @eslint/js@10 globals prettier eslint-config-prettier husky@9 lint-staged supertest pino-pretty
npm run prepare
```

| Libraries                         | Purpose                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------- |
| @nestjs/core, @nestjs/common      | Application lifecycle, dependency injection, controllers, guards and exceptions |
| @nestjs/platform-express, express | Nest HTTP adapter, middleware and routing                                       |
| reflect-metadata, rxjs            | Runtime metadata and observable support for Nest                                |
| cors, helmet, express-rate-limit  | Browser access policy, security headers and IP limits                           |
| zod                               | Validate configuration, quiz definitions, pagination and submissions            |
| swagger-jsdoc, swagger-ui-express | Generate OpenAPI from annotations and present Swagger UI                        |
| pino, pino-http, pino-pretty      | Structured application logs, request logs and local pretty printing             |
| eslint, @eslint/js, globals       | JavaScript checks, recommended rules and Node global names                      |
| prettier, eslint-config-prettier  | Formatting and disabling competing ESLint rules                                 |
| husky, lint-staged                | Git hooks and checks restricted to staged files on commit                       |
| supertest                         | Integration tests against the Nest HTTP server                                  |

Node provides SQLite, UUIDs, token comparison, the test runner, assertions, coverage, watch mode and environment loading. The controller invokes Nest decorators as JavaScript functions, so there is no TypeScript build step.
