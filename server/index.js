const express = require('express')
const cors = require('cors')
const db = require('./db')
const path = require('path')
const os = require('os')
const { readDbf } = require('./utils/dbf-reader')

// DBF + bo.mdb live on POSMaster. When running ON POSMaster itself, use local C:\ for speed.
const IS_POSMASTER = os.hostname().toLowerCase().includes('posmaster')
const DEFAULT_DBF_DIR  = IS_POSMASTER ? 'C:\\ALTPOS\\DATA\\'  : '\\\\posmaster\\c\\ALTPOS\\DATA\\'
const DEFAULT_BO_MDB   = IS_POSMASTER ? 'C:\\DudicePOS\\Bo.mdb' : '\\\\posmaster\\c\\DudicePOS\\Bo.mdb'

const app = express()
const PORT = 3002

app.use(cors())
app.use(express.json())

// ── Product.dbf cache ───────────────────────────────────────────────────
let productCache = null
let productCacheTime = 0
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

function getProductDbfPath() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'product_dbf_path'").get()
    if (row) return row.value
  } catch {}
  return DEFAULT_DBF_DIR + 'product.dbf'
}

function getSupplierDbfPath() {
  const prodPath = getProductDbfPath()
  return path.join(path.dirname(prodPath), 'supplier.dbf')
}

function getProductData() {
  const now = Date.now()
  if (productCache && (now - productCacheTime) < CACHE_TTL) return productCache
  const productPath = getProductDbfPath()
  const { records } = readDbf(productPath)
  productCache = records
  productCacheTime = now
  return records
}

// ── Supplier.dbf cache ──────────────────────────────────────────────────
let supplierCache = null
let supplierCacheTime = 0

function getSupplierData() {
  const now = Date.now()
  if (supplierCache && (now - supplierCacheTime) < CACHE_TTL) return supplierCache
  const supplierPath = getSupplierDbfPath()
  const { records } = readDbf(supplierPath)
  supplierCache = records.map(r => ({
    sup_code: (r.SUP_CODE || '').trim(),
    sup_desc: (r.SUP_DESC || '').trim(),
  })).filter(r => r.sup_code)
  supplierCacheTime = now
  return supplierCache
}

