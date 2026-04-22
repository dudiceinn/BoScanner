# v2.6.0 — Receipt Encoding + Inventory

## Backend

**New tables in `server/db.js`**
- `products` — local mirror of ChequeMate `Product.DBF` (subset of fields). Works offline once synced.
- `supplier_receipt_profiles` — per-company receipt format settings (FK to `companies.id`).
- `receipts` — header (status: `draft` | `posted` | `voided`), with subtotal/discount/net/VAT/computed/typed/variance.
- `receipt_items` — lines, normalized to pieces with snapshot `case_qty` and `unit_cost_net`.
- `stock_movements` — append-only ledger (signed qty). On_hand also cached on `products.local_on_hand`.

**Fiberworld profile auto-seeded** (company_id = 62)
- VAT mode: `exclusive` @ 12%
- Header discount: 13.6%
- Default unit: `case`
- Lookup priority: `item_code → barcode → name`

**New endpoints in `server/index.js`**
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/products/sync` | Mirror Product.DBF into local `products` table |
| GET  | `/api/products/sync-status` | Last sync timestamp + product count |
| GET  | `/api/receipts/lookup-product?q=&mode=` | Profile-driven smart lookup |
| GET  | `/api/supplier-profile/:companyId` | Read profile (returns defaults if none) |
| PUT  | `/api/supplier-profile/:companyId` | Save profile |
| POST | `/api/receipts` | Create draft (computes totals server-side) |
| POST | `/api/receipts/:id/post` | Lock draft + write stock_movements |
| POST | `/api/receipts/:id/void` | Reverse a posted receipt |
| DELETE | `/api/receipts/:id` | Delete a draft |
| GET  | `/api/receipts` | List (filter by `status`, `company_id`, `limit`) |
| GET  | `/api/receipts/:id` | One receipt + items |
| GET  | `/api/inventory/:barcode` | Product + recent movements |
| PUT  | `/api/products/:barcode/case-qty-override` | Manually set case_qty when DBF has 0 |

## Frontend (`client/src/App.jsx`)

- New green **Receipt** button in top nav
- Two subviews: **New** (form) and **List** (history of drafts/posted/voided)
- Sync-status bar with **Sync from ChequeMate** button (always visible)
- Supplier picker → loads profile → prefills VAT mode + discount
- Collapsible **Profile** editor: VAT mode, rate, default unit, lookup priority, header discount %
- Smart line input — parses `qty*code` syntax, tries lookups in profile-defined order
- Inline-editable lines table — case/pcs toggle (shown only if `pack_qty > 1`)
- Live totals card: subtotal → discount → net → VAT → computed total
- **Receipt Total** field with variance check (✓ match or ±diff in red)
- **Save Draft** / **Post Receipt** buttons. Post writes `stock_movements` and bumps `local_on_hand`.
- Void posts reversing movements. Drafts can be deleted.

## Math model

```
subtotal     = Σ (line.input_qty × line.unit_price)
discount_amt = subtotal × (discount_pct / 100)
net          = subtotal − discount_amt
vat_amt      = net × (vat_rate/100)        if vat_mode='exclusive'
             = net − net/(1 + vat_rate/100) if vat_mode='inclusive'
             = 0                            if vat_mode='exempt'
computed     = net + vat_amt               if exclusive
             = net                         if inclusive or exempt
variance     = typed_total − computed
```

**Inventory cost** (per piece, after back-allocating header discount, ex-VAT):
```
discount_factor = 1 − discount_pct/100
qty_pcs         = input_qty × case_qty   (if input_unit='case')
                = input_qty              (if 'pcs')
unit_cost_net   = (unit_price × discount_factor) / (case_qty if 'case' else 1)
stock_movement  = + qty_pcs @ unit_cost_net
```

**Worked example — Fiberworld:**
- Line on receipt: `5 cases × ₱2,400/case`, case_qty=24
- Gross line: ₱12,000
- Discounted: ₱12,000 × 0.864 = ₱10,368
- Per-piece cost: ₱10,368 / 120 = **₱86.40**
- Inventory: **+120 pcs @ ₱86.40**

## How to use

1. Open **Receipt** tab → click **Sync from ChequeMate** once (mirrors ~20,783 products, takes 5–10s)
2. Pick supplier (Fiberworld profile pre-configured)
3. Type item code (or `5*CODE` for 5 cases)
4. Adjust qty / unit price inline if printed receipt differs from defaults
5. Type the printed receipt's grand total → verify variance is ✓
6. **Post Receipt** → inventory increments

After first sync, ChequeMate's PC can be off — receipt encoding runs entirely off the local DB.

## Field mapping (Product.DBF → local products)

| DBF field | Local column | Notes |
|---|---|---|
| `PROD_CODE` | `prod_code` (PK) | Barcode |
| `ITEM_CODE` | `item_code` | Supplier's internal code (Fiberworld uses this) |
| `PROD_DESC1` | `prod_desc` | Product description |
| `SUP_CODE` | `sup_code` | Primary supplier code |
| `UNIT_COST` | `unit_cost` | Per-pc cost |
| `SELL_PRICE` | `sell_price` | Retail price |
| `UOM_CODE` | `uom_base` | e.g. "PC" |
| `UOM_CODE1` | `uom_pack` | e.g. "CAS" |
| `UOM_QTY1` | `pack_qty` | **case_qty source** — pcs per case |
| `TAXABLE` | `taxable` | 0/1 |
| `VAT` | `vat_rate` | Per-product VAT |

If `pack_qty = 0` in the DBF, user can set `case_qty_override` via the API
(or it'll default to 1 = treat as pcs).

## Status workflow

```
draft ──[POST /post]──▶ posted ──[POST /void]──▶ voided
  │
  └──[DELETE]──▶ (gone)
```

- Only **posted** receipts touch inventory.
- **Voiding** writes negative-qty movements rather than deleting (full audit trail).
- **Drafts** can be deleted (no inventory effect).

## Future hooks

`stock_movements.source` accepts: `'receipt'` | `'bo'` | `'pullout'` | `'pos'` | `'adjustment'`.
The existing BO/Pullout flows can be retrofitted to write here for full inventory integration. POS feeds (6 terminals) plug in the same way.

`local_on_hand` is cached on the `products` row; it's recomputable from the ledger if it ever drifts:
```sql
UPDATE products SET local_on_hand = (
  SELECT COALESCE(SUM(qty), 0) FROM stock_movements WHERE barcode = products.prod_code
);
```
