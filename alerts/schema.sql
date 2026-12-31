-- One row per followed Safe. snap: what the chain said last time. alert: news on its way to followers, sent up to follower sub_at.
CREATE TABLE IF NOT EXISTS safes (id INTEGER PRIMARY KEY, safe TEXT NOT NULL UNIQUE, snap TEXT NOT NULL, alert TEXT, open INTEGER NOT NULL DEFAULT 0, sub_at INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0, page INTEGER NOT NULL DEFAULT 0, pay_at INTEGER NOT NULL DEFAULT 0, slow INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS safes_slow ON safes (slow, id);
CREATE INDEX IF NOT EXISTS safes_open ON safes (last, id) WHERE open = 1;
-- paid: the waiting payments this chat has already heard about.
CREATE TABLE IF NOT EXISTS subs (id INTEGER PRIMARY KEY, chat INTEGER NOT NULL, safe TEXT NOT NULL, lang TEXT NOT NULL, paid TEXT NOT NULL DEFAULT '', UNIQUE (chat, safe));
CREATE INDEX IF NOT EXISTS subs_safe ON subs (safe);
-- Exit alerts that Telegram did not take yet.
CREATE TABLE IF NOT EXISTS retry (chat INTEGER NOT NULL, safe TEXT NOT NULL, alert TEXT NOT NULL, tries INTEGER NOT NULL, due INTEGER NOT NULL, born INTEGER NOT NULL, PRIMARY KEY (chat, safe)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rate (who TEXT PRIMARY KEY, day INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS runs (name TEXT PRIMARY KEY, pos INTEGER NOT NULL, ok INTEGER NOT NULL, block INTEGER NOT NULL DEFAULT 0, round INTEGER NOT NULL DEFAULT 0, mute INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
