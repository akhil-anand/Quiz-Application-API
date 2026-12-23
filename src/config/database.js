import { DatabaseSync } from 'node:sqlite'
export class Store extends DatabaseSync {
  constructor(path) {
    super(path)
    this.exec(`
 PRAGMA foreign_keys=ON;
 PRAGMA busy_timeout=3000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS quizzes(
 id TEXT PRIMARY KEY, title TEXT NOT NULL, createdAt TEXT NOT NULL, closedAt TEXT
 ) STRICT;
 CREATE TABLE IF NOT EXISTS questions(
 id TEXT PRIMARY KEY, quizId TEXT NOT NULL REFERENCES quizzes(id),
 position INTEGER NOT NULL, prompt TEXT NOT NULL, options TEXT NOT NULL CHECK(json_valid(options)),
 correctIndex INTEGER NOT NULL CHECK(correctIndex>=0 AND correctIndex<json_array_length(options)),
 points INTEGER NOT NULL CHECK(points BETWEEN 1 AND 100),
 UNIQUE(quizId,position)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS attempts(
 id TEXT PRIMARY KEY,quizId TEXT NOT NULL REFERENCES quizzes(id),
 score INTEGER NOT NULL,maxScore INTEGER NOT NULL CHECK(maxScore>0),
 correct INTEGER NOT NULL,questionCount INTEGER NOT NULL,submittedAt TEXT NOT NULL,
 CHECK(score BETWEEN 0 AND maxScore)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS quiz_attempts ON attempts(quizId);
 CREATE TABLE IF NOT EXISTS answers(
 attemptId TEXT NOT NULL REFERENCES attempts(id),
 questionId TEXT NOT NULL REFERENCES questions(id),
 optionIndex INTEGER NOT NULL,PRIMARY KEY(attemptId,questionId)
 ) WITHOUT ROWID;
 `)
  }
  transaction(work) {
    this.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.exec('COMMIT')
      return result
    } catch (err) {
      this.exec('ROLLBACK')
      throw err
    }
  }
  onModuleDestroy() {
    this.close()
  }
}
