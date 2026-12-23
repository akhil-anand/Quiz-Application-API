# Quiz Application API

Create a multiple-choice quiz, play it in your browser and see how each answer affects your score. Participants can play without an account. Admins can publish quizzes, review attempts and close submissions.

[Quick start](#quick-start) · [Play your first quiz](#play-your-first-quiz) · [API reference](#api-reference) · [Troubleshooting](#troubleshooting) · [Backend flow](#backend-flow) · [Docker](#docker)

## Quick start

You'll need **Node.js 24 or later** and npm. Run the commands from the `Quiz-Application-API` folder in Git Bash or PowerShell. The app creates its SQLite database on first use.

**Already set up?** If you've installed the dependencies and your `.env` contains `ADMIN_TOKEN`, run `npm run dev` and open [Swagger UI](http://127.0.0.1:3000/docs/).

### First run

1. Install the dependencies from the lockfile.

   ```bash
   npm ci
   ```

2. If you don't have a `.env` file, generate one with a private admin token. This command refuses to overwrite an existing file.

   ```bash
   node -e "require('node:fs').writeFileSync('.env', 'ADMIN_TOKEN=' + require('node:crypto').randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
   ```

3. Start the server. Leave this terminal open while you use the API. Press **Ctrl+C** to stop it.

   ```bash
   npm run dev
   ```

Open [the health check](http://127.0.0.1:3000/health). If you see `{"status":"ok"}`, you're ready to play.

## Play your first quiz

Use [Swagger UI](http://127.0.0.1:3000/docs/) for this walkthrough. For each request, expand the endpoint, click **Try it out**, fill in the fields and click **Execute**.

### 1. Publish the sample quiz

Open your local `.env` and copy only the value after `ADMIN_TOKEN=`. In Swagger, click **Authorize**, paste the value and click **Authorize** again. Swagger adds the `Bearer` prefix for you.

Run **POST /quizzes** with the prefilled **Arithmetic** example. Look for **201** and copy the `id` from the response. This is the **quiz ID**.

### 2. Get the questions

Run **GET /quizzes/{id}** with the quiz ID. Each item in `questions` has its own **question ID**. Copy both IDs in order. Players see the choices and points, while the server keeps the answer key private.

### 3. Submit your answers

Run **POST /quizzes/{id}/attempts** with the quiz ID in the path. Replace the two placeholders below with the question IDs from step 2.

```json
{
  "answers": [
    { "questionId": "FIRST_QUESTION_ID", "optionIndex": 1 },
    { "questionId": "SECOND_QUESTION_ID", "optionIndex": 1 }
  ]
}
```

**Choices start at zero.** An `optionIndex` of `1` selects the second option for both questions.

| Question | Your answer | Correct answer | Points earned |
| -------- | ----------- | -------------- | ------------- |
| 2 + 2    | 4           | 4              | 2 of 2        |
| 3 + 3    | 7           | 6              | 0 of 1        |

You answered **1 of 2** questions correctly and earned **2 of 3 points (66.67%)**. The API divides points earned by points available and rounds the percentage to two decimal places. Questions default to one point. Wrong answers earn zero.

Try changing the second `optionIndex` to `0` and submit again. You should get **100%**.

### 4. Review and close

Run **GET /quizzes/{id}/attempts** to see the newest result first. When you're done, use **PATCH /quizzes/{id}/close**. Closing is permanent. The quiz disappears from the open list, and its questions and history remain available by ID.

<details>
<summary>Prefer curl? Run the same example in Git Bash</summary>

Open a second terminal in the project folder. This example reads your local token, publishes a new quiz and submits one attempt. It requires curl with `--json` support.

```bash
ADMIN_TOKEN=$(node --env-file=.env -p 'process.env.ADMIN_TOKEN')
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

```bash
answers=$(printf '%s' "$quiz" | node -e '
  const {questions} = JSON.parse(require("node:fs").readFileSync(0,"utf8"))
  console.log(JSON.stringify({answers: questions.map(q => ({questionId:q.id, optionIndex:1}))}))
')
curl -fsS --json "$answers" "$base/$id/attempts"
```

Inspect the first page of results and close the quiz as an administrator.

```bash
curl -fsS -H "$auth" "$base/$id/attempts?page=1&limit=10"
curl -fsS -X PATCH -H "$auth" "$base/$id/close"
```

</details>

## API reference

Base URL `http://127.0.0.1:3000` · [Swagger UI](http://127.0.0.1:3000/docs/) · [OpenAPI JSON](http://127.0.0.1:3000/openapi.json)

| Method and path            | Access | Result                                                                    |
| -------------------------- | ------ | ------------------------------------------------------------------------- |
| POST /quizzes              | Admin  | Publish a quiz. Questions are fixed once published.                       |
| GET /quizzes               | Public | List open quizzes newest first.                                           |
| GET /quizzes/:id           | Public | Read prompts, choices and point values without the answer key.            |
| POST /quizzes/:id/attempts | Public | Save all answers and return a new score with status 201.                  |
| GET /quizzes/:id/attempts  | Admin  | List scored attempts newest first, including after closure.               |
| PATCH /quizzes/:id/close   | Admin  | Stop accepting attempts. Repeating this preserves the first closing time. |
| GET /health                | Public | Check SQLite read access.                                                 |

### Pagination

Try [GET /quizzes?page=1&limit=10](http://127.0.0.1:3000/quizzes?page=1&limit=10) to see up to ten open quizzes. Both list endpoints return `items`, `page`, `limit`, `total` and `totalPages`. A page past the end returns an empty `items` array.

| Parameter | Default | Allowed range |
| --------- | ------- | ------------- |
| `page`    | 1       | 1–1,000,000   |
| `limit`   | 20      | 1–100         |

### Quiz rules

- Give the quiz a title of up to 150 characters and include 1–50 questions.
- Each question accepts a prompt of up to 500 characters and 2–6 distinct options of up to 200 characters each.
- Assign 1–100 whole points per question. Both `correctIndex` and `optionIndex` start at zero.
- Answer every question exactly once, in any order. Let the server calculate the score. Failed submissions leave no saved attempt.

## Troubleshooting

| What you see                                    | What to check                                                                                                                                   |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid or missing configuration: ADMIN_TOKEN` | Check that `.env` is beside `package.json`. If the file already exists, add the missing token using the instructions below. Restart the server. |
| `EADDRINUSE`                                    | Another app is using port 3000. Set `PORT=3001` in `.env`, restart and open [Swagger on port 3001](http://127.0.0.1:3001/docs/).                |
| 400 Bad Request                                 | Check that you replaced both question IDs, used valid choice indices and omitted any score fields.                                              |
| 401 Unauthorized                                | Authorize again with the token from the running server. An exported shell variable takes precedence over `.env`.                                |
| 404 Quiz not found                              | Use the quiz ID from the create response in the URL.                                                                                            |
| 409 Quiz closed                                 | Choose an open quiz or publish a new one.                                                                                                       |
| 413 Payload too large                           | Keep the JSON body within 256 KiB.                                                                                                              |
| 429 Too many requests                           | Wait for the one-minute rate limit window to reset.                                                                                             |

If your existing `.env` needs a token, run the following command locally. Copy the output into `.env` as `ADMIN_TOKEN=<value>`. Keep the token private.

```bash
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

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

## Configuration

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

## Docker

Stop the local server before using the same port in Docker. Compose reads `ADMIN_TOKEN` from your local `.env` file and persists the SQLite database in a named volume.

```bash
docker compose up --build --wait
curl -fsS http://127.0.0.1:3000/health
docker compose down
```

### Before deploying

This is a practice quiz service. Participants can retry and infer answers from scores. There are no individual accounts or exam controls. All administrators share one token. Use TLS, managed credentials, a trusted proxy configuration and SQLite-aware backups before public deployment. Use a single instance with persistent storage. Rate limits are process-local. Monitor disk usage and plan retention for attempts. Nest handles shutdown signals and closes SQLite.

## Development and CI

```bash
npm run lint
npm run format:check
npm test
npm run coverage
npm run audit:deps
```

Use `npm run lint:fix` and `npm run format` for fixes. Use `npm run test:watch` for continuous tests. Husky runs lint-staged on commit and the coverage suite on push. Coverage requires at least 90% each for lines, branches and functions for loaded files in src. The standalone server is checked separately in Docker.

[CI](.github/workflows/ci.yml) runs on every push and on pull requests to main. It disables Git hooks, checks documentation, lint, formatting, coverage and high or critical advisories, and uploads coverage.info. The [Docker workflow](.github/workflows/docker-publish.yml) verifies container health. Successful main pushes publish the tested Linux/AMD64 image to GHCR under the commit SHA and latest tags. The workflow pushes a single manifest per tag without a multi-platform index or attached attestations.

## Tech stack

Built with NestJS 11, Express 5, JavaScript ES modules and SQLite.

<details>
<summary>Library guide and installation commands for a new project</summary>

Run `npm ci` for this checkout. These Bash commands show the package choices when starting a fresh project with this configuration. The scoped glob override addresses advisories in the Swagger dependency tree. Review it when upgrading swagger-jsdoc.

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

</details>
