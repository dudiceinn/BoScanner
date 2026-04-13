const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')

// DB file in server/data/
const dataDir = path.join(__dirname, 'data')
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })

const db = Database(path.join(dataDir, 'bo-scanner.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

// ── Schema ──────────────────────────────────────────────────────────────
db.exec(`
CREATE TABLE IF NOT EXISTS companies (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  is_mother  INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bo_company_map (
  dbf_sup_code  TEXT PRIMARY KEY,
  dbf_sup_desc  TEXT,
  company_id    INTEGER,
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS bo_batches (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  selected_company_id INTEGER,
  selected_sup_code   TEXT,
  selected_sup_desc   TEXT,
  bo_date             TEXT,
  bo_number           TEXT,
  status              TEXT DEFAULT 'pending',
  total_amount        REAL DEFAULT 0,
  item_count          INTEGER DEFAULT 0,
  voucher_ref         TEXT,
  deducted_at         TEXT,
  created_at          TEXT DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (selected_company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS bo_batch_items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id          INTEGER NOT NULL,
  barcode           TEXT NOT NULL,
  prod_desc         TEXT,
  qty               INTEGER DEFAULT 1,
  sell_price        REAL DEFAULT 0,
  line_total        REAL DEFAULT 0,
  sup_code          TEXT,
  mapped_company_id INTEGER,
  is_mismatched     INTEGER DEFAULT 0,
  FOREIGN KEY (batch_id) REFERENCES bo_batches(id) ON DELETE CASCADE,
  FOREIGN KEY (mapped_company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`)

// ── Seed companies (mirror of ChequeMate) ───────────────────────────────
try {
  const count = db.prepare('SELECT COUNT(*) as c FROM companies').get()
  if (count.c === 0) {
    const seed = db.prepare('INSERT INTO companies (id, code, name, is_mother, sort_order) VALUES (?, ?, ?, ?, ?)')
    seed.run(1, 'REBISCO', 'REBISCO', 1, 1)
    seed.run(2, 'JBC', 'JBC FOOD CORP.', 0, 2)
    seed.run(3, 'SPI', 'SPI CORPORATION', 0, 3)
    seed.run(4, 'MULTIRICH', 'MULTIRICH FOODS CORP.', 0, 4)
    seed.run(5, 'SUNCREST', 'SUNCREST FOODS INC.', 0, 5)
  }
} catch {}

// ── Seed company map ────────────────────────────────────────────────────
try {
  const mapCount = db.prepare('SELECT COUNT(*) as c FROM bo_company_map').get()
  if (mapCount.c === 0) {
    const seed = db.prepare('INSERT OR IGNORE INTO bo_company_map (dbf_sup_code, dbf_sup_desc, company_id) VALUES (?, ?, ?)')
    seed.run('13', 'REBISCO', 1)
    seed.run('97', 'JBC FOOD CORP.', 2)
    seed.run('95', 'SPI CORPORATION', 3)
    seed.run('98', 'MULTIRICH FOODS CORP.', 4)
    seed.run('96', 'SUNCREST FOODS INC.', 5)
  }
} catch {}

// ── Migrations ──────────────────────────────────────────────────────────
try { db.exec("ALTER TABLE bo_batches ADD COLUMN selected_sup_code TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batches ADD COLUMN selected_sup_desc TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batches ADD COLUMN bo_date TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batches ADD COLUMN bo_number TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batch_items ADD COLUMN original_price REAL"); } catch {}
try { db.exec("ALTER TABLE bo_batch_items ADD COLUMN price_corrected_at TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batch_items ADD COLUMN corrected_by TEXT"); } catch {}
try { db.exec("ALTER TABLE bo_batches ADD COLUMN type TEXT DEFAULT 'bo'"); } catch {}

try { db.exec(`CREATE TABLE IF NOT EXISTS custom_suppliers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  mapped_sup_code TEXT,
  mapped_sup_desc TEXT,
  status          TEXT DEFAULT 'pending',
  created_at      TEXT DEFAULT (datetime('now','localtime'))
)`); } catch {}

try { db.exec(`CREATE TABLE IF NOT EXISTS price_corrections (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  barcode         TEXT NOT NULL,
  prod_desc       TEXT,
  supplier_desc   TEXT,
  bo_number       TEXT,
  original_price  REAL,
  corrected_price REAL,
  current_dbf_price REAL,
  status          TEXT DEFAULT 'pending',
  corrected_at    TEXT,
  resolved_at     TEXT,
  created_at      TEXT DEFAULT (datetime('now','localtime'))
)`); } catch {}

module.exports = db
