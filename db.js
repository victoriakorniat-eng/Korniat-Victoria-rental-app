const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || 'rental.db');
db.pragma('foreign_keys = ON');

// LIKE у SQLite нечутливий до регістру лише для латиниці, тому для кирилиці
// реєструємо власну функцію переведення в нижній регістр
db.function('lower_u', { deterministic: true }, (s) =>
  typeof s === 'string' ? s.toLowerCase() : s
);

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client'
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  designer TEXT,
  category TEXT,
  size TEXT,
  description TEXT,
  price_per_day REAL NOT NULL,
  deposit REAL DEFAULT 0,
  image_url TEXT,
  color TEXT,
  occasions TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rentals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  total_price REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'created'
);

-- Вибране: пара (користувач, товар) може бути лише одна;
-- при видаленні товару або користувача записи зникають автоматично
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, item_id)
);
`);

// Міграція для баз, створених до появи кольору й подій
const itemCols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
if (!itemCols.includes('color')) db.exec('ALTER TABLE items ADD COLUMN color TEXT');
if (!itemCols.includes('occasions')) {
  db.exec("ALTER TABLE items ADD COLUMN occasions TEXT NOT NULL DEFAULT ''");
}

module.exports = db;