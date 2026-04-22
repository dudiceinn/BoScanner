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

// ── Keep old IDs 1-5, just skip them in ChequeMate sync below ───────────

// ── Sync companies from ChequeMate ──────────────────────────────────────
try {
  const seed = db.prepare('INSERT OR IGNORE INTO companies (id, code, name, is_mother, sort_order) VALUES (?, ?, ?, ?, ?)')
  const companies = [
    [6,'MKC MARKETING','MKC MARKETING',0,0],
    [7,'Geraldine Caballero','Geraldine Caballero',0,0],
    [8,'AHNDZ MARKETING','AHNDZ MARKETING',0,0],
    [9,'SFP Karla\'s Marketing,Inc.','SFP Karla\'s Marketing,Inc.',0,0],
    [10,'PRFT Sales Marketing','PRFT Sales Marketing',0,0],
    [11,'EBG ENTERPRISES','EBG ENTERPRISES',0,0],
    [12,'EBG SUPERMARKET STORES CORP.','EBG SUPERMARKET STORES CORP.',0,0],
    [13,'ERIC COMMERCIAL','ERIC COMMERCIAL',0,0],
    [14,'SHUN FA FOOD MANUFACTURING','SHUN FA FOOD MANUFACTURING',0,0],
    [15,'A & B  CANDLE & WAX','A & B  CANDLE & WAX',0,0],
    [16,'RANIE R. DABLO','RANIE R. DABLO',0,0],
    [17,'RICH AXXESS DISTRIBUTION,INC.','RICH AXXESS DISTRIBUTION,INC.',0,0],
    [18,'ELIXIUM INC.','ELIXIUM INC.',0,0],
    [19,'CLASSICBRAND DISTRIBUTORSHIP INC.','CLASSICBRAND DISTRIBUTORSHIP INC.',0,0],
    [20,'BERNES MARKETING','BERNES MARKETING',0,0],
    [21,'SANITARY CARE PRODUCT ASIA, INC.','SANITARY CARE PRODUCT ASIA, INC.',0,0],
    [22,'JTEC Distribution Inc.','JTEC Distribution Inc.',0,0],
    [23,'E.E.A. MARKETING','E.E.A. MARKETING',0,0],
    [24,'RPDC','RPDC',0,0],
    [25,'OPTIPRIME DISTRIBUTION CORPORATION','OPTIPRIME DISTRIBUTION CORPORATION',0,0],
    [26,'MACNICSON DISTRIBUTORS, INC.','MACNICSON DISTRIBUTORS, INC.',0,0],
    [27,'J.A.S. Philtrade Inc.','J.A.S. Philtrade Inc.',0,0],
    [28,'CRYSTAL CITY MARKETING CO','CRYSTAL CITY MARKETING CO',0,0],
    [29,'BATZAM SALES DISTRIBUTION CORPORATION','BATZAM SALES DISTRIBUTION CORPORATION',0,0],
    [30,'REBISCO','REBISCO',1,1],
    [31,'SFP MEEE COMMERCIAL','SFP MEEE COMMERCIAL',0,0],
    [32,'CMDV TRADING','CMDV TRADING',0,0],
    [34,'LAND TRADE MARKETING','LAND TRADE MARKETING',0,0],
    [35,'GOODLUCK SALES CORPORATION','GOODLUCK SALES CORPORATION',0,0],
    [36,'VRMC MARKETING','VRMC MARKETING',0,0],
    [37,'ACE CLASSIC CONSUMER SALES INC','ACE CLASSIC CONSUMER SALES INC',0,0],
    [38,'TPCI','TPCI',0,0],
    [39,'FDSF','FDSF',0,0],
    [40,'BALUBARAN ENTERPRISES.','BALUBARAN ENTERPRISES.',0,0],
    [41,'INVICTUS FOOD PRODUCTS CORPORATION','INVICTUS FOOD PRODUCTS CORPORATION',0,0],
    [42,'PMFTC Inc.','PMFTC Inc.',0,0],
    [44,'PADSA  ENTERPRISES CORPORATION','PADSA  ENTERPRISES CORPORATION',0,0],
    [45,'OTO MARKETING INC.','OTO MARKETING INC.',0,0],
    [46,'ADLI','ADLI',0,0],
    [47,'SF JUNFEL MARKETING','SF JUNFEL MARKETING',0,0],
    [48,'PHIMCO INDUSTRIES, INC.','PHIMCO INDUSTRIES, INC.',0,0],
    [49,'CAYSING MARKETING','CAYSING MARKETING',0,0],
    [50,'Linda Hsu','Linda Hsu',0,0],
    [51,'VIOLETA G. VALENTON','VIOLETA G. VALENTON',0,0],
    [52,'UNIVERSAL SIMBA DISTRIBUTION CORP.','UNIVERSAL SIMBA DISTRIBUTION CORP.',0,0],
    [53,'E.E.A. MARKETING','E.E.A. MARKETING 2',0,0],
    [54,'ENERLIFE PHILIPPINES, INC.','ENERLIFE PHILIPPINES, INC.',0,0],
    [55,'W&S VENTURES CORPORATION','W&S VENTURES CORPORATION',0,0],
    [56,'MAXIPLUS MARKETING CORPORATION','MAXIPLUS MARKETING CORPORATION',0,0],
    [57,'EMPERADOR DISTILLERS, INC.','EMPERADOR DISTILLERS, INC.',0,0],
    [58,'ULTRA MEGA','ULTRA MEGA',0,0],
    [59,'G528 CORPORATION','G528 CORPORATION',0,0],
    [60,'PROS  MARKETING','PROS  MARKETING',0,0],
    [61,'FGL','FGL',0,0],
    [62,'Fiberworld, Inc.','Fiberworld, Inc.',0,0],
    [63,'AJINOMOTO PHILIPPINES CORPORATION','AJINOMOTO PHILIPPINES CORPORATION',0,0],
    [64,'MIX MARKET INTEGRATED XPLORATION CORPORATION','MIX MARKET INTEGRATED XPLORATION CORPORATION',0,0],
    [65,'GABBY\'S Marketing (BATAAN) Inc.','GABBY\'S Marketing (BATAAN) Inc.',0,0],
    [67,'ACE HUBMART','ACE HUBMART',0,0],
    [68,'DOXO INGREDIENTS INC.','DOXO INGREDIENTS INC.',0,0],
    [69,'JKDC','JKDC',0,0],
    [70,'A.J.Q. MARKETING','A.J.Q. MARKETING',0,0],
    [71,'OCAMPO\'S METROSALES INC.','OCAMPO\'S METROSALES INC.',0,0],
    [72,'JOSEF DANIEL SF MARKETING','JOSEF DANIEL SF MARKETING',0,0],
    [73,'CONSUMER REACH INC.','CONSUMER REACH INC.',0,0],
    [74,'LAINERIK FOOD DISTRIBUTOR','LAINERIK FOOD DISTRIBUTOR',0,0],
    [75,'INTERNATIONAL PHARMACEUTICALS,INC.','INTERNATIONAL PHARMACEUTICALS,INC.',0,0],
    [76,'FORTUNE GROUP CORP.','FORTUNE GROUP CORP.',0,0],
    [77,'JMO MARKETING INCORPORATED','JMO MARKETING INCORPORATED',0,0],
    [79,'RODZON MARKETING CORPORATION','RODZON MARKETING CORPORATION',0,0],
    [80,'CENTERPOINT CSGT DISTRIBUTION,INC.','CENTERPOINT CSGT DISTRIBUTION,INC.',0,0],
    [81,'ADVECT MARKETING CORPORATION','ADVECT MARKETING CORPORATION',0,0],
    [82,'MANABAT SAMPANG CONSUMER GOODS TRADING','MANABAT SAMPANG CONSUMER GOODS TRADING',0,0],
    [84,'ESS  MARKETING','ESS  MARKETING',0,0],
    [85,'F.A.B. ENTERPRISES','F.A.B. ENTERPRISES',0,0],
    [86,'4RM  DISTRIBUTION INC.','4RM  DISTRIBUTION INC.',0,0],
    [87,'LILY PRODUCT MFG.CORP.','LILY PRODUCT MFG.CORP.',0,0],
    [88,'TRIUMPH TECHNOLOGIES','TRIUMPH TECHNOLOGIES',0,0],
    [89,'PRIME GLOBAL FLD CORP.','PRIME GLOBAL FLD CORP.',0,0],
    [90,'COMMONWEALTH FOODS, INC.','COMMONWEALTH FOODS, INC.',0,0],
    [91,'FULLLINE DISTRIBUTORS, INC.','FULLLINE DISTRIBUTORS, INC.',0,0],
    [92,'L .A . V    TRADING','L .A . V    TRADING',0,0],
    [93,'MARINA SALES,INC.','MARINA SALES,INC.',0,0],
    [94,'GOLDENRISE FOOD CORPORATION','GOLDENRISE FOOD CORPORATION',0,0],
    [95,'FLORENCIO CHAVEZ','FLORENCIO CHAVEZ',0,0],
    [96,'FILGEN BUSINESS SOLUTION,INC.','FILGEN BUSINESS SOLUTION,INC.',0,0],
    [97,'CHARLIE A. SY','CHARLIE A. SY',0,0],
    [98,'EMILTESS ENTERPRISES','EMILTESS ENTERPRISES',0,0],
    [99,'BENBY ENTERPRISES, INC.','BENBY ENTERPRISES, INC.',0,0],
    [100,'DOU-MAR GENERAL MERCHANDISE','DOU-MAR GENERAL MERCHANDISE',0,0],
    [103,'JBC FOOD CORPORATION','JBC FOOD CORPORATION',0,0],
    [104,'SUNCREST FOODS INCOPORATED','SUNCREST FOODS INCOPORATED',0,0],
    [105,'MULTIRICH FOODS CORPORATION','MULTIRICH FOODS CORPORATION',0,0],
    [106,'SPI CORPORATION','SPI CORPORATION',0,0],
    [108,'CASH','CASH',0,0],
    [109,'EB2Y Enterprises','EB2Y Enterprises',0,0],
    [110,'xM.K.C. MARKETING-BRANCH 1','xM.K.C. MARKETING-BRANCH 1',0,0],
    [111,'GOLDSHINE PHARMACEUTICALS INC.','GOLDSHINE PHARMACEUTICALS INC.',0,0],
    [112,'SUPREME HEALTH MARKETING  INC.','SUPREME HEALTH MARKETING  INC.',0,0],
    [113,'CARMELITA LUCAS','CARMELITA LUCAS',0,0],
    [114,'PORMERC ENTERPRISES','PORMERC ENTERPRISES',0,0],
    [115,'PRU LIFE UK','PRU LIFE UK',0,0],
    [116,'JAOMING MARKETING CORP.','JAOMING MARKETING CORP.',0,0],
    [117,'ATLAS SALES AND DISTRIBUTION INC.','ATLAS SALES AND DISTRIBUTION INC.',0,0],
    [118,'L.P.T. MARKETING COMPANY INC.','L.P.T. MARKETING COMPANY INC.',0,0],
    [119,'JKS MARKETING','JKS MARKETING',0,0],
    [120,'VOID','VOID',0,0],
    [121,'MARIVELES WATER DISTRICT','MARIVELES WATER DISTRICT',0,0],
    [122,'MUNICIPAL TREASURER','MUNICIPAL TREASURER',0,0],
    [123,'REY RIO G. DE LEON','REY RIO G. DE LEON',0,0],
    [124,'OTT LOUIE PHIL.INC.','OTT LOUIE PHIL.INC.',0,0],
    [126,'TRIPLE VICTORY','TRIPLE VICTORY',0,0],
    [128,'1021 DEVELOPMENT CORPORATION','1021 DEVELOPMENT CORPORATION',0,0],
    [129,'JAYSON C. SICAT','JAYSON C. SICAT',0,0],
    [130,'GYMBOREE MARKETING INTERNATIONAL, INC.','GYMBOREE MARKETING INTERNATIONAL, INC.',0,0],
    [131,'FELICIDAD FRANCISCO','FELICIDAD FRANCISCO',0,0],
    [132,'JC SICAT MARKETING','JC SICAT MARKETING',0,0],
    [133,'WILHELMINA LEE','WILHELMINA LEE',0,0],
    [134,'BOX & BASICS DISTRIBUTION,INC.','BOX & BASICS DISTRIBUTION,INC.',0,0],
    [135,'VALUE CHAIN SOLUTION,INC.','VALUE CHAIN SOLUTION,INC.',0,0],
    [136,'RANDELL RAMOS','RANDELL RAMOS',0,0],
    [137,'Wing-An Marketing Inc.','Wing-An Marketing Inc.',0,0],
    [138,'OCAMPO\'S MARKETING INC.','OCAMPO\'S MARKETING INC.',0,0],
    [139,'MTO MARIVELES','MTO MARIVELES',0,0],
    [140,'PEPSI-COLA PRODUCTS PHILIPPINES,INC.','PEPSI-COLA PRODUCTS PHILIPPINES,INC.',0,0],
    [146,'NEXTKIN PHILIPPINES CORPORATION','NEXTKIN PHILIPPINES CORPORATION',0,0],
    [147,'COCA-COLA BEVERAGES PHILIPPINES, INC.','COCA-COLA BEVERAGES PHILIPPINES, INC.',0,0],
    [148,'E.M. CANARE MARKETING','E.M. CANARE MARKETING',0,0],
    [149,'CORAZON MANARANG HERNANDEZ STORE','CORAZON MANARANG HERNANDEZ STORE',0,0],
    [150,'BRANDLINES ENTERPRISES, INC.','BRANDLINES ENTERPRISES, INC.',0,0],
    [151,'ELVIRA BAUTISTA','ELVIRA BAUTISTA',0,0],
    [152,'MIGGZ STORE','MIGGZ STORE',0,0],
    [153,'UNITED FAMILY FOOD PHILIPPINES INC','UNITED FAMILY FOOD PHILIPPINES INC',0,0],
    [154,'M88 MAGIC 8 AND 8 CORP.','M88 MAGIC 8 AND 8 CORP.',0,0],
    [155,'BGI SALES AND DISTRIBUTION INCORPORATED','BGI SALES AND DISTRIBUTION INCORPORATED',0,0],
    [156,'MICHELLE MALLARI','MICHELLE MALLARI',0,0],
    [157,'CLK MARKETING','CLK MARKETING',0,0],
    [158,'BGC FOOD INDUSTRIES','BGC FOOD INDUSTRIES',0,0],
    [159,'MUNICIPAL TREASURER OF MARIVELES','MUNICIPAL TREASURER OF MARIVELES',0,0],
    [160,'LEONILA V. URBANO','LEONILA V. URBANO',0,0],
    [161,'G SPRING SUGAR TRADING','G SPRING SUGAR TRADING',0,0],
    [162,'TRIPLE V SUGAR TRADING','TRIPLE V SUGAR TRADING',0,0],
    [163,'DADS CONSUMER GOODS TRADING','DADS CONSUMER GOODS TRADING',0,0],
    [164,'Wing-An Marketing Inc.','Wing-An Marketing Inc. 2',0,0],
    [165,'RONALEE DABU','RONALEE DABU',0,0],
    [166,'JAY P. NICOLAS','JAY P. NICOLAS',0,0],
    [168,'JAKA EQUITIES CORPORATION','JAKA EQUITIES CORPORATION',0,0],
    [169,'CHRISTOPHER A. JIMENEZ','CHRISTOPHER A. JIMENEZ',0,0],
    [170,'ELOISA S. AQUINO','ELOISA S. AQUINO',0,0],
    [171,'FLT CONSUMER GOODS TRADING','FLT CONSUMER GOODS TRADING',0,0],
    [172,'SCD MARKETING','SCD MARKETING',0,0],
    [173,'NIXON M. GATCHALIAN','NIXON M. GATCHALIAN',0,0],
    [174,'KSERVICO TRADE INC.','KSERVICO TRADE INC.',0,0],
    [175,'AMBO MARKETING CORPORATION','AMBO MARKETING CORPORATION',0,0],
    [176,'MEKONI SALES  MARKETING','MEKONI SALES  MARKETING',0,0],
    [177,'JCMAK ENTERPRISE','JCMAK ENTERPRISE',0,0],
    [178,'TRADECHOICE ENTERPRISES OPC','TRADECHOICE ENTERPRISES OPC',0,0],
    [179,'W.L. FOOD PRODUCTS','W.L. FOOD PRODUCTS',0,0],
    [180,'MEGA SOFT HYGIENIC PRODUCTS','MEGA SOFT HYGIENIC PRODUCTS',0,0],
    [181,'RIANE BLEST MARKETING AND GENERAL MERCHANDISE','RIANE BLEST MARKETING AND GENERAL MERCHANDISE',0,0],
    [182,'STRIDAM VENTURES INC.','STRIDAM VENTURES INC.',0,0],
    [184,'CLUSTERBRAND MARKETING CORP.','CLUSTERBRAND MARKETING CORP.',0,0],
    [185,'DUOMAI, OPC','DUOMAI, OPC',0,0],
    [186,'SUNSHINETOYOURDOOR ONLINE STORE','SUNSHINETOYOURDOOR ONLINE STORE',0,0],
    [187,'MFLC CONSUMER GOODS WHOLESALING','MFLC CONSUMER GOODS WHOLESALING',0,0],
    [188,'ALLYSSA FOOD PRODUCTS AND GENERAL MERCHANDISE','ALLYSSA FOOD PRODUCTS AND GENERAL MERCHANDISE',0,0],
    [189,'UDYONG TRADING & MANPOWER SERVICES','UDYONG TRADING & MANPOWER SERVICES',0,0],
    [190,'ZAI MARKETING CORP.','ZAI MARKETING CORP.',0,0],
    [191,'SUPREME WAX & CANDLE MANUFACTURING','SUPREME WAX & CANDLE MANUFACTURING',0,0],
    [192,'ONE FASTTRADE ENTERPRISES INC.','ONE FASTTRADE ENTERPRISES INC.',0,0],
    [193,'CONVOY MARKETING CORP.','CONVOY MARKETING CORP.',0,0],
    [194,'PAMPANGA RICE','PAMPANGA RICE',0,0],
    [195,'AMBET RICE','AMBET RICE',0,0],
    [196,'BRIGHT RANGE OPERATIONS, INC.','BRIGHT RANGE OPERATIONS, INC.',0,0],
    [197,'SUPER5 VENTURES CORP.','SUPER5 VENTURES CORP.',0,0],
    [198,'JT INTERNATIONAL (PHILIPPINES) INC.','JT INTERNATIONAL (PHILIPPINES) INC.',0,0],
    [199,'GLENN SO','GLENN SO',0,0],
    [200,'RIANE FOOD CORP.','RIANE FOOD CORP.',0,0],
    [201,'RANDOLPH DIAZ','RANDOLPH DIAZ',0,0],
    [202,'SEVEN C FOOD CORPORATION','SEVEN C FOOD CORPORATION',0,0],
    [203,'SAN FDO. ERIC COMMERCIAL, INC','SAN FDO. ERIC COMMERCIAL, INC',0,0],
    [204,'MENCHIE HERNANDEZ','MENCHIE HERNANDEZ',0,0],
    [205,'ALL YEAR HOME PRODUCTS, INC.','ALL YEAR HOME PRODUCTS, INC.',0,0],
    [206,'SUSAN DE LEON','SUSAN DE LEON',0,0],
    [207,'ELS & SONS DISTRIBUTION INC.','ELS & SONS DISTRIBUTION INC.',0,0],
    [208,'ALE MART CORPORATION','ALE MART CORPORATION',0,0],
    [209,'CMH TRADING CORP.','CMH TRADING CORP.',0,0],
    [211,'A.B.C.D. PLASTIC PRODUCTS TRADING','A.B.C.D. PLASTIC PRODUCTS TRADING',0,0],
    [212,'KEKIAKI GENERAL MERCHANDISE','KEKIAKI GENERAL MERCHANDISE',0,0],
    [213,'KIMBERLIN ENTERPRISES','KIMBERLIN ENTERPRISES',0,0],
    [214,'4ACES BEVERAGE TRADING','4ACES BEVERAGE TRADING',0,0],
    [215,'JJK GROCERY','JJK GROCERY',0,0],
    [216,'HAZEL ALGODON','HAZEL ALGODON',0,0],
    [218,'ROMEN FOOD PRODUCTS','ROMEN FOOD PRODUCTS',0,0],
    [219,'CARINGAL VARIETY STORE','CARINGAL VARIETY STORE',0,0],
    [220,'MILES PEANUT BUTTER','MILES PEANUT BUTTER',0,0],
    [221,'AMIADO ACCOUNTING CONSULTANCY SERVICES','AMIADO ACCOUNTING CONSULTANCY SERVICES',0,0],
    [222,'MICHAEL D. DONES','MICHAEL D. DONES',0,0],
    [223,'TJN PASALUBONG FOODS, INC.','TJN PASALUBONG FOODS, INC.',0,0],
    [224,'ECOGREEN DIMENSION ENTERPRISES','ECOGREEN DIMENSION ENTERPRISES',0,0],
    [225,'VERCONS SUPERMARKET','VERCONS SUPERMARKET',0,0],
    [226,'GOLD LABEL RESOURCES INCORPORATED','GOLD LABEL RESOURCES INCORPORATED',0,0],
    [227,'SUY SING','SUY SING',0,0],
    [228,'GARDENIA BAKERIES (PHILIPPINES), INC.','GARDENIA BAKERIES (PHILIPPINES), INC.',0,0],
    [229,'MAGNIFICENT FRIEND MARKETING','MAGNIFICENT FRIEND MARKETING',0,0],
    [230,'NABATI FOOD PHILIPPINES INC.','NABATI FOOD PHILIPPINES INC.',0,0],
    [231,'BIG "E" FOOD CORPORATION','BIG "E" FOOD CORPORATION',0,0],
    [232,'MEDELYN I. BACUNAWA','MEDELYN I. BACUNAWA',0,0],
    [233,'LAARNI S. FRANCISCO','LAARNI S. FRANCISCO',0,0],
    [234,'NUEVA ECIJA RICE','NUEVA ECIJA RICE',0,0],
    [235,'APAT NA SICAT FOODS CORPORATION','APAT NA SICAT FOODS CORPORATION',0,0],
    [236,'PAUL CHRISTIAN J. LEE','PAUL CHRISTIAN J. LEE',0,0],
    [237,'WM WILSHINE CORPORATION','WM WILSHINE CORPORATION',0,0],
    [238,'HOPEWELL SALES CORPORATION','HOPEWELL SALES CORPORATION',0,0],
    [239,'GOLDEN M5 CORP.','GOLDEN M5 CORP.',0,0],
    [240,'MRSP TRADE AND MARKETING','MRSP TRADE AND MARKETING',0,0],
  ]
  companies.forEach(c => seed.run(...c))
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
try { db.exec("ALTER TABLE bo_company_map ADD COLUMN active INTEGER DEFAULT 1"); } catch {}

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

// ── Receipt Encoding + Inventory ────────────────────────────────────────
// One-time migration v2.6 → v2.7: Receiver re-keyed from company_id to sup_code
try {
  const oldProfileSchema = db.prepare("SELECT 1 FROM pragma_table_info('supplier_receipt_profiles') WHERE name='company_id'").get()
  if (oldProfileSchema) {
    db.exec(`DROP TABLE IF EXISTS receipt_items`)
    db.exec(`DROP TABLE IF EXISTS receipts`)
    db.exec(`DROP TABLE IF EXISTS supplier_receipt_profiles`)
  }
} catch {}

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  prod_code         TEXT PRIMARY KEY,
  item_code         TEXT,
  prod_desc         TEXT,
  sup_code          TEXT,
  unit_cost         REAL,
  sell_price        REAL,
  uom_base          TEXT,
  uom_pack          TEXT,
  pack_qty          REAL,
  taxable           INTEGER,
  vat_rate          REAL,
  min_stock         REAL DEFAULT 0,
  max_stock         REAL DEFAULT 0,
  case_qty_override REAL,
  local_on_hand     REAL DEFAULT 0,
  last_synced_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_products_item_code ON products(item_code);
CREATE INDEX IF NOT EXISTS idx_products_sup_code  ON products(sup_code);
CREATE INDEX IF NOT EXISTS idx_products_desc      ON products(prod_desc);

CREATE TABLE IF NOT EXISTS pos_suppliers (
  sup_code        TEXT PRIMARY KEY,
  sup_desc        TEXT,
  last_synced_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_pos_suppliers_desc ON pos_suppliers(sup_desc);

CREATE TABLE IF NOT EXISTS supplier_receipt_profiles (
  sup_code              TEXT PRIMARY KEY,
  vat_mode              TEXT    DEFAULT 'exclusive',
  vat_rate              REAL    DEFAULT 12,
  default_discount_pct  REAL    DEFAULT 0,
  has_header_discount   INTEGER DEFAULT 0,
  default_unit_mode     TEXT    DEFAULT 'pcs',
  item_lookup_priority  TEXT    DEFAULT 'barcode,item_code,name',
  updated_at            TEXT
);

CREATE TABLE IF NOT EXISTS receipts (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  sup_code          TEXT,
  sup_desc          TEXT,
  receipt_no        TEXT,
  receipt_date      TEXT,
  vat_mode          TEXT,
  vat_rate          REAL,
  discount_pct      REAL DEFAULT 0,
  subtotal          REAL DEFAULT 0,
  discount_amt      REAL DEFAULT 0,
  net               REAL DEFAULT 0,
  vat_amt           REAL DEFAULT 0,
  computed_total    REAL DEFAULT 0,
  typed_total       REAL,
  variance          REAL DEFAULT 0,
  status            TEXT DEFAULT 'draft',
  posted_at         TEXT,
  voided_at         TEXT,
  created_at        TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_receipts_sup_code ON receipts(sup_code);

CREATE TABLE IF NOT EXISTS receipt_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_id    INTEGER NOT NULL,
  barcode       TEXT NOT NULL,
  item_code     TEXT,
  prod_desc     TEXT,
  input_qty     REAL,
  input_unit    TEXT,
  case_qty      REAL,
  qty_pcs       REAL,
  unit_price    REAL,
  unit_cost_net REAL,
  line_total    REAL,
  FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  barcode     TEXT NOT NULL,
  qty         REAL NOT NULL,
  unit_cost   REAL,
  source      TEXT NOT NULL,
  source_ref  TEXT,
  created_at  TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_barcode ON stock_movements(barcode);
CREATE INDEX IF NOT EXISTS idx_stock_movements_source  ON stock_movements(source, source_ref);

CREATE TABLE IF NOT EXISTS supplier_product_codes (
  sup_code     TEXT NOT NULL,
  receipt_code TEXT NOT NULL,
  barcode      TEXT NOT NULL,
  case_qty     REAL,
  source       TEXT DEFAULT 'manual',
  updated_at   TEXT DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (sup_code, receipt_code)
);
CREATE INDEX IF NOT EXISTS idx_spc_barcode ON supplier_product_codes(barcode);

CREATE TABLE IF NOT EXISTS bo_company_alias (
  bo_company  TEXT PRIMARY KEY,
  sup_code    TEXT,
  created_at  TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS cost_mismatches (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_id            INTEGER,
  receipt_no            TEXT,
  barcode               TEXT,
  prod_desc             TEXT,
  sup_code              TEXT,
  sup_desc              TEXT,
  pos_unit_cost         REAL,
  receipt_unit_price    REAL,
  receipt_input_unit    TEXT,
  receipt_case_qty      REAL,
  receipt_unit_cost_net REAL,
  variance              REAL,
  status                TEXT DEFAULT 'pending',
  created_at            TEXT DEFAULT (datetime('now','localtime')),
  resolved_at           TEXT
);
CREATE INDEX IF NOT EXISTS idx_cost_mismatches_status ON cost_mismatches(status);
CREATE INDEX IF NOT EXISTS idx_cost_mismatches_barcode ON cost_mismatches(barcode);
`)

// Migrations for products table (idempotent ALTERs)
try { db.exec("ALTER TABLE products ADD COLUMN min_stock REAL DEFAULT 0") } catch {}
try { db.exec("ALTER TABLE products ADD COLUMN max_stock REAL DEFAULT 0") } catch {}

module.exports = db