// ── GET /api/suppliers — Cached supplier list for autocomplete ──────────
app.get('/api/suppliers', (req, res) => {
  try {
    const suppliers = getSupplierData()
    // Enrich with company mapping
    const mappings = db.prepare('SELECT * FROM bo_company_map').all()
    const mapByCode = {}
    mappings.forEach(m => { mapByCode[m.dbf_sup_code] = m })

    const enriched = suppliers.map(s => {
      const m = mapByCode[s.sup_code]
      return {
        ...s,
        company_id: m?.company_id || null,
        company_code: m ? db.prepare('SELECT code FROM companies WHERE id = ?').get(m.company_id)?.code : null,
      }
    })
    res.json(enriched)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/companies ──────────────────────────────────────────────────
app.get('/api/companies', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM companies ORDER BY sort_order, is_mother DESC, name').all()
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/product-lookup?barcode=XXX ─────────────────────────────────
app.get('/api/product-lookup', (req, res) => {
  const { barcode } = req.query
  if (!barcode) return res.status(400).json({ error: 'barcode required' })

  try {
    const products = getProductData()
    const trimmed = barcode.trim()

    // Build barcode variants to try:
    // 1. As-is
    // 2. If 13 digits, strip last (check digit) → 12 digits
    // 3. Strip leading zeros
    // 4. Strip leading zeros from the 12-digit version
    const variants = [trimmed]
    if (/^\d{13}$/.test(trimmed)) variants.push(trimmed.slice(0, 12))
    variants.push(trimmed.replace(/^0+/, ''))
    if (/^\d{13}$/.test(trimmed)) variants.push(trimmed.slice(0, 12).replace(/^0+/, ''))

    // Also try padding to 12 digits (in case DB stores padded version)
    if (trimmed.length < 12) variants.push(trimmed.padStart(12, '0'))

    const unique = [...new Set(variants.map(v => v.toUpperCase()))]
    const product = products.find(p => {
      const code = (p.PROD_CODE || '').trim().toUpperCase()
      const item = (p.ITEM_CODE || '').trim().toUpperCase()
      return unique.some(v => v === code || v === item)
    })

    if (!product) return res.status(404).json({ error: `Product not found: ${trimmed}` })

    const supCode = (product.SUP_CODE || '').trim()
    const mapping = supCode
      ? db.prepare('SELECT m.*, c.code as company_code FROM bo_company_map m LEFT JOIN companies c ON c.id = m.company_id WHERE m.dbf_sup_code = ?').get(supCode)
      : null

    const unitCost = parseFloat(product.UNIT_COST) || 0
    const priceWarning = unitCost === 0 ? 'UNIT_COST is empty or zero' : null

    res.json({
      barcode: trimmed,
      prod_desc: (product.PROD_DESC1 || '').trim(),
      sell_price: unitCost,
      sup_code: supCode,
      mapped_company_id: mapping?.company_id || null,
      company_code: mapping?.company_code || null,
      price_warning: priceWarning,
    })
  } catch (err) {
    console.error('Product lookup error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/company-map ────────────────────────────────────────────────
app.get('/api/company-map', (req, res) => {
  try {
    const rows = db.prepare(
      `SELECT m.*, c.code as company_code, c.name as company_name
       FROM bo_company_map m LEFT JOIN companies c ON c.id = m.company_id
       ORDER BY m.dbf_sup_code`
    ).all()
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/company-map ───────────────────────────────────────────────
app.post('/api/company-map', (req, res) => {
  try {
    const { mappings } = req.body
    if (!Array.isArray(mappings)) return res.status(400).json({ error: 'mappings must be an array' })

    const stmt = db.prepare('INSERT OR REPLACE INTO bo_company_map (dbf_sup_code, dbf_sup_desc, company_id) VALUES (?, ?, ?)')
    for (const m of mappings) {
      stmt.run(m.dbf_sup_code, m.dbf_sup_desc || null, m.company_id || null)
    }

    const rows = db.prepare(
      `SELECT m.*, c.code as company_code, c.name as company_name
       FROM bo_company_map m LEFT JOIN companies c ON c.id = m.company_id
       ORDER BY m.dbf_sup_code`
    ).all()
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── PUT /api/company-map/:code/toggle — Activate/deactivate supplier ───
app.put('/api/company-map/:code/toggle', (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM bo_company_map WHERE dbf_sup_code = ?').get(req.params.code)
    if (!row) return res.status(404).json({ error: 'Supplier not found' })
    const newActive = row.active ? 0 : 1
    db.prepare('UPDATE bo_company_map SET active = ? WHERE dbf_sup_code = ?').run(newActive, req.params.code)
    res.json({ success: true, active: newActive })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/suppliers-dbf ──────────────────────────────────────────────
app.get('/api/suppliers-dbf', (req, res) => {
  try {
    const supplierPath = getSupplierDbfPath()
    const { records } = readDbf(supplierPath)
    const suppliers = records.map(r => ({
      sup_code: (r.SUP_CODE || '').trim(),
      sup_desc: (r.SUP_DESC || '').trim(),
    })).filter(r => r.sup_code)
    res.json(suppliers)
  } catch (err) {
    console.error('Suppliers DBF read error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/batch — Save a scan session ───────────────────────────────
app.post('/api/batch', (req, res) => {
  const trx = db.transaction(() => {
    const { selected_company_id, selected_sup_code, selected_sup_desc, bo_date, items, type } = req.body
    if (!items || !items.length) throw new Error('No items to save')

    const batchType = type || 'bo'
    const prefixMap = { bo: 'BO', pullout: 'PLO', order_slip: 'OS' }
    const prefix = prefixMap[batchType] || 'BO'

    // Auto-generate number if not provided
    let bo_number = req.body.bo_number || null
    if (!bo_number) {
      const dateVal = bo_date || new Date().toISOString().split('T')[0]
      const [y, m, d] = dateVal.split('-')
      const short = y.slice(2) + m + d          // e.g. "260413"
      const count = db.prepare("SELECT COUNT(*) as c FROM bo_batches WHERE bo_date = ? AND type = ?").get(dateVal, batchType)
      bo_number = `${short}-${String((count?.c || 0) + 1).padStart(4, '0')}`
    }

    const totalAmount = items.reduce((s, i) => s + (parseFloat(i.line_total) || 0), 0)
    const rounded = Math.round(totalAmount * 100) / 100

    const batchResult = db.prepare(
      'INSERT INTO bo_batches (selected_company_id, selected_sup_code, selected_sup_desc, bo_date, bo_number, total_amount, item_count, type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(selected_company_id || null, selected_sup_code || null, selected_sup_desc || null, bo_date || null, bo_number || null, rounded, items.length, batchType)
    const batchId = batchResult.lastInsertRowid

    const insertItem = db.prepare(
      `INSERT INTO bo_batch_items (batch_id, barcode, prod_desc, qty, sell_price, line_total, sup_code, mapped_company_id, is_mismatched)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const item of items) {
      insertItem.run(batchId, item.barcode, item.prod_desc || null, item.qty || 1,
        item.sell_price || 0, item.line_total || 0, item.sup_code || null,
        item.mapped_company_id || null, item.is_mismatched ? 1 : 0)
    }

    return { batch_id: Number(batchId), total_amount: rounded, item_count: items.length }
  })

  try {
    const result = trx()
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/pending?company_id=X or ?sup_codes=00018,00023 or ?name=BATZAM ─
app.get('/api/pending', (req, res) => {
  try {
    const { company_id, sup_codes, name } = req.query
    let batches, items = []

    if (name) {
      // Fallback: name-match against selected_sup_desc (case-insensitive LIKE)
      const kw = String(name).trim()
      if (!kw) return res.json({ batches: [], totals_by_company: {}, grand_total: 0, batch_ids: [] })
      batches = db.prepare(
        `SELECT b.*, c.code as company_code
         FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id
         WHERE b.status = 'pending' AND UPPER(b.selected_sup_desc) LIKE UPPER(?)
         ORDER BY b.created_at`
      ).all(`%${kw}%`)
      const batchIds = batches.map(b => b.id)
      if (batchIds.length > 0) {
        const bp = batchIds.map(() => '?').join(',')
        items = db.prepare(
          `SELECT bi.*, c.code as company_code
           FROM bo_batch_items bi LEFT JOIN companies c ON c.id = bi.mapped_company_id
           WHERE bi.batch_id IN (${bp})`
        ).all(...batchIds)
      }
    } else if (sup_codes) {
      // Filter by specific DBF supplier codes (from ChequeMate's supplier mapping)
      const codes = sup_codes.split(',').map(c => c.trim()).filter(Boolean)
      if (codes.length === 0) return res.json({ batches: [], totals_by_company: {}, grand_total: 0, batch_ids: [] })

      const placeholders = codes.map(() => '?').join(',')
      // Find pending batches that were scanned under these supplier codes
      batches = db.prepare(
        `SELECT DISTINCT b.*, c.code as company_code
         FROM bo_batches b
         LEFT JOIN companies c ON c.id = b.selected_company_id
         WHERE b.status = 'pending' AND b.selected_sup_code IN (${placeholders})
         ORDER BY b.created_at`
      ).all(...codes)

      const batchIds = batches.map(b => b.id)
      if (batchIds.length > 0) {
        const bp = batchIds.map(() => '?').join(',')
        items = db.prepare(
          `SELECT bi.*, c.code as company_code
           FROM bo_batch_items bi LEFT JOIN companies c ON c.id = bi.mapped_company_id
           WHERE bi.batch_id IN (${bp})`
        ).all(...batchIds)
      }
    } else {
      // Filter by company_id (for Rebisco mode)
      const companyId = parseInt(company_id)
      if (!companyId) return res.json({ batches: [], totals_by_company: {}, grand_total: 0, batch_ids: [] })

      const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId)
      const isMother = company && company.is_mother

      if (isMother) {
        // REBISCO family: mother + subcompanies JBC(2), SPI(3), MULTIRICH(4), SUNCREST(5)
        const familyIds = [companyId, 2, 3, 4, 5]
        const ph = familyIds.map(() => '?').join(',')
        batches = db.prepare(
          `SELECT b.*, c.code as company_code
           FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id
           WHERE b.status = 'pending' AND b.selected_company_id IN (${ph})
           ORDER BY b.created_at`
        ).all(...familyIds)
      } else {
        batches = db.prepare(
          `SELECT b.*, c.code as company_code
           FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id
           WHERE b.status = 'pending' AND b.selected_company_id = ? ORDER BY b.created_at`
        ).all(companyId)
      }

      const batchIds = batches.map(b => b.id)
      if (batchIds.length > 0) {
        const bp = batchIds.map(() => '?').join(',')
        items = db.prepare(
          `SELECT bi.*, c.code as company_code
           FROM bo_batch_items bi LEFT JOIN companies c ON c.id = bi.mapped_company_id
           WHERE bi.batch_id IN (${bp})`
        ).all(...batchIds)
      }
    }

    // Group totals by mapped_company_id
    const totalsByCompany = {}
    for (const item of items) {
      const cid = item.mapped_company_id || 'unmapped'
      if (!totalsByCompany[cid]) {
        totalsByCompany[cid] = { company_id: item.mapped_company_id, code: item.company_code || 'UNMAPPED', amount: 0, items: [] }
      }
      totalsByCompany[cid].amount += parseFloat(item.line_total) || 0
      totalsByCompany[cid].items.push(item)
    }
    Object.values(totalsByCompany).forEach(t => { t.amount = Math.round(t.amount * 100) / 100 })

    const grandTotal = Object.values(totalsByCompany).reduce((s, t) => s + t.amount, 0)

    res.json({
      batches,
      totals_by_company: totalsByCompany,
      grand_total: Math.round(grandTotal * 100) / 100,
      batch_ids: batches.map(b => b.id),
    })
  } catch (err) {
    console.error('Pending BO error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/mark-deducted ─────────────────────────────────────────────
app.post('/api/mark-deducted', (req, res) => {
  try {
    const { batch_ids, voucher_ref } = req.body
    if (!Array.isArray(batch_ids) || !batch_ids.length) return res.status(400).json({ error: 'batch_ids required' })

    const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
    const stmt = db.prepare('UPDATE bo_batches SET status = ?, voucher_ref = ?, deducted_at = ? WHERE id = ?')
    for (const id of batch_ids) {
      stmt.run('deducted', voucher_ref || null, now, id)
    }
    res.json({ success: true, count: batch_ids.length })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/batches — List with filters ────────────────────────────────
app.get('/api/batches', (req, res) => {
  try {
    const { status, company_id, limit, type } = req.query
    let sql = `SELECT b.*, c.code as company_code
               FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id WHERE 1=1`
    const params = []
    if (status) { sql += ' AND b.status = ?'; params.push(status) }
    if (company_id) { sql += ' AND b.selected_company_id = ?'; params.push(parseInt(company_id)) }
    if (type) { sql += ' AND b.type = ?'; params.push(type) }
    sql += ' ORDER BY b.created_at DESC'
    if (limit) sql += ` LIMIT ${parseInt(limit)}`

    const batches = db.prepare(sql).all(...params)

    for (const batch of batches) {
      batch.items = db.prepare(
        `SELECT bi.*, c.code as company_code
         FROM bo_batch_items bi LEFT JOIN companies c ON c.id = bi.mapped_company_id
         WHERE bi.batch_id = ?`
      ).all(batch.id)
    }
    res.json(batches)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── DELETE /api/batch/:id ───────────────────────────────────────────────
app.delete('/api/batch/:id', (req, res) => {
  try {
    const batch = db.prepare('SELECT * FROM bo_batches WHERE id = ?').get(req.params.id)
    if (!batch) return res.status(404).json({ error: 'Batch not found' })
    if (batch.status === 'deducted') return res.status(400).json({ error: 'Cannot delete deducted batch' })
    db.prepare('DELETE FROM bo_batches WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── PUT/POST /api/batch-item/:id — Update item price (wrong pricing correction)
app.put('/api/batch-item/:id', updateBatchItem)
app.post('/api/batch-item/:id', updateBatchItem)
function updateBatchItem(req, res) {
  try {
    const item = db.prepare('SELECT * FROM bo_batch_items WHERE id = ?').get(req.params.id)
    if (!item) return res.status(404).json({ error: 'Item not found' })

    const { sell_price } = req.body
    const newPrice = parseFloat(sell_price) || 0
    const newTotal = Math.round(item.qty * newPrice * 100) / 100

    // Save original price if this is the first correction
    const origPrice = item.original_price != null ? item.original_price : item.sell_price
    const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })

    db.prepare('UPDATE bo_batch_items SET sell_price = ?, line_total = ?, original_price = ?, price_corrected_at = ? WHERE id = ?')
      .run(newPrice, newTotal, origPrice, now, req.params.id)

    // Record in price_corrections history
    const batch = db.prepare('SELECT selected_sup_desc, bo_number FROM bo_batches WHERE id = ?').get(item.batch_id)
    db.prepare(
      `INSERT INTO price_corrections (barcode, prod_desc, supplier_desc, bo_number, original_price, corrected_price, corrected_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
    ).run(item.barcode, item.prod_desc, batch?.selected_sup_desc || null, batch?.bo_number || null, origPrice, newPrice, now)

    // Recalculate batch total
    const batchItems = db.prepare('SELECT line_total FROM bo_batch_items WHERE batch_id = ?').all(item.batch_id)
    const batchTotal = Math.round(batchItems.reduce((s, i) => s + (parseFloat(i.line_total) || 0), 0) * 100) / 100
    db.prepare('UPDATE bo_batches SET total_amount = ? WHERE id = ?').run(batchTotal, item.batch_id)

    res.json({ success: true, sell_price: newPrice, line_total: newTotal, batch_total: batchTotal })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}

// ── GET /api/print/batch/:id — Generate 80mm thermal print HTML ─────────
app.get('/api/print/batch/:id', (req, res) => {
  try {
    const batch = db.prepare(
      `SELECT b.*, c.code as company_code
       FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id
       WHERE b.id = ?`
    ).get(req.params.id)
    if (!batch) return res.status(404).json({ error: 'Batch not found' })

    const items = db.prepare(
      `SELECT bi.*, c.code as company_code
       FROM bo_batch_items bi LEFT JOIN companies c ON c.id = bi.mapped_company_id
       WHERE bi.batch_id = ?`
    ).all(req.params.id)

    const fmt = n => parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

    const typeLabels = { bo: 'BAD ORDER', pullout: 'PULLOUT', order_slip: 'ORDER SLIP' }
    const typePrefixes = { bo: 'BO#', pullout: 'PLO#', order_slip: 'OS#' }
    const printTitle = typeLabels[batch.type] || 'BAD ORDER'
    const printPrefix = typePrefixes[batch.type] || 'BO#'

    const itemRows = items.map(item => `
      <tr${item.is_mismatched ? ' style="color:#888"' : ''}>
        <td style="padding:0.3mm 0;font-size:9pt">${item.prod_desc || '—'}</td>
        <td style="text-align:center;padding:0.3mm 0;font-size:9pt;width:22px">${item.qty}</td>
        <td style="text-align:right;padding:0.3mm 0;font-size:9pt;width:45px">${fmt(item.sell_price)}</td>
        <td style="text-align:right;padding:0.3mm 0;font-size:9pt;width:50px">${fmt(item.line_total)}</td>
      </tr>
      ${item.company_code && item.company_code !== (batch.company_code || '') ? `<tr><td colspan="4" style="font-size:7pt;color:#888;padding:0 0 0.3mm 1mm">↳ ${item.company_code}</td></tr>` : ''}
    `).join('')

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width:58mm; font-family:'Consolas','Courier New',monospace; font-size:9pt; margin:1mm 1mm 1mm 1mm; color:#000; line-height:1.2; font-weight:400; }
  .center { text-align:center; }
  .amt { text-align:right; font-variant-numeric:tabular-nums; }
  .divider { border-top:1px dashed #000; margin:1.5mm 0; }
  .divider-solid { border-top:2px solid #000; margin:1.5mm 0; }
  table { width:100%; border-collapse:collapse; }
  td { padding:0.5mm 0; vertical-align:top; }
  @media print { @page { size:80mm auto; margin:0; } }
</style></head>
<body>
  <div class="center" style="margin-bottom:2mm">
    <div style="font-size:10pt;font-weight:700;margin-bottom:0.5mm">CMH TRADING CORP.</div>
    <div style="font-size:11pt;font-weight:700;margin-bottom:0.5mm">${printTitle}</div>
    ${batch.bo_number ? `<div style="font-size:9pt">${printPrefix} ${batch.bo_number}</div>` : ''}
    <div style="font-size:8pt;margin-top:0.5mm">${batch.bo_date || batch.created_at?.split(' ')[0] || '—'}</div>
  </div>
  <div class="divider-solid"></div>

  <table style="margin-bottom:1.5mm">
    <tr><td style="font-size:8pt;width:35%">Supplier</td><td style="font-size:9pt;text-align:right">${batch.selected_sup_desc || '—'}</td></tr>
    ${batch.company_code ? `<tr><td style="font-size:8pt">Company</td><td style="font-size:8pt;text-align:right">${batch.company_code}</td></tr>` : ''}
  </table>

  <div class="divider"></div>

  <div style="font-size:8pt;margin:1mm 0 0.5mm;text-transform:uppercase;letter-spacing:0.5px">Items</div>
  <table>
    <thead>
      <tr style="border-bottom:1px solid #000">
        <td style="font-size:8pt;padding-bottom:0.5mm">Description</td>
        <td style="font-size:8pt;text-align:center;padding-bottom:0.5mm">Qty</td>
        <td style="font-size:8pt;text-align:right;padding-bottom:0.5mm">Price</td>
        <td style="font-size:8pt;text-align:right;padding-bottom:0.5mm">Total</td>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <div style="border-top:2px solid #000;border-bottom:2px solid #000;padding:1.5mm 0;margin:1.5mm 0;display:flex;justify-content:space-between;align-items:center">
    <span style="font-size:10pt;font-weight:700">TOTAL</span>
    <span style="font-size:11pt;font-weight:700;text-align:right">P${fmt(batch.total_amount)}</span>
  </div>

  <div style="font-size:8pt;color:#666;text-align:center;margin-top:2mm">${batch.item_count} item(s) &middot; ${batch.status}</div>

  <script>window.onload=function(){window.print()}</script>
</body></html>`

    res.json({ html })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/wrong-prices — Items with corrected prices ─────────────────
app.get('/api/wrong-prices', (req, res) => {
  try {
    const items = db.prepare(
      `SELECT bi.*, b.selected_sup_desc, b.bo_number, b.bo_date, b.created_at as batch_date
       FROM bo_batch_items bi
       JOIN bo_batches b ON b.id = bi.batch_id
       WHERE bi.original_price IS NOT NULL AND bi.original_price != bi.sell_price
       ORDER BY bi.price_corrected_at DESC`
    ).all()

    // Check current DBF prices to see if already fixed
    let products = null
    try { products = getProductData() } catch {}
    if (products) {
      for (const item of items) {
        const p = products.find(pr => (pr.PROD_CODE || '').trim().toUpperCase() === item.barcode.toUpperCase() || (pr.ITEM_CODE || '').trim().toUpperCase() === item.barcode.toUpperCase())
        item.current_dbf_price = p ? (p.UNIT_COST || p.SELL_PRICE || null) : null
        item.is_fixed = item.current_dbf_price != null && Math.abs(item.current_dbf_price - item.sell_price) < 0.01
      }
    }

    res.json(items)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/print/wrong-prices — Print wrong price report ──────────────
app.get('/api/print/wrong-prices', (req, res) => {
  try {
    const items = db.prepare(
      `SELECT bi.*, b.selected_sup_desc, b.bo_number, b.bo_date
       FROM bo_batch_items bi
       JOIN bo_batches b ON b.id = bi.batch_id
       WHERE bi.original_price IS NOT NULL AND bi.original_price != bi.sell_price
       ORDER BY b.selected_sup_desc, bi.price_corrected_at DESC`
    ).all()

    const fmt = n => parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

    const rows = items.map(item => `
      <tr>
        <td style="padding:0.5mm 0;font-size:8pt">${item.barcode}</td>
        <td style="padding:0.5mm 0;font-size:8pt">${item.prod_desc || '—'}</td>
        <td style="text-align:right;padding:0.5mm 0;font-size:8pt;text-decoration:line-through;color:#888">${fmt(item.original_price)}</td>
        <td style="text-align:right;padding:0.5mm 0;font-size:8pt;font-weight:700;color:#d9534f">${fmt(item.sell_price)}</td>
      </tr>
      <tr><td colspan="4" style="font-size:7pt;color:#888;padding:0 0 0.5mm 1mm">${item.selected_sup_desc || ''}${item.bo_number ? ' — ' + item.bo_number : ''}</td></tr>
    `).join('')

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:58mm;font-family:Arial,sans-serif;font-size:9pt;margin:1mm 1mm;color:#000;line-height:1.2}
  table{width:100%;border-collapse:collapse}
  @media print{@page{size:80mm auto;margin:0}}
</style></head>
<body>
  <div style="text-align:center;margin-bottom:2mm">
    <h2 style="font-size:11pt;font-weight:800;color:#d9534f;letter-spacing:0.5px;margin-bottom:0.5mm">WRONG PRICE REPORT</h2>
    <div style="font-size:8pt;color:#666">${items.length} item(s) corrected</div>
  </div>
  <div style="border-top:2px solid #d9534f;margin:1.5mm 0"></div>
  <table>
    <thead>
      <tr style="border-bottom:1px solid #000">
        <td style="font-weight:700;font-size:7pt;padding-bottom:0.5mm">Barcode</td>
        <td style="font-weight:700;font-size:7pt;padding-bottom:0.5mm">Product</td>
        <td style="font-weight:700;font-size:7pt;text-align:right;padding-bottom:0.5mm">Was</td>
        <td style="font-weight:700;font-size:7pt;text-align:right;padding-bottom:0.5mm">Actual</td>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <script>window.onload=function(){window.print()}</script>
</body></html>`

    res.json({ html })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/print/price-tags — Generate price tag print HTML ─────────
app.post('/api/print/price-tags', (req, res) => {
  try {
    const { items } = req.body
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'No items to print' })

    const fmt = n => parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

    const tags = items.map(item => {
      const rows = []
      for (let i = 0; i < (item.qty || 1); i++) {
        rows.push(`
      <div class="tag">
        <div class="price">${fmt(item.sell_price)}</div>
        <div class="desc">${(item.prod_desc || '—').toUpperCase()}</div>
      </div>`)
      }
      return rows.join('')
    }).join('')

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:58mm;font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;margin:0;color:#000;line-height:1.1}
  .tag{padding:2mm 1mm;border-bottom:1px dashed #000;page-break-inside:avoid}
  .price{font-size:28pt;font-weight:900;text-align:center;margin-bottom:1mm;letter-spacing:0.5px}
  .desc{font-size:11pt;font-weight:700;text-align:center;line-height:1.25;word-wrap:break-word}
  @media print{@page{size:80mm auto;margin:0}}
</style></head>
<body>
  ${tags}
  <script>window.onload=function(){window.print()}</script>
</body></html>`

    res.json({ html })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/wrong-prices/clear/:id — Resolve price correction ─────────
app.post('/api/wrong-prices/clear/:id', (req, res) => {
  try {
    const item = db.prepare('SELECT * FROM bo_batch_items WHERE id = ?').get(req.params.id)
    if (!item) return res.status(404).json({ error: 'Item not found' })

    // Check current product.dbf price
    let currentDbfPrice = null
    try {
      const products = getProductData()
      const product = products.find(p => (p.PROD_CODE || '').trim().toUpperCase() === item.barcode.toUpperCase() || (p.ITEM_CODE || '').trim().toUpperCase() === item.barcode.toUpperCase())
      if (product) currentDbfPrice = product.UNIT_COST || product.SELL_PRICE || null
    } catch {}

    // Mark correction as resolved in history
    const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
    db.prepare(
      `UPDATE price_corrections SET status = 'resolved', current_dbf_price = ?, resolved_at = ?
       WHERE barcode = ? AND status = 'pending'`
    ).run(currentDbfPrice, now, item.barcode)

    // Clear flag from batch item
    db.prepare('UPDATE bo_batch_items SET original_price = NULL, price_corrected_at = NULL WHERE id = ?')
      .run(req.params.id)

    res.json({ success: true, current_dbf_price: currentDbfPrice })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/price-history — All price corrections (resolved + pending) ─
app.get('/api/price-history', (req, res) => {
  try {
    const items = db.prepare('SELECT * FROM price_corrections ORDER BY created_at DESC').all()
    res.json(items)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/custom-suppliers ────────────────────────────────────────────
app.get('/api/custom-suppliers', (req, res) => {
  try {
    const { status } = req.query
    let sql = 'SELECT * FROM custom_suppliers'
    const params = []
    if (status) { sql += ' WHERE status = ?'; params.push(status) }
    sql += ' ORDER BY created_at DESC'
    res.json(db.prepare(sql).all(...params))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/custom-suppliers — Register a new custom supplier ─────────
app.post('/api/custom-suppliers', (req, res) => {
  try {
    const { name } = req.body
    if (!name || !name.trim()) return res.status(400).json({ error: 'name required' })
    const trimmed = name.trim().toUpperCase()
    // Check if already exists (pending or otherwise)
    const existing = db.prepare('SELECT * FROM custom_suppliers WHERE UPPER(name) = ?').get(trimmed)
    if (existing) return res.json(existing)
    const result = db.prepare('INSERT INTO custom_suppliers (name) VALUES (?)').run(trimmed)
    res.json({ id: Number(result.lastInsertRowid), name: trimmed, status: 'pending' })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── PUT /api/custom-suppliers/:id — Map to actual supplier or mark new ──
app.put('/api/custom-suppliers/:id', (req, res) => {
  try {
    const cs = db.prepare('SELECT * FROM custom_suppliers WHERE id = ?').get(req.params.id)
    if (!cs) return res.status(404).json({ error: 'Not found' })
    const { status, mapped_sup_code, mapped_sup_desc } = req.body
    if (status === 'mapped' && mapped_sup_code) {
      db.prepare('UPDATE custom_suppliers SET status = ?, mapped_sup_code = ?, mapped_sup_desc = ? WHERE id = ?')
        .run('mapped', mapped_sup_code, mapped_sup_desc || null, req.params.id)
    } else if (status === 'new_customer') {
      db.prepare('UPDATE custom_suppliers SET status = ? WHERE id = ?')
        .run('new_customer', req.params.id)
    }
    res.json(db.prepare('SELECT * FROM custom_suppliers WHERE id = ?').get(req.params.id))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── DELETE /api/custom-suppliers/:id ────────────────────────────────────
app.delete('/api/custom-suppliers/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM custom_suppliers WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/clear-cache ───────────────────────────────────────────────
app.post('/api/clear-cache', (req, res) => {
  productCache = null
  productCacheTime = 0
  supplierCache = null
  supplierCacheTime = 0
  res.json({ success: true })
})

// ── GET /api/settings ───────────────────────────────────────────────────
app.get('/api/settings', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM settings').all()
    const settings = {}
    rows.forEach(r => { settings[r.key] = r.value })
    res.json(settings)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/settings ──────────────────────────────────────────────────
app.post('/api/settings', (req, res) => {
  try {
    const { key, value } = req.body
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ════════════════════════════════════════════════════════════════════════
// ── RECEIPT ENCODING + INVENTORY ────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════

const round2 = n => Math.round((parseFloat(n) || 0) * 100) / 100

// ── POST /api/products/sync — Mirror Product.DBF + Supplier.DBF locally ─
app.post('/api/products/sync', (req, res) => {
  try {
    const now = new Date().toISOString()

    // Products
    const productPath = getProductDbfPath()
    const { records: prodRecords } = readDbf(productPath)
    const upsertProduct = db.prepare(`
      INSERT INTO products (prod_code, item_code, prod_desc, sup_code, unit_cost, sell_price,
                            uom_base, uom_pack, pack_qty, taxable, vat_rate, min_stock, max_stock, last_synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(prod_code) DO UPDATE SET
        item_code      = excluded.item_code,
        prod_desc      = excluded.prod_desc,
        sup_code       = excluded.sup_code,
        unit_cost      = excluded.unit_cost,
        sell_price     = excluded.sell_price,
        uom_base       = excluded.uom_base,
        uom_pack       = excluded.uom_pack,
        pack_qty       = excluded.pack_qty,
        taxable        = excluded.taxable,
        vat_rate       = excluded.vat_rate,
        min_stock      = excluded.min_stock,
        max_stock      = excluded.max_stock,
        last_synced_at = excluded.last_synced_at
    `)

    // Suppliers
    const supplierPath = getSupplierDbfPath()
    let supRecords = []
    try { supRecords = readDbf(supplierPath).records } catch (e) { console.warn('supplier.dbf read failed:', e.message) }
    const upsertSupplier = db.prepare(`
      INSERT INTO pos_suppliers (sup_code, sup_desc, last_synced_at)
      VALUES (?, ?, ?)
      ON CONFLICT(sup_code) DO UPDATE SET
        sup_desc       = excluded.sup_desc,
        last_synced_at = excluded.last_synced_at
    `)

    const trx = db.transaction(() => {
      let prodCount = 0, supCount = 0
      for (const r of prodRecords) {
        const code = (r.PROD_CODE || '').trim()
        if (!code) continue
        upsertProduct.run(
          code,
          (r.ITEM_CODE || '').trim() || null,
          (r.PROD_DESC1 || '').trim() || null,
          (r.SUP_CODE || '').trim() || null,
          parseFloat(r.UNIT_COST) || 0,
          parseFloat(r.SELL_PRICE) || 0,
          (r.UOM_CODE || '').trim() || null,
          (r.UOM_CODE1 || '').trim() || null,
          parseFloat(r.UOM_QTY1) || 0,
          r.TAXABLE ? 1 : 0,
          parseFloat(r.VAT) || 0,
          parseFloat(r.MIN_STOCK) || 0,
          parseFloat(r.MAX_STOCK) || 0,
          now,
        )
        prodCount++
      }
      for (const r of supRecords) {
        const code = (r.SUP_CODE || '').trim()
        if (!code) continue
        upsertSupplier.run(code, (r.SUP_DESC || '').trim() || null, now)
        supCount++
      }
      return { prodCount, supCount }
    })

    const counts = trx()

    // Auto-seed Fiberworld profile (idempotent) if a Fiberworld supplier exists
    try {
      const fw = db.prepare("SELECT sup_code FROM pos_suppliers WHERE UPPER(sup_desc) LIKE '%FIBER%' LIMIT 1").get()
      if (fw) {
        db.prepare(`INSERT OR IGNORE INTO supplier_receipt_profiles
          (sup_code, vat_mode, vat_rate, default_discount_pct, has_header_discount, default_unit_mode, item_lookup_priority)
          VALUES (?, 'exclusive', 12, 13.6, 1, 'case', 'item_code,barcode,name')`).run(fw.sup_code)
      }
    } catch {}

    res.json({ success: true, products: counts.prodCount, suppliers: counts.supCount, synced_at: now })
  } catch (err) {
    console.error('Sync error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/products/sync-status ───────────────────────────────────────
app.get('/api/products/sync-status', (req, res) => {
  try {
    const p = db.prepare('SELECT MAX(last_synced_at) as last_sync, COUNT(*) as count FROM products').get()
    const s = db.prepare('SELECT COUNT(*) as count FROM pos_suppliers').get()
    res.json({ last_sync: p?.last_sync || null, count: p?.count || 0, supplier_count: s?.count || 0 })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/pos-suppliers — Local mirror of supplier.dbf ───────────────
app.get('/api/pos-suppliers', (req, res) => {
  try {
    res.json(db.prepare('SELECT * FROM pos_suppliers ORDER BY sup_desc').all())
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── GET /api/receipts/lookup-product?q=...&sup_code=...&mode=... ────────
// Lookup priority (when sup_code is given):
//   1. supplier_product_codes for THIS supplier (= the receipt code mapping)
//   2. profile-defined order (barcode / item_code / name)
app.get('/api/receipts/lookup-product', (req, res) => {
  const { q, sup_code, mode } = req.query
  if (!q || !q.trim()) return res.status(400).json({ error: 'q required' })
  const term = q.trim().toUpperCase()

  try {
    // Step 1: receipt-code lookup (supplier-specific) — only if sup_code given
    if (sup_code) {
      const spc = db.prepare(`
        SELECT p.*, spc.case_qty as supplier_case_qty, spc.receipt_code as matched_receipt_code
        FROM supplier_product_codes spc
        JOIN products p ON p.prod_code = spc.barcode
        WHERE spc.sup_code = ? AND UPPER(spc.receipt_code) = ?
        LIMIT 1`).get(sup_code, term)
      if (spc) return res.json([spc])
    }

    // Step 2: profile-defined fallbacks
    const tryByItemCode = () => db.prepare(
      `SELECT * FROM products WHERE UPPER(item_code) = ? LIMIT 10`).all(term)
    const tryByBarcode = () => {
      const variants = [term]
      if (/^\d{13}$/.test(term)) variants.push(term.slice(0, 12))
      const stripped = term.replace(/^0+/, '')
      if (stripped && stripped !== term) variants.push(stripped)
      const placeholders = variants.map(() => '?').join(',')
      return db.prepare(`SELECT * FROM products WHERE UPPER(prod_code) IN (${placeholders}) LIMIT 10`).all(...variants)
    }
    const tryByName = () => db.prepare(
      `SELECT * FROM products WHERE UPPER(prod_desc) LIKE ? ORDER BY prod_desc LIMIT 20`).all(`%${term}%`)

    const order = (mode || 'barcode,item_code,name').split(',').map(s => s.trim())
    const lookups = { barcode: tryByBarcode, item_code: tryByItemCode, name: tryByName }
    let rows = []
    for (const m of order) {
      if (lookups[m]) rows = lookups[m]()
      if (rows.length) break
    }
    if (!rows.length) return res.status(404).json({ error: `No product found: ${q}` })
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/supplier-profile/:supCode ──────────────────────────────────
app.get('/api/supplier-profile/:supCode', (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM supplier_receipt_profiles WHERE sup_code = ?').get(req.params.supCode)
    if (row) return res.json(row)
    res.json({
      sup_code:             req.params.supCode,
      vat_mode:             'exclusive',
      vat_rate:             12,
      default_discount_pct: 0,
      has_header_discount:  0,
      default_unit_mode:    'pcs',
      item_lookup_priority: 'barcode,item_code,name',
    })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── PUT /api/supplier-profile/:supCode ──────────────────────────────────
app.put('/api/supplier-profile/:supCode', (req, res) => {
  try {
    const { vat_mode, vat_rate, default_discount_pct, has_header_discount, default_unit_mode, item_lookup_priority } = req.body
    const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
    db.prepare(`INSERT INTO supplier_receipt_profiles
      (sup_code, vat_mode, vat_rate, default_discount_pct, has_header_discount, default_unit_mode, item_lookup_priority, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(sup_code) DO UPDATE SET
        vat_mode             = excluded.vat_mode,
        vat_rate             = excluded.vat_rate,
        default_discount_pct = excluded.default_discount_pct,
        has_header_discount  = excluded.has_header_discount,
        default_unit_mode    = excluded.default_unit_mode,
        item_lookup_priority = excluded.item_lookup_priority,
        updated_at           = excluded.updated_at`).run(
      req.params.supCode,
      vat_mode || 'exclusive',
      parseFloat(vat_rate) || 12,
      parseFloat(default_discount_pct) || 0,
      has_header_discount ? 1 : 0,
      default_unit_mode || 'pcs',
      item_lookup_priority || 'barcode,item_code,name',
      now,
    )
    res.json(db.prepare('SELECT * FROM supplier_receipt_profiles WHERE sup_code = ?').get(req.params.supCode))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Receipt math helper ─────────────────────────────────────────────────
function computeReceiptTotals({ items, vat_mode, vat_rate, discount_pct }) {
  const subtotal    = (items || []).reduce((s, i) => s + ((parseFloat(i.input_qty) || 0) * (parseFloat(i.unit_price) || 0)), 0)
  const dpct        = parseFloat(discount_pct) || 0
  const vrate       = parseFloat(vat_rate) || 0
  const discountAmt = subtotal * (dpct / 100)
  const net         = subtotal - discountAmt
  let vatAmt = 0, computedTotal = net
  if (vat_mode === 'exclusive') { vatAmt = net * (vrate / 100); computedTotal = net + vatAmt }
  else if (vat_mode === 'inclusive') { vatAmt = net - (net / (1 + vrate / 100)); computedTotal = net }
  return { subtotal: round2(subtotal), discountAmt: round2(discountAmt), net: round2(net), vatAmt: round2(vatAmt), computedTotal: round2(computedTotal) }
}

// ── POST /api/receipts — Create draft ───────────────────────────────────
app.post('/api/receipts', (req, res) => {
  try {
    const { sup_code, sup_desc, receipt_no, receipt_date, vat_mode, vat_rate, discount_pct, items, typed_total } = req.body

    const trx = db.transaction(() => {
      const t = computeReceiptTotals({ items, vat_mode, vat_rate, discount_pct })
      const variance = typed_total != null && typed_total !== '' ? round2(parseFloat(typed_total) - t.computedTotal) : 0

      const result = db.prepare(`INSERT INTO receipts
        (sup_code, sup_desc, receipt_no, receipt_date, vat_mode, vat_rate, discount_pct,
         subtotal, discount_amt, net, vat_amt, computed_total, typed_total, variance, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`).run(
        sup_code || null, sup_desc || null, receipt_no || null, receipt_date || null,
        vat_mode || 'exclusive', parseFloat(vat_rate) || 0, parseFloat(discount_pct) || 0,
        t.subtotal, t.discountAmt, t.net, t.vatAmt, t.computedTotal,
        typed_total != null && typed_total !== '' ? round2(typed_total) : null, variance,
      )
      const receiptId = Number(result.lastInsertRowid)

      const dpct = parseFloat(discount_pct) || 0
      const discountFactor = 1 - (dpct / 100)
      const insertItem = db.prepare(`INSERT INTO receipt_items
        (receipt_id, barcode, item_code, prod_desc, input_qty, input_unit, case_qty, qty_pcs, unit_price, unit_cost_net, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

      for (const item of (items || [])) {
        const inputQty  = parseFloat(item.input_qty) || 0
        const caseQty   = parseFloat(item.case_qty) || 1
        const inputUnit = item.input_unit || 'pcs'
        const qtyPcs    = inputUnit === 'case' ? inputQty * caseQty : inputQty
        const unitPrice = parseFloat(item.unit_price) || 0
        const perPcDivisor = inputUnit === 'case' ? (caseQty || 1) : 1
        const unitCostNet  = (unitPrice * discountFactor) / perPcDivisor
        const lineTotal    = round2(inputQty * unitPrice)

        insertItem.run(receiptId, item.barcode, item.item_code || null, item.prod_desc || null,
          inputQty, inputUnit, caseQty, qtyPcs, unitPrice, round2(unitCostNet), lineTotal)
      }
      return receiptId
    })

    const id = trx()
    const receipt = db.prepare('SELECT * FROM receipts WHERE id = ?').get(id)
    receipt.items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(id)
    res.json(receipt)
  } catch (err) {
    console.error('Create receipt error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── PUT /api/receipts/:id — Replace a draft (edit) ──────────────────────
app.put('/api/receipts/:id', (req, res) => {
  try {
    const trx = db.transaction(() => {
      const existing = db.prepare('SELECT status FROM receipts WHERE id = ?').get(req.params.id)
      if (!existing) throw new Error('Receipt not found')
      if (existing.status !== 'draft') throw new Error(`Only drafts can be edited (this is ${existing.status})`)

      const { sup_code, sup_desc, receipt_no, receipt_date, vat_mode, vat_rate, discount_pct, items, typed_total } = req.body
      const t = computeReceiptTotals({ items, vat_mode, vat_rate, discount_pct })
      const variance = typed_total != null && typed_total !== '' ? round2(parseFloat(typed_total) - t.computedTotal) : 0

      db.prepare(`UPDATE receipts SET
        sup_code = ?, sup_desc = ?, receipt_no = ?, receipt_date = ?,
        vat_mode = ?, vat_rate = ?, discount_pct = ?,
        subtotal = ?, discount_amt = ?, net = ?, vat_amt = ?,
        computed_total = ?, typed_total = ?, variance = ?
        WHERE id = ?`).run(
        sup_code || null, sup_desc || null, receipt_no || null, receipt_date || null,
        vat_mode || 'exclusive', parseFloat(vat_rate) || 0, parseFloat(discount_pct) || 0,
        t.subtotal, t.discountAmt, t.net, t.vatAmt, t.computedTotal,
        typed_total != null && typed_total !== '' ? round2(typed_total) : null, variance,
        req.params.id,
      )

      db.prepare('DELETE FROM receipt_items WHERE receipt_id = ?').run(req.params.id)
      const dpct = parseFloat(discount_pct) || 0
      const discountFactor = 1 - (dpct / 100)
      const insertItem = db.prepare(`INSERT INTO receipt_items
        (receipt_id, barcode, item_code, prod_desc, input_qty, input_unit, case_qty, qty_pcs, unit_price, unit_cost_net, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      for (const item of (items || [])) {
        const inputQty  = parseFloat(item.input_qty) || 0
        const caseQty   = parseFloat(item.case_qty) || 1
        const inputUnit = item.input_unit || 'pcs'
        const qtyPcs    = inputUnit === 'case' ? inputQty * caseQty : inputQty
        const unitPrice = parseFloat(item.unit_price) || 0
        const perPcDivisor = inputUnit === 'case' ? (caseQty || 1) : 1
        const unitCostNet  = (unitPrice * discountFactor) / perPcDivisor
        const lineTotal    = round2(inputQty * unitPrice)
        insertItem.run(req.params.id, item.barcode, item.item_code || null, item.prod_desc || null,
          inputQty, inputUnit, caseQty, qtyPcs, unitPrice, round2(unitCostNet), lineTotal)
      }
    })
    trx()
    const r = db.prepare('SELECT * FROM receipts WHERE id = ?').get(req.params.id)
    r.items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(req.params.id)
    res.json(r)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/receipts/:id/post — Lock draft, write movements, log cost drift ──
app.post('/api/receipts/:id/post', (req, res) => {
  try {
    let mismatchCount = 0
    const trx = db.transaction(() => {
      const receipt = db.prepare('SELECT * FROM receipts WHERE id = ?').get(req.params.id)
      if (!receipt) throw new Error('Receipt not found')
      if (receipt.status !== 'draft') throw new Error(`Receipt is ${receipt.status}, cannot post`)

      const items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(req.params.id)
      const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
      const insertMovement = db.prepare(`INSERT INTO stock_movements
        (barcode, qty, unit_cost, source, source_ref) VALUES (?, ?, ?, 'receipt', ?)`)
      const updateOnHand = db.prepare(`UPDATE products SET local_on_hand = COALESCE(local_on_hand, 0) + ? WHERE prod_code = ?`)
      const productLookup = db.prepare('SELECT unit_cost FROM products WHERE prod_code = ?')
      const insertMismatch = db.prepare(`INSERT INTO cost_mismatches
        (receipt_id, receipt_no, barcode, prod_desc, sup_code, sup_desc,
         pos_unit_cost, receipt_unit_price, receipt_input_unit, receipt_case_qty, receipt_unit_cost_net, variance)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

      for (const item of items) {
        insertMovement.run(item.barcode, item.qty_pcs, item.unit_cost_net, String(req.params.id))
        updateOnHand.run(item.qty_pcs, item.barcode)

        // Cost-drift detection: round our per-pc cost to POS precision (2 decimals),
        // then compare. POS only stores 2 decimals, so sub-cent diffs are just receipt rounding noise.
        const product = productLookup.get(item.barcode)
        const posCost = round2(parseFloat(product?.unit_cost) || 0)
        const ourCostRaw = parseFloat(item.unit_cost_net) || 0
        const ourCost = round2(ourCostRaw)
        const variance = round2(ourCost - posCost)
        if (ourCostRaw > 0 && Math.abs(variance) >= 0.01) {
          insertMismatch.run(
            req.params.id, receipt.receipt_no, item.barcode, item.prod_desc,
            receipt.sup_code, receipt.sup_desc,
            posCost, parseFloat(item.unit_price) || 0, item.input_unit, item.case_qty,
            ourCost, variance,
          )
          mismatchCount++
        }
      }
      db.prepare('UPDATE receipts SET status = ?, posted_at = ? WHERE id = ?').run('posted', now, req.params.id)
    })
    trx()
    res.json({ success: true, mismatches: mismatchCount })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/cost-mismatches — List drift entries ───────────────────────
app.get('/api/cost-mismatches', (req, res) => {
  try {
    const { status } = req.query
    let sql = `SELECT * FROM cost_mismatches WHERE 1=1`
    const params = []
    if (status) { sql += ' AND status = ?'; params.push(status) }
    sql += ' ORDER BY created_at DESC LIMIT 200'
    const rows = db.prepare(sql).all(...params)
    // Enrich with current POS unit_cost so user sees if it's already updated
    for (const r of rows) {
      const p = db.prepare('SELECT unit_cost FROM products WHERE prod_code = ?').get(r.barcode)
      r.current_pos_unit_cost = p?.unit_cost ?? null
      r.is_now_resolved = p && Math.abs((p.unit_cost || 0) - (r.receipt_unit_cost_net || 0)) < 0.05
    }
    res.json(rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── POST /api/cost-mismatches/:id/resolve ───────────────────────────────
app.post('/api/cost-mismatches/:id/resolve', (req, res) => {
  try {
    const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
    db.prepare(`UPDATE cost_mismatches SET status = 'resolved', resolved_at = ? WHERE id = ?`).run(now, req.params.id)
    res.json({ success: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── POST /api/receipts/:id/void — Reverse a posted receipt ──────────────
app.post('/api/receipts/:id/void', (req, res) => {
  try {
    const trx = db.transaction(() => {
      const receipt = db.prepare('SELECT * FROM receipts WHERE id = ?').get(req.params.id)
      if (!receipt) throw new Error('Receipt not found')
      if (receipt.status === 'voided') throw new Error('Already voided')
      const now = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })

      if (receipt.status === 'posted') {
        const items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(req.params.id)
        const insertMovement = db.prepare(`INSERT INTO stock_movements
          (barcode, qty, unit_cost, source, source_ref) VALUES (?, ?, ?, 'receipt', ?)`)
        const updateOnHand = db.prepare(`UPDATE products SET local_on_hand = COALESCE(local_on_hand, 0) + ? WHERE prod_code = ?`)
        for (const item of items) {
          insertMovement.run(item.barcode, -item.qty_pcs, item.unit_cost_net, `void-${req.params.id}`)
          updateOnHand.run(-item.qty_pcs, item.barcode)
        }
      }
      db.prepare('UPDATE receipts SET status = ?, voided_at = ? WHERE id = ?').run('voided', now, req.params.id)
    })
    trx()
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── DELETE /api/receipts/:id — Delete a draft (only) ────────────────────
app.delete('/api/receipts/:id', (req, res) => {
  try {
    const r = db.prepare('SELECT * FROM receipts WHERE id = ?').get(req.params.id)
    if (!r) return res.status(404).json({ error: 'Not found' })
    if (r.status !== 'draft') return res.status(400).json({ error: `Cannot delete a ${r.status} receipt — void it instead` })
    db.prepare('DELETE FROM receipts WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/receipts — List ────────────────────────────────────────────
app.get('/api/receipts', (req, res) => {
  try {
    const { status, sup_code, limit } = req.query
    let sql = `SELECT * FROM receipts WHERE 1=1`
    const params = []
    if (status)   { sql += ' AND status = ?';   params.push(status) }
    if (sup_code) { sql += ' AND sup_code = ?'; params.push(sup_code) }
    sql += ' ORDER BY created_at DESC'
    if (limit) sql += ` LIMIT ${parseInt(limit)}`
    res.json(db.prepare(sql).all(...params))
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── GET /api/receipts/:id — Receipt with items ──────────────────────────
app.get('/api/receipts/:id', (req, res) => {
  try {
    const r = db.prepare(`SELECT * FROM receipts WHERE id = ?`).get(req.params.id)
    if (!r) return res.status(404).json({ error: 'Not found' })
    r.items = db.prepare('SELECT * FROM receipt_items WHERE receipt_id = ?').all(req.params.id)
    res.json(r)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ════════════════════════════════════════════════════════════════════════
// ── BO.MDB IMPORTER (one-time bootstrap) ────────────────────────────────
// ════════════════════════════════════════════════════════════════════════

function getBoMdbPath() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'bo_mdb_path'").get()
    if (row) return row.value
  } catch {}
  return DEFAULT_BO_MDB
}

function readBoReceivedDb() {
  const MDBReader = require('mdb-reader').default
  const fs = require('fs')
  const buf = fs.readFileSync(getBoMdbPath())
  const reader = new MDBReader(buf)
  return reader.getTable('ReceivedDB').getData()
}

// ── GET /api/bo-mdb/companies — Unique Company strings + their alias ────
app.get('/api/bo-mdb/companies', (req, res) => {
  try {
    const rows = readBoReceivedDb()
    const seen = new Map() // bo_company → count
    for (const r of rows) {
      const c = (r.Company || '').trim()
      if (!c) continue
      seen.set(c, (seen.get(c) || 0) + 1)
    }
    const aliases = {}
    for (const a of db.prepare('SELECT * FROM bo_company_alias').all()) {
      aliases[a.bo_company] = a.sup_code
    }
    const list = [...seen.entries()].map(([bo_company, count]) => ({
      bo_company, count, sup_code: aliases[bo_company] || null,
    })).sort((a, b) => b.count - a.count)
    res.json(list)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── PUT /api/bo-mdb/alias — Save bo_company → sup_code mapping ──────────
app.put('/api/bo-mdb/alias', (req, res) => {
  try {
    const { bo_company, sup_code } = req.body
    if (!bo_company) return res.status(400).json({ error: 'bo_company required' })
    db.prepare(`INSERT INTO bo_company_alias (bo_company, sup_code) VALUES (?, ?)
                ON CONFLICT(bo_company) DO UPDATE SET sup_code = excluded.sup_code`).run(bo_company, sup_code || null)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/bo-mdb/import — Run the import ────────────────────────────
app.post('/api/bo-mdb/import', (req, res) => {
  try {
    const rows = readBoReceivedDb()
    const aliases = {}
    for (const a of db.prepare('SELECT * FROM bo_company_alias WHERE sup_code IS NOT NULL').all()) {
      aliases[a.bo_company] = a.sup_code
    }

    // Group by (Company, ReceiptCode), keep latest by petsa for case_qty + barcode
    const grouped = new Map()
    for (const r of rows) {
      const company = (r.Company || '').trim()
      const code    = (r.ReceiptCode || '').trim()
      const barcode = (r.barcode || '').trim()
      if (!company || !code || !barcode) continue
      const key = `${company}::${code}`
      const existing = grouped.get(key)
      const t = r.petsa ? new Date(r.petsa).getTime() : 0
      if (!existing || t > existing._t) {
        grouped.set(key, { company, code, barcode, qtycase: r.qtycase, _t: t })
      }
    }

    // Per-barcode most-common qtycase (for backfill)
    const byBarcode = new Map()
    for (const r of rows) {
      const barcode = (r.barcode || '').trim()
      const q = parseFloat(r.qtycase) || 0
      if (!barcode || q <= 0) continue
      if (!byBarcode.has(barcode)) byBarcode.set(barcode, {})
      byBarcode.get(barcode)[q] = (byBarcode.get(barcode)[q] || 0) + 1
    }

    let imported = 0, skipped_no_alias = 0, skipped_no_product = 0, backfilled = 0
    const unmappedCompanies = new Set()

    const upsertSpc = db.prepare(`INSERT INTO supplier_product_codes
      (sup_code, receipt_code, barcode, case_qty, source, updated_at)
      VALUES (?, ?, ?, ?, 'bo.mdb', datetime('now','localtime'))
      ON CONFLICT(sup_code, receipt_code) DO UPDATE SET
        barcode    = excluded.barcode,
        case_qty   = excluded.case_qty,
        source     = excluded.source,
        updated_at = excluded.updated_at`)

    const productExists = db.prepare('SELECT 1 FROM products WHERE prod_code = ?')
    const updateBackfill = db.prepare(`UPDATE products SET case_qty_override = ?
      WHERE prod_code = ? AND (pack_qty IS NULL OR pack_qty = 0) AND case_qty_override IS NULL`)

    const trx = db.transaction(() => {
      for (const g of grouped.values()) {
        const supCode = aliases[g.company]
        if (!supCode) {
          skipped_no_alias++
          unmappedCompanies.add(g.company)
          continue
        }
        if (!productExists.get(g.barcode)) {
          skipped_no_product++
          continue
        }
        upsertSpc.run(supCode, g.code, g.barcode, parseFloat(g.qtycase) || null)
        imported++
      }
      // Backfill case_qty_override
      for (const [barcode, counts] of byBarcode) {
        if (!productExists.get(barcode)) continue
        const sorted = Object.entries(counts).sort(([,a],[,b]) => b - a)
        const mostCommon = parseFloat(sorted[0][0])
        if (mostCommon > 0) {
          const r = updateBackfill.run(mostCommon, barcode)
          if (r.changes > 0) backfilled++
        }
      }
    })
    trx()

    res.json({
      success: true,
      imported, skipped_no_alias, skipped_no_product, backfilled,
      unmapped_companies: [...unmappedCompanies],
    })
  } catch (err) {
    console.error('bo.mdb import error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/bo-mdb/status — Quick status for the importer UI ───────────
app.get('/api/bo-mdb/status', (req, res) => {
  try {
    const fs = require('fs')
    const path = getBoMdbPath()
    const exists = fs.existsSync(path)
    const counts = db.prepare(`SELECT
      (SELECT COUNT(*) FROM supplier_product_codes) as total_mappings,
      (SELECT COUNT(*) FROM supplier_product_codes WHERE source='bo.mdb') as from_bo,
      (SELECT COUNT(*) FROM supplier_product_codes WHERE source='manual') as manual,
      (SELECT COUNT(*) FROM bo_company_alias WHERE sup_code IS NOT NULL) as aliases_set
    `).get()
    res.json({ path, exists, ...counts })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/bo-mdb/auto-map — Fuzzy-match unmapped bo.mdb → POS suppliers ─
app.post('/api/bo-mdb/auto-map', (req, res) => {
  try {
    const supplierPath = getSupplierDbfPath()
    let supRecords = []
    try { supRecords = readDbf(supplierPath).records } catch {}
    const sups = supRecords.map(r => ({
      sup_code: (r.SUP_CODE || '').trim(),
      sup_desc: (r.SUP_DESC || '').trim(),
    })).filter(s => s.sup_code && s.sup_desc)

    const norm = s => (s || '').toUpperCase().replace(/[.,()&\/\\\-]/g, ' ').replace(/\s+/g, ' ').trim()
    const stripParen = s => (s || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()

    const score = (boName, supName) => {
      const a = norm(boName), b = norm(supName)
      if (!a || !b) return 0
      if (a === b) return 100
      const aStripped = norm(stripParen(boName))
      if (aStripped === b) return 95
      if (a.includes(b) && b.length >= 8) return 85
      if (b.includes(a) && a.length >= 8) return 85
      if (aStripped.includes(b) && b.length >= 8) return 80
      if (b.includes(aStripped) && aStripped.length >= 8) return 80
      const aFirst = a.split(' ')[0], bFirst = b.split(' ')[0]
      if (aFirst.length >= 6 && aFirst === bFirst) return 50
      return 0
    }

    const rows = readBoReceivedDb()
    const seen = new Set()
    for (const r of rows) {
      const c = (r.Company || '').trim()
      if (c) seen.add(c)
    }
    const aliased = new Set(db.prepare('SELECT bo_company FROM bo_company_alias WHERE sup_code IS NOT NULL').all().map(r => r.bo_company))
    const unmapped = [...seen].filter(c => !aliased.has(c))

    const upsert = db.prepare(`INSERT INTO bo_company_alias (bo_company, sup_code) VALUES (?, ?)
      ON CONFLICT(bo_company) DO UPDATE SET sup_code = excluded.sup_code`)

    const proposals = []
    let mapped = 0
    for (const bo of unmapped) {
      const scored = sups.map(s => ({ ...s, sc: score(bo, s.sup_desc) })).filter(s => s.sc > 0)
      scored.sort((a, b) => b.sc - a.sc)
      const top = scored[0], second = scored[1]
      if (top && top.sc >= 80 && (!second || second.sc < top.sc)) {
        upsert.run(bo, top.sup_code)
        mapped++
        proposals.push({ bo, action: 'mapped', sup_code: top.sup_code, sup_desc: top.sup_desc, score: top.sc })
      } else {
        proposals.push({ bo, action: 'skipped', candidates: scored.slice(0, 3).map(s => ({ sup_code: s.sup_code, sup_desc: s.sup_desc, score: s.sc })) })
      }
    }
    res.json({ mapped, total_unmapped: unmapped.length, skipped: unmapped.length - mapped, proposals })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /api/supplier-product-codes — Manual link from Receiver UI ─────
app.post('/api/supplier-product-codes', (req, res) => {
  try {
    const { sup_code, receipt_code, barcode, case_qty } = req.body
    if (!sup_code || !receipt_code || !barcode) return res.status(400).json({ error: 'sup_code, receipt_code, barcode required' })
    db.prepare(`INSERT INTO supplier_product_codes
      (sup_code, receipt_code, barcode, case_qty, source, updated_at)
      VALUES (?, ?, ?, ?, 'manual', datetime('now','localtime'))
      ON CONFLICT(sup_code, receipt_code) DO UPDATE SET
        barcode    = excluded.barcode,
        case_qty   = excluded.case_qty,
        source     = excluded.source,
        updated_at = excluded.updated_at`).run(sup_code, receipt_code.trim(), barcode, parseFloat(case_qty) || null)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /api/inventory/:barcode — Product + recent movements ────────────
app.get('/api/inventory/:barcode', (req, res) => {
  try {
    const product = db.prepare('SELECT * FROM products WHERE prod_code = ?').get(req.params.barcode)
    if (!product) return res.status(404).json({ error: 'Product not found in local mirror' })
    const movements = db.prepare('SELECT * FROM stock_movements WHERE barcode = ? ORDER BY created_at DESC LIMIT 50').all(req.params.barcode)
    res.json({ product, movements })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── PUT /api/products/:barcode/case-qty-override ────────────────────────
app.put('/api/products/:barcode/case-qty-override', (req, res) => {
  try {
    const { case_qty } = req.body
    db.prepare('UPDATE products SET case_qty_override = ? WHERE prod_code = ?').run(parseFloat(case_qty) || null, req.params.barcode)
    res.json({ success: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Serve built client (single port) ────────────────────────────────────
const clientDist = path.join(__dirname, '..', 'client', 'dist')
const fs = require('fs')
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' })
    res.sendFile(path.join(clientDist, 'index.html'))
  })
} else {
  app.get('/', (req, res) => res.json({ message: 'BO Scanner API running (no client build found)' }))
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ BO Scanner running on http://0.0.0.0:${PORT}`)
})
