# Quiz API internals

[server.js](src/server.js) validates settings and starts the [Nest application](src/app.js) on Express. Startup enables SQLite foreign keys and creates missing tables. Shutdown closes the connection.

## Quiz lifecycle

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

The [controller](src/modules/quiz/quiz.controller.js) maps HTTP requests to the [service](src/modules/quiz/quiz.service.js). Public responses explicitly select question fields. The answer key is used only on the server. A nonexistent quiz returns 404.

## SQLite relationships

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

Questions store ordered choices as a JSON array. The composite key prevents multiple selections for the same question in one attempt. Each quiz has a fixed question set. Closing a quiz keeps its scoring history intact.

## Scoring a submission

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

The [repository](src/modules/quiz/quiz.repository.js) uses bound values for quiz IDs, answers and pagination. It orders pages by descending insertion order. The service computes the percentage from stored points on submission and on reads.
