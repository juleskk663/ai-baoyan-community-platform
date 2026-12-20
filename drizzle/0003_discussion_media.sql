ALTER TABLE posts ADD COLUMN images TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE comments ADD COLUMN images TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE comments ADD COLUMN parent_id TEXT REFERENCES comments(id);
--> statement-breakpoint
ALTER TABLE comments ADD COLUMN root_id TEXT REFERENCES comments(id);
--> statement-breakpoint
CREATE TABLE comment_likes (comment_id TEXT NOT NULL REFERENCES comments(id), user_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, PRIMARY KEY(comment_id,user_id));
--> statement-breakpoint
CREATE TABLE images (id TEXT PRIMARY KEY,post_id TEXT NOT NULL REFERENCES posts(id),data TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX comments_thread ON comments(post_id,root_id,created_at);
