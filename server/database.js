const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function createDatabase(databasePath) {
  const resolvedPath = path.resolve(databasePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const db = new Database(resolvedPath);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ngo_admin', 'volunteer', 'super_admin')),
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      csrf_token TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS ngo_applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      registration_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      city TEXT NOT NULL,
      document_path TEXT NOT NULL,
      document_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Rejected')),
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewer_id TEXT REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS volunteer_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      phone TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      skills_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      start_at TEXT NOT NULL,
      ngo_name TEXT NOT NULL,
      hours INTEGER NOT NULL CHECK (hours > 0),
      spots INTEGER NOT NULL CHECK (spots > 0),
      image TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Published', 'Draft', 'Cancelled')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS opportunities_owner ON opportunities(owner_user_id);
    CREATE INDEX IF NOT EXISTS opportunities_date ON opportunities(start_at);

    CREATE TABLE IF NOT EXISTS opportunity_signups (
      id TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      volunteer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE (opportunity_id, volunteer_user_id)
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, opportunity_id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      volunteer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent')),
      update_note TEXT NOT NULL DEFAULT '',
      attended_at TEXT NOT NULL,
      checkin_method TEXT NOT NULL CHECK (checkin_method IN ('manual', 'qr')),
      UNIQUE (opportunity_id, volunteer_user_id)
    );

    CREATE TABLE IF NOT EXISTS checkin_codes (
      token_hash TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS checkin_expiry ON checkin_codes(expires_at);

    CREATE TABLE IF NOT EXISTS donations (
      id TEXT PRIMARY KEY,
      ngo_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      donor_name TEXT NOT NULL,
      donor_email TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
      created_at TEXT NOT NULL
    );
  `);

  const count = db.prepare("SELECT COUNT(*) AS count FROM opportunities").get().count;
  if (count === 0) {
    const seedPath = path.join(__dirname, "..", "data", "opportunities.json");
    const seeds = JSON.parse(fs.readFileSync(seedPath, "utf8"));
    const insert = db.prepare(`
      INSERT INTO opportunities
        (id, owner_user_id, title, category, location, start_at, ngo_name, hours, spots, image, description, status, created_at)
      VALUES
        (@id, NULL, @title, @category, @location, @startAt, @ngoName, @hours, @spots, @image, @description, 'Published', @createdAt)
    `);
    const seed = db.transaction((rows) => rows.forEach((row) => insert.run({
      ...row,
      createdAt: new Date().toISOString()
    })));
    seed(seeds);
  }

  return db;
}

module.exports = { createDatabase };
