CREATE TABLE ai_sessions (user_id TEXT PRIMARY KEY REFERENCES users(id), conversation_id TEXT NOT NULL DEFAULT '', busy_until INTEGER NOT NULL DEFAULT 0);
