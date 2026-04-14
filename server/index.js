const express = require('express')
const cors = require('cors')
const db = require('./db')
const path = require('path')
const { readDbf } = require('./utils/dbf-reader')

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
  // Default: local ALTPOS path (POS terminal running this app)
  return 'C:\\ALTPOS\\DATA\\product.dbf'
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

// ── GET /api/pending?company_id=X or ?sup_codes=00018,00023 ─────────────
app.get('/api/pending', (req, res) => {
  try {
    const { company_id, sup_codes } = req.query
    let batches, items = []

    if (sup_codes) {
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
        batches = db.prepare(
          `SELECT b.*, c.code as company_code
           FROM bo_batches b LEFT JOIN companies c ON c.id = b.selected_company_id
           WHERE b.status = 'pending' ORDER BY b.created_at`
        ).all()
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
