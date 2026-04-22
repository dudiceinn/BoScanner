import { useState, useEffect, useRef } from 'react'
import axios from 'axios'

const fmt = n => parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ── Design tokens ───────────────────────────────────────────────────────
const C = {
  bg: '#0f1117', surface: '#1a1d27', surfaceHover: '#242836', surfaceAlt: '#141721',
  border: '#2a2e3a', borderLight: '#353a4a',
  text: '#e8eaf0', textDim: '#8b90a0', textMuted: '#555a6e',
  accent: '#4dabf7', accentDim: '#2a4a6b',
  green: '#51cf66', greenDim: '#1e3a24', greenBg: '#0d2818',
  red: '#ff6b6b', redDim: '#4a2020', redBg: '#2a1515',
  amber: '#ffd43b', amberDim: '#4a3a10', amberBg: '#2a2210',
  white: '#ffffff',
}
const font = "'Consolas', 'Cascadia Code', 'SF Mono', monospace"
const fontUI = "'Segoe UI', 'Calibri', sans-serif"

export default function App() {
  const [companies, setCompanies] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [selectedSupplier, setSelectedSupplier] = useState(null)
  const [supplierInput, setSupplierInput] = useState('')
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [items, setItems] = useState([])
  const [boDate, setBoDate] = useState(new Date().toISOString().split('T')[0])
  const [boNumber, setBoNumber] = useState('')
  const [scanInput, setScanInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const [history, setHistory] = useState([])
  const [view, setView] = useState('main') // main, history, setup, wrongPrice, priceHistory, priceTag
  const [mode, setMode] = useState('bo') // bo, pullout, order_slip
  const [historyFilter, setHistoryFilter] = useState('all') // all, bo, pullout, order_slip
  const [wrongPriceItems, setWrongPriceItems] = useState([])
  const [costMismatches, setCostMismatches] = useState([])
  const [wrongPriceTab, setWrongPriceTab] = useState('sell') // sell | cost
  const [priceHistory, setPriceHistory] = useState([])
  const [companyMap, setCompanyMap] = useState([])
  const [dbfSuppliers, setDbfSuppliers] = useState([])
  const [customSuppliers, setCustomSuppliers] = useState([])
  const [mapFilter, setMapFilter] = useState('unmapped') // all, mapped, unmapped, deactivated
  const [tagItems, setTagItems] = useState([])
  const [tagScanInput, setTagScanInput] = useState('')
  // ── Receipt encoding state ──────────────────────────────────────────
  const [receiptSupplier, setReceiptSupplier] = useState(null) // { sup_code, sup_desc, company_code }
  const [receiptSupplierInput, setReceiptSupplierInput] = useState('')
  const [showSupplierSuggestions, setShowSupplierSuggestions] = useState(false)
  const [receiptProfile, setReceiptProfile] = useState(null)
  const [showProfile, setShowProfile] = useState(false)
  const [receiptHeader, setReceiptHeader] = useState({ receipt_no: '', receipt_date: new Date().toISOString().split('T')[0], vat_mode: 'exclusive', vat_rate: 12, discount_pct: 0, typed_total: '' })
  const [receiptLines, setReceiptLines] = useState([])
  const [receiptScanInput, setReceiptScanInput] = useState('')
  const [receiptMatches, setReceiptMatches] = useState([])
  const [receiptList, setReceiptList] = useState([])
  const [editingReceiptId, setEditingReceiptId] = useState(null)
  const [receiptSubview, setReceiptSubview] = useState('form') // form | list
  const [syncStatus, setSyncStatus] = useState({ last_sync: null, count: 0, supplier_count: 0 })
  const [syncing, setSyncing] = useState(false)
  // Link-this-code picker (when receipt code lookup fails)
  const [unknownCode, setUnknownCode] = useState(null)
  const [linkSearchInput, setLinkSearchInput] = useState('')
  const [linkMatches, setLinkMatches] = useState([])
  // bo.mdb importer
  const [boMdbStatus, setBoMdbStatus] = useState(null)
  const [boCompanies, setBoCompanies] = useState([])
  const [importResult, setImportResult] = useState(null)
  const [importing, setImporting] = useState(false)
  const inputRef = useRef(null)
  const supplierRef = useRef(null)
  const tagInputRef = useRef(null)
  const receiptScanRef = useRef(null)
  const receiptSupplierRef = useRef(null)
  const linkSearchRef = useRef(null)
  const pendingQtyRef = useRef(null)
  const pendingPriceRef = useRef(null)
  const [pendingLine, setPendingLine] = useState(null) // { product, qty, unit, case_qty, unit_price }

  const modeConfig = {
    bo:         { label: 'Bad Order',   short: 'BO',  prefix: 'BO#',  color: C.red,    gradient: `linear-gradient(135deg, ${C.red}, ${C.amber})` },
    pullout:    { label: 'Pullout',     short: 'PLO', prefix: 'PLO#', color: '#c084fc', gradient: `linear-gradient(135deg, #c084fc, #818cf8)` },
    order_slip: { label: 'Order Slip',  short: 'OS',  prefix: 'OS#',  color: '#38bdf8', gradient: `linear-gradient(135deg, #38bdf8, #34d399)` },
  }
  const mc = modeConfig[mode]
  const viewMeta = {
    receipt:      { label: 'Receiver',      short: 'RCV', color: C.green,   gradient: `linear-gradient(135deg, ${C.green}, #34d399)` },
    priceTag:     { label: 'Price Tag',     short: 'PT',  color: C.amber,   gradient: `linear-gradient(135deg, ${C.amber}, #fb923c)` },
    wrongPrice:   { label: 'Wrong Price',   short: 'WP',  color: C.red,     gradient: `linear-gradient(135deg, ${C.red}, ${C.amber})` },
    priceHistory: { label: 'Price History', short: 'PH',  color: C.textDim, gradient: `linear-gradient(135deg, ${C.textDim}, ${C.textMuted})` },
    history:      { label: 'History',       short: 'HIS', color: C.accent,  gradient: `linear-gradient(135deg, ${C.accent}, #818cf8)` },
    setup:        { label: 'Setup',         short: 'SET', color: C.textDim, gradient: `linear-gradient(135deg, ${C.textDim}, #6b7280)` },
  }
  // vm = visual brand for the current view. Falls back to mc (mode) when on main view.
  const vm = viewMeta[view] || mc

  useEffect(() => {
    axios.get('/api/companies').then(r => setCompanies(r.data)).catch(() => {})
    axios.get('/api/suppliers').then(r => setSuppliers(r.data)).catch(() => {})
    loadHistory()
  }, [])

  function loadHistory(typeFilter) {
    const params = { limit: 20 }
    const f = typeFilter !== undefined ? typeFilter : historyFilter
    if (f && f !== 'all') params.type = f
    axios.get('/api/batches', { params }).then(r => setHistory(r.data)).catch(() => {})
  }

  function nav(v) {
    setView(v)
    if (v === 'history') loadHistory()
    if (v === 'wrongPrice') {
      axios.get('/api/wrong-prices').then(r => setWrongPriceItems(r.data)).catch(() => setWrongPriceItems([]))
      axios.get('/api/cost-mismatches', { params: { status: 'pending' } }).then(r => setCostMismatches(r.data)).catch(() => setCostMismatches([]))
    }
    if (v === 'priceHistory') axios.get('/api/price-history').then(r => setPriceHistory(r.data)).catch(() => setPriceHistory([]))
    if (v === 'setup') {
      Promise.all([axios.get('/api/company-map'), axios.get('/api/suppliers-dbf'), axios.get('/api/custom-suppliers')])
        .then(([m, s, cs]) => { setCompanyMap(m.data); setDbfSuppliers(s.data); setCustomSuppliers(cs.data) }).catch(() => {})
    }
    if (v === 'receipt') {
      axios.get('/api/products/sync-status').then(r => setSyncStatus(r.data)).catch(() => {})
      setTimeout(() => receiptSupplierRef.current?.focus(), 100)
    }
  }

  // ── Receipt encoding helpers ────────────────────────────────────────
  function selectReceiptSupplier(s) {
    setReceiptSupplier(s); setReceiptSupplierInput(s.sup_desc); setShowSupplierSuggestions(false); setReceiptLines([]); setReceiptMatches([])
    axios.get(`/api/supplier-profile/${encodeURIComponent(s.sup_code)}`).then(r => {
      const p = r.data
      setReceiptProfile(p)
      setReceiptHeader(h => ({ ...h, vat_mode: p.vat_mode, vat_rate: p.vat_rate, discount_pct: p.has_header_discount ? (p.default_discount_pct || 0) : 0, receipt_no: '', typed_total: '' }))
      setTimeout(() => receiptScanRef.current?.focus(), 100)
    }).catch(() => {})
  }
  function clearReceiptSupplier() {
    setReceiptSupplier(null); setReceiptSupplierInput(''); setReceiptProfile(null); setReceiptLines([]); setReceiptMatches([]); setShowProfile(false); setEditingReceiptId(null)
    setReceiptHeader({ receipt_no: '', receipt_date: new Date().toISOString().split('T')[0], vat_mode: 'exclusive', vat_rate: 12, discount_pct: 0, typed_total: '' })
    setTimeout(() => receiptSupplierRef.current?.focus(), 100)
  }
  async function loadReceiptForEdit(id) {
    try {
      const { data } = await axios.get(`/api/receipts/${id}`)
      if (data.status !== 'draft') { showMsg(setError, 'Only drafts can be edited'); return }
      setReceiptSupplier({ sup_code: data.sup_code, sup_desc: data.sup_desc })
      setReceiptSupplierInput(data.sup_desc || '')
      const { data: profile } = await axios.get(`/api/supplier-profile/${encodeURIComponent(data.sup_code || '')}`)
      setReceiptProfile(profile)
      setReceiptHeader({
        receipt_no: data.receipt_no || '',
        receipt_date: data.receipt_date || new Date().toISOString().split('T')[0],
        vat_mode: data.vat_mode || 'exclusive',
        vat_rate: data.vat_rate ?? 12,
        discount_pct: data.discount_pct ?? 0,
        typed_total: data.typed_total != null ? String(data.typed_total) : '',
      })
      setReceiptLines((data.items || []).map(i => ({
        barcode: i.barcode, item_code: i.item_code, prod_desc: i.prod_desc,
        input_qty: i.input_qty, input_unit: i.input_unit, case_qty: i.case_qty,
        unit_price: i.unit_price, line_total: i.line_total,
      })))
      setEditingReceiptId(id)
      setReceiptSubview('form')
      setReceiptMatches([]); setShowProfile(false)
      setTimeout(() => receiptScanRef.current?.focus(), 100)
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function saveProfile() {
    if (!receiptSupplier || !receiptProfile) return
    try {
      const { data } = await axios.put(`/api/supplier-profile/${encodeURIComponent(receiptSupplier.sup_code)}`, receiptProfile)
      setReceiptProfile(data); showMsg(setSuccess, 'Profile saved'); setShowProfile(false)
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function lookupReceiptProduct() {
    if (!receiptScanInput.trim() || !receiptProfile) return
    setError(null); setReceiptMatches([]); setUnknownCode(null)
    let qty = 1, term = receiptScanInput.trim()
    const m = term.match(/^(\d+(?:\.\d+)?)\*(.+)$/)
    if (m) { qty = parseFloat(m[1]) || 1; term = m[2].trim() }
    try {
      const { data } = await axios.get('/api/receipts/lookup-product', { params: { q: term, sup_code: receiptSupplier?.sup_code, mode: receiptProfile.item_lookup_priority } })
      if (data.length === 1) openPendingLine(data[0], qty)
      else setReceiptMatches(data)
      setReceiptScanInput('')
    } catch (err) {
      // Lookup failed — offer to link this code to an existing product
      setUnknownCode({ code: term, qty })
      setLinkSearchInput(''); setLinkMatches([])
      setReceiptScanInput('')
    }
  }
  function openPendingLine(product, qty) {
    const caseQty = parseFloat(product.supplier_case_qty) || product.case_qty_override || product.pack_qty || 1
    const defaultUnit = receiptProfile?.default_unit_mode === 'case' && caseQty > 1 ? 'case' : 'pcs'
    // Pre-fill unit price from POS (per-case if case mode, per-pc otherwise) — user will verify via subtotal match
    const posPerPc = parseFloat(product.unit_cost) || 0
    const prefilledPrice = defaultUnit === 'case' ? posPerPc * caseQty : posPerPc
    setPendingLine({ product, qty, unit: defaultUnit, case_qty: caseQty, unit_price: prefilledPrice > 0 ? prefilledPrice.toFixed(2) : '' })
    setReceiptMatches([])
  }
  function savePendingLine() {
    if (!pendingLine) return
    const price = parseFloat(pendingLine.unit_price) || 0
    if (price <= 0) { showMsg(setError, 'Enter a unit price first'); return }
    const { product, qty, unit, case_qty } = pendingLine
    setReceiptLines(prev => {
      const idx = prev.findIndex(l => l.barcode === product.prod_code && l.input_unit === unit)
      if (idx >= 0) {
        const u = [...prev]
        const newQty = (parseFloat(u[idx].input_qty) || 0) + parseFloat(qty)
        u[idx] = { ...u[idx], input_qty: newQty, unit_price: price, line_total: round2(newQty * price) }
        return u
      }
      return [...prev, {
        barcode: product.prod_code, item_code: product.item_code, prod_desc: product.prod_desc,
        input_qty: parseFloat(qty), input_unit: unit, case_qty, unit_price: price,
        line_total: round2(parseFloat(qty) * price), pack_qty: product.pack_qty, pos_unit_cost: product.unit_cost || 0,
      }]
    })
    setPendingLine(null)
    setTimeout(() => receiptScanRef.current?.focus(), 50)
  }
  function cancelPendingLine() {
    setPendingLine(null)
    setTimeout(() => receiptScanRef.current?.focus(), 50)
  }
  function addReceiptLine(product, qty) {
    // supplier_case_qty wins (from supplier_product_codes), else override, else pack_qty, else 1
    const caseQty = parseFloat(product.supplier_case_qty) || product.case_qty_override || product.pack_qty || 1
    const defaultUnit = receiptProfile?.default_unit_mode === 'case' && caseQty > 1 ? 'case' : 'pcs'
    // Don't pre-fill unit_price — user must type the actual amount from the printed receipt
    setReceiptLines(prev => {
      const idx = prev.findIndex(l => l.barcode === product.prod_code && l.input_unit === defaultUnit)
      if (idx >= 0) {
        const u = [...prev]
        u[idx] = { ...u[idx], input_qty: (parseFloat(u[idx].input_qty) || 0) + qty, line_total: round2(((parseFloat(u[idx].input_qty) || 0) + qty) * u[idx].unit_price) }
        return u
      }
      return [...prev, {
        barcode: product.prod_code, item_code: product.item_code, prod_desc: product.prod_desc,
        input_qty: qty, input_unit: defaultUnit, case_qty: caseQty, unit_price: 0,
        line_total: 0, pack_qty: product.pack_qty, pos_unit_cost: product.unit_cost || 0,
      }]
    })
    setReceiptMatches([])
  }
  // ── Link-this-code helpers ──────────────────────────────────────────
  async function searchProductsForLink(q) {
    if (!q || !q.trim()) { setLinkMatches([]); return }
    try {
      const { data } = await axios.get('/api/receipts/lookup-product', { params: { q: q.trim(), mode: 'name,barcode,item_code' } })
      setLinkMatches(data)
    } catch { setLinkMatches([]) }
  }
  async function linkCodeToProduct(product) {
    if (!unknownCode || !receiptSupplier) return
    try {
      const caseQty = product.case_qty_override || product.pack_qty || 1
      await axios.post('/api/supplier-product-codes', {
        sup_code: receiptSupplier.sup_code, receipt_code: unknownCode.code,
        barcode: product.prod_code, case_qty: caseQty,
      })
      addReceiptLine({ ...product, supplier_case_qty: caseQty }, unknownCode.qty)
      setUnknownCode(null); setLinkMatches([]); setLinkSearchInput('')
      showMsg(setSuccess, `Linked "${unknownCode.code}" → ${product.prod_desc}`)
      setTimeout(() => receiptScanRef.current?.focus(), 50)
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  // ── bo.mdb importer ─────────────────────────────────────────────────
  async function loadBoMdbStatus() {
    try { const { data } = await axios.get('/api/bo-mdb/status'); setBoMdbStatus(data) } catch (err) { setBoMdbStatus({ exists: false, error: err.response?.data?.error || err.message }) }
  }
  async function loadBoCompanies() {
    try { const { data } = await axios.get('/api/bo-mdb/companies'); setBoCompanies(data) } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function saveBoAlias(bo_company, sup_code) {
    try {
      await axios.put('/api/bo-mdb/alias', { bo_company, sup_code: sup_code || null })
      setBoCompanies(prev => prev.map(c => c.bo_company === bo_company ? { ...c, sup_code: sup_code || null } : c))
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function runBoImport() {
    if (importing) return
    setImporting(true); setError(null); setImportResult(null)
    try {
      const { data } = await axios.post('/api/bo-mdb/import')
      setImportResult(data)
      loadBoMdbStatus()
      showMsg(setSuccess, `Imported ${data.imported} mappings (${data.backfilled} backfilled)`)
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
    finally { setImporting(false) }
  }
  async function runSmartMap() {
    if (importing) return
    setImporting(true); setError(null)
    try {
      const { data } = await axios.post('/api/bo-mdb/auto-map')
      showMsg(setSuccess, `Smart-mapped ${data.mapped} of ${data.total_unmapped} companies (${data.skipped} need manual review)`)
      loadBoCompanies(); loadBoMdbStatus()
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
    finally { setImporting(false) }
  }
  function updateLineField(idx, field, value) {
    setReceiptLines(prev => {
      const u = [...prev]
      u[idx] = { ...u[idx], [field]: value }
      const q = parseFloat(u[idx].input_qty) || 0
      const p = parseFloat(u[idx].unit_price) || 0
      u[idx].line_total = round2(q * p)
      return u
    })
  }
  function removeReceiptLine(idx) { setReceiptLines(prev => prev.filter((_, i) => i !== idx)) }
  const round2 = n => Math.round((parseFloat(n) || 0) * 100) / 100
  function computeTotals() {
    const subtotal = receiptLines.reduce((s, l) => s + ((parseFloat(l.input_qty) || 0) * (parseFloat(l.unit_price) || 0)), 0)
    const dpct = parseFloat(receiptHeader.discount_pct) || 0
    const vrate = parseFloat(receiptHeader.vat_rate) || 0
    const discountAmt = subtotal * (dpct / 100)
    const net = subtotal - discountAmt
    let vatAmt = 0, computedTotal = net
    if (receiptHeader.vat_mode === 'exclusive') { vatAmt = net * (vrate / 100); computedTotal = net + vatAmt }
    else if (receiptHeader.vat_mode === 'inclusive') { vatAmt = net - (net / (1 + vrate / 100)); computedTotal = net }
    const typed = receiptHeader.typed_total !== '' ? parseFloat(receiptHeader.typed_total) : null
    const variance = typed != null ? round2(typed - computedTotal) : null
    return { subtotal: round2(subtotal), discountAmt: round2(discountAmt), net: round2(net), vatAmt: round2(vatAmt), computedTotal: round2(computedTotal), typed, variance }
  }
  async function saveReceipt(action) {
    if (!receiptSupplier || !receiptLines.length) return
    setLoading(true); setError(null)
    try {
      const body = {
        sup_code: receiptSupplier.sup_code, sup_desc: receiptSupplier.sup_desc,
        receipt_no: receiptHeader.receipt_no || null, receipt_date: receiptHeader.receipt_date || null,
        vat_mode: receiptHeader.vat_mode, vat_rate: receiptHeader.vat_rate,
        discount_pct: receiptHeader.discount_pct,
        typed_total: receiptHeader.typed_total !== '' ? receiptHeader.typed_total : null,
        items: receiptLines,
      }
      const { data } = editingReceiptId
        ? await axios.put(`/api/receipts/${editingReceiptId}`, body)
        : await axios.post('/api/receipts', body)
      if (action === 'post') {
        await axios.post(`/api/receipts/${data.id}/post`)
        showMsg(setSuccess, `Posted! ${receiptLines.length} items added to inventory`)
      } else {
        showMsg(setSuccess, editingReceiptId ? `Draft #${data.id} updated` : `Draft saved (#${data.id})`)
      }
      setReceiptLines([]); setReceiptHeader(h => ({ ...h, receipt_no: '', typed_total: '' })); setEditingReceiptId(null)
      receiptScanRef.current?.focus()
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
    finally { setLoading(false) }
  }
  async function loadReceiptList() {
    try { const { data } = await axios.get('/api/receipts', { params: { limit: 30 } }); setReceiptList(data) } catch {}
  }
  async function syncProducts() {
    if (syncing) return
    setSyncing(true); setError(null)
    try {
      const { data } = await axios.post('/api/products/sync')
      setSyncStatus({ last_sync: data.synced_at, count: data.products, supplier_count: data.suppliers })
      // Refresh BO supplier list cache so new suppliers show up immediately
      await axios.post('/api/clear-cache').catch(() => {})
      const sup = await axios.get('/api/suppliers'); setSuppliers(sup.data)
      showMsg(setSuccess, `Synced ${data.products} products + ${data.suppliers} suppliers`)
    } catch (err) { showMsg(setError, `Sync failed: ${err.response?.data?.error || err.message}`) }
    finally { setSyncing(false) }
  }
  async function postDraftReceipt(id) {
    try { await axios.post(`/api/receipts/${id}/post`); loadReceiptList(); showMsg(setSuccess, `Receipt #${id} posted`) }
    catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function voidReceipt(id) {
    if (!confirm(`Void receipt #${id}? This will reverse the inventory.`)) return
    try { await axios.post(`/api/receipts/${id}/void`); loadReceiptList(); showMsg(setSuccess, `Receipt #${id} voided`) }
    catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }
  async function deleteDraftReceipt(id) {
    if (!confirm(`Delete draft receipt #${id}?`)) return
    try { await axios.delete(`/api/receipts/${id}`); loadReceiptList() }
    catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }

  function switchMode(m) {
    setMode(m); setSelectedSupplier(null); setSupplierInput(''); setItems([]); setBoNumber(''); setBoDate(new Date().toISOString().split('T')[0]); setView('main')
    setTimeout(() => supplierRef.current?.focus(), 100)
  }

  async function printWrongPrices() {
    try {
      const { data } = await axios.get('/api/print/wrong-prices')
      if (data.html) { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(data.html); w.document.close() } }
    } catch {}
  }

  async function handleTagScan() {
    if (!tagScanInput.trim() || loading) return
    setError(null); setLoading(true)
    try {
      let qty = 1, barcode = tagScanInput.trim()
      const match = barcode.match(/^(\d+)\*(.+)$/)
      if (match) { qty = parseInt(match[1]) || 1; barcode = match[2].trim() }
      const { data } = await axios.get('/api/product-lookup', { params: { barcode } })
      if (data.price_warning) showMsg(setError, `Warning: ${data.prod_desc}: ${data.price_warning}`)
      setTagItems(prev => {
        const existing = prev.findIndex(i => i.barcode === data.barcode)
        if (existing >= 0) { const u = [...prev]; u[existing] = { ...u[existing], qty: u[existing].qty + qty }; return u }
        return [{ barcode: data.barcode, prod_desc: data.prod_desc, sell_price: data.sell_price, qty }, ...prev]
      })
      setTagScanInput('')
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message); setTagScanInput('') }
    finally { setLoading(false); tagInputRef.current?.focus() }
  }

  async function printPriceTags() {
    if (!tagItems.length) return
    try {
      const { data } = await axios.post('/api/print/price-tags', { items: tagItems })
      if (data.html) { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(data.html); w.document.close() } }
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }

  const showMsg = (setter, msg) => { setter(msg); setTimeout(() => setter(null), 4000) }

  const filtered = supplierInput.trim()
    ? suppliers.filter(s => s.sup_desc.toLowerCase().includes(supplierInput.toLowerCase()) || s.sup_code.includes(supplierInput)).slice(0, 12)
    : []

  function selectSupplier(sup) {
    setSelectedSupplier(sup); setSupplierInput(sup.sup_desc); setShowSuggestions(false); setItems([]); setError(null)
    // If custom supplier (no sup_code), register it as pending
    if (!sup.sup_code) {
      axios.post('/api/custom-suppliers', { name: sup.sup_desc }).catch(() => {})
    }
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  function clearSupplier() {
    setSelectedSupplier(null); setSupplierInput(''); setItems([]); setBoNumber(''); setBoDate(new Date().toISOString().split('T')[0])
    setTimeout(() => supplierRef.current?.focus(), 100)
  }

  async function handleScan() {
    if (!scanInput.trim() || loading) return
    setError(null); setLoading(true)
    try {
      let qty = 1, barcode = scanInput.trim()
      const match = barcode.match(/^(\d+)\*(.+)$/)
      if (match) { qty = parseInt(match[1]) || 1; barcode = match[2].trim() }
      const { data } = await axios.get('/api/product-lookup', { params: { barcode } })
      if (data.price_warning) showMsg(setError, `⚠ ${data.prod_desc}: ${data.price_warning}`)
      const isMother = selectedSupplier?.company_id === 1
      const isMismatched = !isMother && data.sup_code !== selectedSupplier?.sup_code
      const newItem = { barcode: data.barcode, prod_desc: data.prod_desc, qty, sell_price: data.sell_price, line_total: Math.round(qty * data.sell_price * 100) / 100, sup_code: data.sup_code, mapped_company_id: data.mapped_company_id, company_code: data.company_code, is_mismatched: isMismatched }
      setItems(prev => {
        const existing = prev.findIndex(i => i.barcode === data.barcode)
        if (existing >= 0) { const u = [...prev]; u[existing] = { ...u[existing], qty: u[existing].qty + qty, line_total: Math.round((u[existing].qty + qty) * u[existing].sell_price * 100) / 100 }; return u }
        return [newItem, ...prev]
      })
      setScanInput('')
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message); setScanInput('') }
    finally { setLoading(false); inputRef.current?.focus() }
  }

  function removeItem(idx) { setItems(prev => prev.filter((_, i) => i !== idx)) }

  async function saveBatch() {
    if (!items.length || !selectedSupplier) return; setLoading(true)
    try {
      const { data } = await axios.post('/api/batch', { selected_company_id: selectedSupplier.company_id || null, selected_sup_code: selectedSupplier.sup_code, selected_sup_desc: selectedSupplier.sup_desc, bo_date: boDate || null, bo_number: boNumber || null, items, type: mode })
      showMsg(setSuccess, `Saved! ${data.item_count} items, ₱${fmt(data.total_amount)}`)
      printBatch(data.batch_id); setItems([]); setBoNumber(''); setBoDate(new Date().toISOString().split('T')[0]); loadHistory(); inputRef.current?.focus()
    } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
    finally { setLoading(false) }
  }

  async function deleteBatch(id) { try { await axios.delete(`/api/batch/${id}`); loadHistory() } catch (err) { showMsg(setError, err.response?.data?.error || err.message) } }

  async function printBatch(id) {
    try { const { data } = await axios.get(`/api/print/batch/${id}`); if (data.html) { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(data.html); w.document.close() } } } catch {}
  }

  async function saveMapping(supCode, companyId) {
    try { const sup = dbfSuppliers.find(s => s.sup_code === supCode); const { data } = await axios.post('/api/company-map', { mappings: [{ dbf_sup_code: supCode, dbf_sup_desc: sup?.sup_desc || '', company_id: companyId || null }] }); setCompanyMap(data) } catch (err) { showMsg(setError, err.response?.data?.error || err.message) }
  }

  const runningTotal = items.reduce((s, i) => s + (i.line_total || 0), 0)
  const isMain = view === 'main'

  // Force focus on link search input when modal opens (autoFocus alone isn't reliable in modals)
  useEffect(() => {
    if (unknownCode) setTimeout(() => linkSearchRef.current?.focus(), 50)
  }, [unknownCode])
  // Force focus on QTY input only when modal opens for a new product — NOT on every field change
  useEffect(() => {
    if (pendingLine) setTimeout(() => { pendingQtyRef.current?.focus(); pendingQtyRef.current?.select() }, 50)
  }, [pendingLine?.product?.prod_code])

  // Auto-focus scan input when barcode scanner fires while NO input is focused.
  // Skips when user is actively typing in any other input/textarea/select so manual edits aren't hijacked.
  useEffect(() => {
    function handleKeyDown(e) {
      let el = null
      if (isMain && selectedSupplier) el = inputRef.current
      else if (view === 'priceTag') el = tagInputRef.current
      else if (view === 'receipt' && receiptSupplier && receiptSubview === 'form') el = receiptScanRef.current
      if (!el || document.activeElement === el) return
      const activeTag = document.activeElement?.tagName
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key.length > 1 && e.key !== 'Enter') return
      el.focus()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isMain, selectedSupplier, view, receiptSupplier, receiptSubview])

  // ── Shared styles ─────────────────────────────────────────────────────
  const btnStyle = (color, active) => ({
    padding: '10px 18px', border: `1.5px solid ${active ? color : C.border}`, borderRadius: 8,
    background: active ? (color + '18') : C.surface, color: active ? color : C.textDim,
    cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, fontFamily: fontUI,
    transition: 'all 0.15s', letterSpacing: '0.02em',
  })
  const sideBtn = (active, color) => ({
    width: '100%', padding: '10px 12px', marginBottom: 4, border: 'none',
    borderLeft: `3px solid ${active ? (color || C.accent) : 'transparent'}`,
    borderRadius: '0 6px 6px 0',
    background: active ? ((color || C.accent) + '18') : 'transparent',
    color: active ? (color || C.accent) : C.textDim,
    cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, fontFamily: fontUI,
    textAlign: 'left', transition: 'all 0.15s', display: 'block',
  })
  const cardStyle = (borderColor) => ({
    background: C.surface, border: `1px solid ${borderColor || C.border}`, borderRadius: 12,
    padding: 16, marginBottom: 12,
  })
  const labelStyle = { fontSize: '0.72rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, display: 'block', fontFamily: fontUI }
  const inputStyle = { width: '100%', padding: '12px 14px', fontSize: '1rem', fontWeight: 600, background: C.surfaceAlt, border: `1.5px solid ${C.border}`, borderRadius: 8, color: C.text, outline: 'none', fontFamily: font }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: C.bg, color: C.text, fontFamily: fontUI }}>

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── SIDEBAR ──────────────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      <aside style={{ width: 220, flexShrink: 0, padding: '14px 8px 14px 0', borderRight: `3px solid ${vm.color}`, background: `linear-gradient(180deg, ${vm.color}15 0%, ${C.surfaceAlt} 200px)`, display: 'flex', flexDirection: 'column', boxShadow: `0 0 24px ${vm.color}20`, transition: 'border-color 0.2s, box-shadow 0.2s' }}>
        {/* Logo / brand reflects current view */}
        <div onClick={() => nav('main')} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '4px 12px', marginBottom: 16 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: vm.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: vm.short.length > 2 ? '0.7rem' : '1.1rem', fontWeight: 900, color: '#000', flexShrink: 0 }}>{vm.short}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.95rem', fontWeight: 800, letterSpacing: '0.02em', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{vm.label}</div>
            <div style={{ fontSize: '0.65rem', color: C.textMuted, letterSpacing: '0.08em' }}>{isMain ? 'SCANNER' : 'TOOL'}</div>
          </div>
        </div>

        {/* Mode selector */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', padding: '0 12px 6px', textTransform: 'uppercase' }}>Mode</div>
          {Object.entries(modeConfig).filter(([key]) => key !== 'order_slip').map(([key, cfg]) => (
            <button key={key} onClick={() => switchMode(key)} style={sideBtn(mode === key && isMain, cfg.color)}>
              {cfg.label}
            </button>
          ))}
        </div>

        <div style={{ borderTop: `1px solid ${C.border}`, margin: '4px 12px 14px' }}></div>

        {/* Tools */}
        <div>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', padding: '0 12px 6px', textTransform: 'uppercase' }}>Tools</div>
          <button onClick={() => nav('receipt')} style={sideBtn(view === 'receipt', C.green)}>Receiver</button>
          <button onClick={() => { nav('priceTag'); setTimeout(() => tagInputRef.current?.focus(), 100) }} style={sideBtn(view === 'priceTag', C.amber)}>Price Tag</button>
          <button onClick={() => nav('wrongPrice')} style={sideBtn(view === 'wrongPrice', C.red)}>Wrong Price</button>
          <button onClick={() => nav('history')} style={sideBtn(view === 'history', C.accent)}>History</button>
          <button onClick={() => nav('setup')} style={sideBtn(view === 'setup', C.textDim)}>Setup</button>
        </div>

        {/* Footer */}
        <div style={{ marginTop: 'auto', padding: '8px 12px', fontSize: '0.7rem', color: C.textMuted, letterSpacing: '0.08em', textAlign: 'center' }}>v2.10.12</div>
      </aside>

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── MAIN CONTENT ─────────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      <main style={{ flex: 1, padding: '16px 24px', overflow: 'auto', minWidth: 0, borderTop: `2px solid ${vm.color}`, background: `radial-gradient(ellipse at top, ${vm.color}08, transparent 400px)`, transition: 'border-color 0.2s' }}>

      {/* ── Messages ────────────────────────────────────────────────── */}
      {error && <div style={{ ...cardStyle(C.red), background: C.redBg, color: C.red, fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '1.2rem' }}>!</span> {error}
      </div>}
      {success && <div style={{ ...cardStyle(C.green), background: C.greenBg, color: C.green, fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '1.1rem' }}>&#10003;</span> {success}
      </div>}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── SUPPLIER SELECTION ────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {isMain && !selectedSupplier && (
        <div style={{ marginTop: 40 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ fontSize: '2.8rem', marginBottom: 8 }}>&#128269;</div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: '0 0 6px', color: C.text }}>Select Supplier</h2>
            <p style={{ color: C.textDim, fontSize: '0.88rem', margin: 0 }}>Type the supplier name to begin scanning {mc.label.toLowerCase()} items</p>
          </div>

          <div style={{ position: 'relative', maxWidth: 500, margin: '0 auto' }}>
            <input ref={supplierRef} value={supplierInput}
              onChange={e => { setSupplierInput(e.target.value.toUpperCase()); setShowSuggestions(true) }}
              onFocus={() => { if (supplierInput.trim()) setShowSuggestions(true) }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (filtered.length > 0) { selectSupplier(filtered[0]) } else if (supplierInput.trim()) { selectSupplier({ sup_code: '', sup_desc: supplierInput.trim(), company_id: null, company_code: null }) } } }}
              placeholder="Type supplier name..."
              autoFocus
              style={{ ...inputStyle, padding: '18px 20px', fontSize: '1.2rem', borderColor: mc.color, textAlign: 'center' }}
            />
            {supplierInput.trim() && filtered.length === 0 && (
              <div style={{ textAlign: 'center', marginTop: 10, padding: '10px 16px', background: mc.color + '15', border: `1.5px solid ${mc.color}50`, borderRadius: 8, color: mc.color, fontWeight: 700, fontSize: '0.92rem', fontFamily: fontUI, letterSpacing: '0.02em' }}>
                Press <span style={{ background: mc.color + '30', padding: '2px 10px', borderRadius: 5, fontFamily: font, fontSize: '0.95em' }}>Enter</span> to continue with "<span style={{ fontWeight: 800 }}>{supplierInput.trim()}</span>"
              </div>
            )}
            {showSuggestions && filtered.length > 0 && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 10, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: '0 8px 32px rgba(0,0,0,0.5)', maxHeight: 360, overflowY: 'auto', marginTop: 6 }}>
                {filtered.map((sup, i) => (
                  <div key={sup.sup_code} onClick={() => selectSupplier(sup)}
                    style={{ padding: '14px 18px', cursor: 'pointer', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: i === 0 ? C.surfaceHover : 'transparent' }}
                    onMouseEnter={e => e.currentTarget.style.background = C.surfaceHover}
                    onMouseLeave={e => e.currentTarget.style.background = i === 0 ? C.surfaceHover : 'transparent'}>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: C.text }}>{sup.sup_desc}</span>
                      <span style={{ color: C.textMuted, fontSize: '0.8em', marginLeft: 8 }}>{sup.sup_code}</span>
                    </div>
                    {sup.company_code && <span style={{ background: C.accentDim, color: C.accent, padding: '3px 10px', borderRadius: 6, fontSize: '0.78em', fontWeight: 700 }}>{sup.company_code}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── SCANNING MODE ────────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {isMain && selectedSupplier && (
        <div>
          {/* Supplier + meta bar */}
          <div style={{ ...cardStyle(mc.color), display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: C.green }}></div>
              <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>{selectedSupplier.sup_desc}</span>
              {selectedSupplier.company_code && <span style={{ background: C.accentDim, color: C.accent, padding: '2px 10px', borderRadius: 6, fontSize: '0.75em', fontWeight: 700 }}>{selectedSupplier.company_code}</span>}
            </div>
            <button onClick={clearSupplier} style={{ ...btnStyle(C.textDim, false), padding: '6px 14px', fontSize: '0.8rem' }}>Change</button>
          </div>

          {/* Date */}
          <div style={{ marginBottom: 12, maxWidth: 200 }}>
            <label style={labelStyle}>Date</label>
            <input type="date" value={boDate} onChange={e => setBoDate(e.target.value)} style={inputStyle} />
          </div>

          {/* Scan input */}
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Scan Barcode</label>
            <input ref={inputRef} value={scanInput}
              onChange={e => setScanInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleScan() } }}
              placeholder="Scan or type qty*barcode — press Enter"
              autoFocus
              style={{ ...inputStyle, padding: '16px 18px', fontSize: '1.15rem', borderColor: loading ? C.amber : mc.color, fontFamily: font }}
            />
          </div>

          {/* Running total */}
          <div style={{ ...cardStyle(C.green), background: C.greenBg, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px' }}>
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Scanned Items</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: C.green }}>{items.length} item{items.length !== 1 ? 's' : ''}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Total</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: C.green, fontFamily: font }}>&#8369;{fmt(runningTotal)}</div>
            </div>
          </div>

          {/* Items table */}
          {items.length > 0 && (
            <>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem', marginBottom: 14 }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                    <th style={{ padding: '8px 6px', textAlign: 'left', color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Product</th>
                    <th style={{ padding: '8px 4px', textAlign: 'center', width: 50, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em' }}>Qty</th>
                    <th style={{ padding: '8px 4px', textAlign: 'right', width: 80, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em' }}>Price</th>
                    <th style={{ padding: '8px 4px', textAlign: 'right', width: 90, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em' }}>Total</th>
                    <th style={{ padding: '8px 4px', textAlign: 'center', width: 50, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem' }}>Co.</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: `1px solid ${C.border}`, background: item.is_mismatched ? C.amberBg : 'transparent' }}>
                      <td style={{ padding: '10px 6px', fontWeight: 600, color: C.text }}>
                        {item.prod_desc}
                        {item.is_mismatched && <span style={{ color: C.amber, fontSize: '0.8em', marginLeft: 4 }}>&#9888;</span>}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800, color: C.accent, fontFamily: font }}>{item.qty}</td>
                      <td style={{ textAlign: 'right', fontFamily: font, color: C.textDim }}>{fmt(item.sell_price)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: font, color: C.text }}>{fmt(item.line_total)}</td>
                      <td style={{ textAlign: 'center', fontSize: '0.78em', color: C.textMuted }}>{item.company_code || '—'}</td>
                      <td>
                        <button onClick={() => removeItem(idx)} style={{ border: 'none', background: 'none', color: C.red, cursor: 'pointer', fontSize: '1.1rem', padding: '2px 6px', opacity: 0.7 }}>&#10005;</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ position: 'sticky', bottom: 0, zIndex: 10, background: C.bg, paddingTop: 10, paddingBottom: 6 }}>
                <button onClick={saveBatch} disabled={loading}
                  style={{ width: '100%', padding: '16px', fontSize: '1.1rem', fontWeight: 800, fontFamily: fontUI, background: loading ? C.textMuted : C.green, color: '#000', border: 'none', borderRadius: 10, cursor: loading ? 'not-allowed' : 'pointer', letterSpacing: '0.03em', transition: 'all 0.15s' }}>
                  {loading ? 'Saving...' : `Save & Print — ₱${fmt(runningTotal)}`}
                </button>
              </div>
            </>
          )}

          {items.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: C.textMuted }}>
              <div style={{ fontSize: '2.2rem', marginBottom: 8, opacity: 0.4 }}>{mode === 'order_slip' ? '\u{1F4CB}' : '\u{1F4E1}'}</div>
              <p style={{ fontSize: '0.92rem', margin: 0 }}>Ready to scan — point barcode scanner at an item</p>
              <p style={{ fontSize: '0.8rem', margin: '6px 0 0', color: C.textMuted }}>Tip: type <span style={{ fontFamily: font, color: C.accent }}>3*barcode</span> for quantity 3</p>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── HISTORY ──────────────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'history' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.text, margin: 0 }}>Scan History</h2>
            <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
          </div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: C.surfaceAlt, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
            {[{ key: 'all', label: 'All' }, { key: 'bo', label: 'Bad Order' }, { key: 'pullout', label: 'Pullout' }].map(f => (
              <button key={f.key} onClick={() => { setHistoryFilter(f.key); loadHistory(f.key) }}
                style={{ flex: 1, padding: '7px 6px', border: historyFilter === f.key ? `1px solid ${C.accent}` : '1px solid transparent', borderRadius: 6,
                  background: historyFilter === f.key ? C.accentDim : 'transparent', color: historyFilter === f.key ? C.accent : C.textMuted,
                  cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, fontFamily: fontUI, transition: 'all 0.15s' }}>
                {f.label}
              </button>
            ))}
          </div>
          {history.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>No batches yet.</div>}
          {history.map(batch => {
            const bmc = modeConfig[batch.type] || modeConfig.bo
            return (
            <div key={batch.id} style={{ ...cardStyle(batch.status === 'deducted' ? C.green : C.border), opacity: batch.status === 'deducted' ? 0.65 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ padding: '2px 8px', borderRadius: 5, fontSize: '0.68em', fontWeight: 800, background: bmc.color + '22', color: bmc.color, letterSpacing: '0.04em' }}>{bmc.short}</span>
                  <span style={{ fontWeight: 800, color: C.text }}>{batch.selected_sup_desc || batch.company_code || '—'}</span>
                  <span style={{ fontSize: '0.82em', color: C.textMuted }}>{batch.created_at}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ padding: '3px 10px', borderRadius: 6, fontSize: '0.75em', fontWeight: 700, background: batch.status === 'pending' ? C.accentDim : C.greenDim, color: batch.status === 'pending' ? C.accent : C.green }}>{batch.status}</span>
                  <span style={{ fontWeight: 900, fontSize: '1.05rem', fontFamily: font, color: C.text }}>&#8369;{fmt(batch.total_amount)}</span>
                </div>
              </div>
              <div style={{ fontSize: '0.8em', color: C.textMuted }}>
                {batch.item_count} items
                {batch.bo_number && <span style={{ marginLeft: 8 }}>&#8226; {batch.bo_number}</span>}
                {batch.bo_date && <span style={{ marginLeft: 8 }}>&#8226; {batch.bo_date}</span>}
                {batch.voucher_ref && <span style={{ marginLeft: 8, color: C.green }}>&#8226; Cheque: {batch.voucher_ref}</span>}
              </div>
              {batch.items && batch.items.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: 'pointer', fontSize: '0.82em', color: C.accent, fontWeight: 600 }}>View {batch.items.length} items</summary>
                  <table style={{ width: '100%', fontSize: '0.78em', marginTop: 6, borderCollapse: 'collapse' }}>
                    <tbody>
                      {batch.items.map((item, i) => (
                        <tr key={i} style={{ borderBottom: `1px solid ${C.border}` }}>
                          <td style={{ padding: '4px 4px', color: C.textDim }}>{item.prod_desc}</td>
                          <td style={{ textAlign: 'center', width: 36, fontFamily: font, color: C.accent }}>{item.qty}</td>
                          <td style={{ textAlign: 'right', width: 65, fontFamily: font, color: C.textDim }}>{fmt(item.sell_price)}</td>
                          <td style={{ textAlign: 'right', width: 75, fontWeight: 700, fontFamily: font, color: C.text }}>{fmt(item.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button onClick={() => printBatch(batch.id)} style={{ ...btnStyle(C.accent, false), padding: '5px 12px', fontSize: '0.78rem' }}>Print</button>
                {batch.status === 'pending' && <button onClick={() => deleteBatch(batch.id)} style={{ ...btnStyle(C.red, false), padding: '5px 12px', fontSize: '0.78rem' }}>Delete</button>}
              </div>
            </div>
          )})}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── SETUP ────────────────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'setup' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.text, margin: 0 }}>Company Mapping</h2>
            <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
          </div>
          <p style={{ fontSize: '0.85em', color: C.textMuted, marginBottom: 14 }}>Map supplier codes from the POS product database to ChequeMate companies.</p>

          {/* Filter tabs */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
            {[
              { key: 'all', label: 'All' },
              { key: 'mapped', label: 'Mapped' },
              { key: 'unmapped', label: 'Unmapped' },
              { key: 'deactivated', label: 'Deactivated' },
            ].map(f => {
              const mapForSup = sup => companyMap.find(m => m.dbf_sup_code === sup.sup_code)
              const counts = {
                all: dbfSuppliers.filter(s => { const m = mapForSup(s); return !m || m.active !== 0; }).length,
                mapped: dbfSuppliers.filter(s => { const m = mapForSup(s); return m?.company_id && m.active !== 0; }).length,
                unmapped: dbfSuppliers.filter(s => { const m = mapForSup(s); return (!m || !m.company_id) && (!m || m.active !== 0); }).length,
                deactivated: dbfSuppliers.filter(s => { const m = mapForSup(s); return m?.active === 0; }).length,
              }
              return (
                <button key={f.key} onClick={() => setMapFilter(f.key)}
                  style={{ ...btnStyle(f.key === 'deactivated' ? C.red : C.accent, mapFilter === f.key), padding: '6px 14px', fontSize: '0.8rem' }}>
                  {f.label} ({counts[f.key]})
                </button>
              )
            })}
          </div>

          {dbfSuppliers.length === 0 && <div style={{ textAlign: 'center', padding: 30, color: C.textMuted }}>Loading suppliers...</div>}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Code</th>
                <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Supplier Name</th>
                <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Mapped To</th>
                <th style={{ textAlign: 'center', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}></th>
              </tr>
            </thead>
            <tbody>
              {dbfSuppliers.filter(sup => {
                const m = companyMap.find(x => x.dbf_sup_code === sup.sup_code)
                if (mapFilter === 'mapped') return m?.company_id && m.active !== 0
                if (mapFilter === 'unmapped') return (!m || !m.company_id) && (!m || m.active !== 0)
                if (mapFilter === 'deactivated') return m?.active === 0
                return !m || m.active !== 0 // 'all' hides deactivated
              }).map(sup => {
                const existing = companyMap.find(m => m.dbf_sup_code === sup.sup_code)
                const isDeactivated = existing?.active === 0
                return (
                  <tr key={sup.sup_code} style={{ borderBottom: `1px solid ${C.border}`, opacity: isDeactivated ? 0.5 : 1 }}>
                    <td style={{ padding: 8, fontWeight: 700, fontFamily: font, color: C.accent }}>{sup.sup_code}</td>
                    <td style={{ padding: 8, color: C.text }}>{sup.sup_desc}</td>
                    <td style={{ padding: 8 }}>
                      {!isDeactivated ? (
                        <select value={existing?.company_id || ''}
                          onChange={e => saveMapping(sup.sup_code, e.target.value ? parseInt(e.target.value) : null)}
                          style={{ padding: '6px 10px', fontSize: '0.88rem', borderRadius: 6, border: `1px solid ${C.border}`, background: C.surfaceAlt, color: C.text, fontFamily: fontUI }}>
                          <option value="">— Not mapped —</option>
                          {companies.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}
                        </select>
                      ) : (
                        <span style={{ color: C.textMuted, fontSize: '0.85em' }}>{existing?.company_code || '— Not mapped —'}</span>
                      )}
                    </td>
                    <td style={{ padding: 8, textAlign: 'center' }}>
                      <button onClick={async () => {
                        try {
                          // Ensure supplier exists in map first
                          if (!existing) await saveMapping(sup.sup_code, null)
                          await axios.put(`/api/company-map/${sup.sup_code}/toggle`)
                          const { data } = await axios.get('/api/company-map')
                          setCompanyMap(data)
                        } catch {}
                      }} style={{ ...btnStyle(isDeactivated ? C.green : C.red, false), padding: '4px 10px', fontSize: '0.72rem' }}>
                        {isDeactivated ? 'Activate' : 'Deactivate'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* ── Custom / Pending Suppliers ──────────────────────────── */}
          {customSuppliers.length > 0 && (
            <>
              <div style={{ marginTop: 28, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.amber, margin: 0 }}>Pending Suppliers</h2>
                <span style={{ padding: '3px 10px', borderRadius: 6, fontSize: '0.75em', fontWeight: 700, background: C.amberDim, color: C.amber }}>{customSuppliers.filter(s => s.status === 'pending').length} pending</span>
              </div>
              <p style={{ fontSize: '0.85em', color: C.textMuted, marginBottom: 14 }}>Suppliers typed manually. Map them to an actual DBF supplier or mark as new customer.</p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                    <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Name</th>
                    <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Status</th>
                    <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Map to Supplier</th>
                    <th style={{ textAlign: 'center', padding: 8, color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customSuppliers.map(cs => (
                    <tr key={cs.id} style={{ borderBottom: `1px solid ${C.border}`, opacity: cs.status !== 'pending' ? 0.6 : 1 }}>
                      <td style={{ padding: 8, fontWeight: 700, color: C.text }}>{cs.name}</td>
                      <td style={{ padding: 8 }}>
                        <span style={{ padding: '3px 10px', borderRadius: 6, fontSize: '0.72em', fontWeight: 700,
                          background: cs.status === 'pending' ? C.amberDim : cs.status === 'mapped' ? C.greenDim : C.accentDim,
                          color: cs.status === 'pending' ? C.amber : cs.status === 'mapped' ? C.green : C.accent
                        }}>{cs.status === 'new_customer' ? 'new customer' : cs.status}{cs.status === 'mapped' && cs.mapped_sup_desc ? ` → ${cs.mapped_sup_desc}` : ''}</span>
                      </td>
                      <td style={{ padding: 8 }}>
                        {cs.status === 'pending' && (
                          <select value={cs.mapped_sup_code || ''}
                            onChange={async e => {
                              const code = e.target.value
                              if (!code) return
                              const sup = dbfSuppliers.find(s => s.sup_code === code)
                              const { data } = await axios.put(`/api/custom-suppliers/${cs.id}`, { status: 'mapped', mapped_sup_code: code, mapped_sup_desc: sup?.sup_desc || code })
                              setCustomSuppliers(prev => prev.map(x => x.id === cs.id ? data : x))
                            }}
                            style={{ padding: '6px 10px', fontSize: '0.88rem', borderRadius: 6, border: `1px solid ${C.border}`, background: C.surfaceAlt, color: C.text, fontFamily: fontUI, maxWidth: 200 }}>
                            <option value="">— Select supplier —</option>
                            {dbfSuppliers.map(s => <option key={s.sup_code} value={s.sup_code}>{s.sup_desc} ({s.sup_code})</option>)}
                          </select>
                        )}
                      </td>
                      <td style={{ padding: 8, textAlign: 'center' }}>
                        {cs.status === 'pending' && (
                          <button onClick={async () => {
                            const { data } = await axios.put(`/api/custom-suppliers/${cs.id}`, { status: 'new_customer' })
                            setCustomSuppliers(prev => prev.map(x => x.id === cs.id ? data : x))
                          }} style={{ ...btnStyle(C.accent, false), padding: '5px 12px', fontSize: '0.76rem' }}>New Customer</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── WRONG PRICE REPORT ───────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'wrongPrice' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.red, margin: 0 }}>Wrong Price Report</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => nav('priceHistory')} style={btnStyle(C.textDim, false)}>History</button>
              {wrongPriceTab === 'sell' && wrongPriceItems.length > 0 && <button onClick={printWrongPrices} style={btnStyle(C.red, false)}>Print</button>}
              <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
            </div>
          </div>

          {/* Sub-tabs: Sell Price (BO) vs Cost (Receiver) */}
          <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: C.surfaceAlt, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
            <button onClick={() => setWrongPriceTab('sell')}
              style={{ flex: 1, padding: '8px 6px', border: wrongPriceTab === 'sell' ? `1px solid ${C.red}` : '1px solid transparent', borderRadius: 6,
                background: wrongPriceTab === 'sell' ? C.redDim : 'transparent', color: wrongPriceTab === 'sell' ? C.red : C.textMuted,
                cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, fontFamily: fontUI }}>
              Sell Price (BO)  <span style={{ fontSize: '0.78em', opacity: 0.7 }}>· {wrongPriceItems.length}</span>
            </button>
            <button onClick={() => setWrongPriceTab('cost')}
              style={{ flex: 1, padding: '8px 6px', border: wrongPriceTab === 'cost' ? `1px solid ${C.green}` : '1px solid transparent', borderRadius: 6,
                background: wrongPriceTab === 'cost' ? C.greenDim : 'transparent', color: wrongPriceTab === 'cost' ? C.green : C.textMuted,
                cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, fontFamily: fontUI }}>
              Receiving Cost  <span style={{ fontSize: '0.78em', opacity: 0.7 }}>· {costMismatches.length}</span>
            </button>
          </div>

          {/* SELL PRICE TAB (existing BO data) */}
          {wrongPriceTab === 'sell' && (wrongPriceItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>
              <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.4 }}>&#10003;</div>
              <p>No sell-price corrections pending</p>
            </div>
          ) : (
            <>
              <div style={{ ...cardStyle(C.red), background: C.redBg, padding: '10px 16px', color: C.red, fontWeight: 700, fontSize: '0.88rem' }}>
                {wrongPriceItems.length} item{wrongPriceItems.length !== 1 ? 's' : ''} with wrong sell price
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.red}40` }}>
                    {['Barcode','Product','Supplier','System','Actual','Diff','',''].map((h, i) => (
                      <th key={i} style={{ padding: '8px 4px', textAlign: i >= 3 && i <= 5 ? 'right' : 'left', color: C.textMuted, fontWeight: 700, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {wrongPriceItems.map((item, i) => {
                    const diff = Math.round((item.sell_price - item.original_price) * 100) / 100
                    return (
                      <tr key={i} style={{ borderBottom: `1px solid ${C.border}` }}>
                        <td style={{ padding: '8px 4px', fontSize: '0.82em', fontFamily: font, color: C.textMuted }}>{item.barcode}</td>
                        <td style={{ padding: '8px 4px', fontWeight: 600, color: C.text }}>{item.prod_desc}</td>
                        <td style={{ padding: '8px 4px', fontSize: '0.82em', color: C.textDim }}>{item.selected_sup_desc || '—'}{item.bo_number && <div style={{ fontSize: '0.8em', color: C.textMuted }}>{item.bo_number}</div>}</td>
                        <td style={{ textAlign: 'right', padding: '8px 4px', textDecoration: 'line-through', color: C.textMuted, fontFamily: font }}>{fmt(item.original_price)}</td>
                        <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 800, color: C.red, fontFamily: font }}>{fmt(item.sell_price)}</td>
                        <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 700, fontFamily: font, color: diff > 0 ? C.red : C.green }}>{diff > 0 ? '+' : ''}{fmt(diff)}</td>
                        <td style={{ padding: '8px 4px', textAlign: 'center' }}>{item.is_fixed && <span style={{ color: C.green, fontSize: '0.72em', fontWeight: 800, letterSpacing: '0.05em' }}>FIXED</span>}</td>
                        <td style={{ padding: '8px 2px' }}>
                          <button onClick={async () => { await axios.post(`/api/wrong-prices/clear/${item.id}`); setWrongPriceItems(prev => prev.filter(x => x.id !== item.id)) }}
                            style={{ border: 'none', background: 'none', color: C.red, cursor: 'pointer', fontSize: '1rem', opacity: 0.7 }}>&#10005;</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </>
          ))}

          {/* COST TAB (Receiver-detected drift) */}
          {wrongPriceTab === 'cost' && (costMismatches.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>
              <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.4 }}>&#10003;</div>
              <p>No cost mismatches — POS prices in sync</p>
            </div>
          ) : (
            <>
              <div style={{ ...cardStyle(C.green), background: C.greenBg, padding: '10px 16px', color: C.green, fontWeight: 700, fontSize: '0.88rem' }}>
                {costMismatches.length} product{costMismatches.length !== 1 ? 's' : ''} where receipt cost differs from POS — update POS UNIT_COST and clear
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.green}40` }}>
                    {['Barcode','Product','Supplier','POS Cost','Real Cost','Diff','Receipt#','',''].map((h, i) => (
                      <th key={i} style={{ padding: '8px 4px', textAlign: i >= 3 && i <= 5 ? 'right' : 'left', color: C.textMuted, fontWeight: 700, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {costMismatches.map(m => (
                    <tr key={m.id} style={{ borderBottom: `1px solid ${C.border}`, opacity: m.is_now_resolved ? 0.55 : 1 }}>
                      <td style={{ padding: '8px 4px', fontSize: '0.82em', fontFamily: font, color: C.textMuted }}>{m.barcode}</td>
                      <td style={{ padding: '8px 4px', fontWeight: 600, color: C.text }}>{m.prod_desc}</td>
                      <td style={{ padding: '8px 4px', fontSize: '0.82em', color: C.textDim }}>{m.sup_desc}</td>
                      <td style={{ textAlign: 'right', padding: '8px 4px', textDecoration: 'line-through', color: C.textMuted, fontFamily: font }}>{fmt(m.pos_unit_cost)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 800, color: C.green, fontFamily: font }}>{fmt(m.receipt_unit_cost_net)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 700, fontFamily: font, color: m.variance > 0 ? C.red : C.green }}>{m.variance > 0 ? '+' : ''}{fmt(m.variance)}</td>
                      <td style={{ padding: '8px 4px', fontSize: '0.82em', color: C.textMuted, fontFamily: font }}>{m.receipt_no || '—'}</td>
                      <td style={{ padding: '8px 4px', textAlign: 'center' }}>{m.is_now_resolved && <span style={{ color: C.green, fontSize: '0.72em', fontWeight: 800, letterSpacing: '0.05em' }}>FIXED</span>}</td>
                      <td style={{ padding: '8px 2px' }}>
                        <button onClick={async () => { await axios.post(`/api/cost-mismatches/${m.id}/resolve`); setCostMismatches(prev => prev.filter(x => x.id !== m.id)) }}
                          style={{ border: 'none', background: 'none', color: C.green, cursor: 'pointer', fontSize: '1rem', opacity: 0.7 }}>&#10005;</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ))}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── PRICE CHANGE HISTORY ─────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'priceHistory' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.textDim, margin: 0 }}>Price Change History</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => nav('wrongPrice')} style={btnStyle(C.red, false)}>Wrong Price</button>
              <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
            </div>
          </div>

          {priceHistory.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>No price change history.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                  {['Barcode','Product','Supplier','System','Corrected','Status','Date'].map((h, i) => (
                    <th key={i} style={{ padding: '8px 4px', textAlign: i >= 3 && i <= 4 ? 'right' : i === 5 ? 'center' : 'left', color: C.textMuted, fontWeight: 700, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {priceHistory.map((item, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${C.border}`, opacity: item.status === 'resolved' ? 0.55 : 1 }}>
                    <td style={{ padding: '8px 4px', fontSize: '0.82em', fontFamily: font, color: C.textMuted }}>{item.barcode}</td>
                    <td style={{ padding: '8px 4px', color: C.text }}>{item.prod_desc}</td>
                    <td style={{ padding: '8px 4px', fontSize: '0.82em', color: C.textDim }}>{item.supplier_desc || '—'}{item.bo_number && <div style={{ fontSize: '0.8em', color: C.textMuted }}>{item.bo_number}</div>}</td>
                    <td style={{ textAlign: 'right', padding: '8px 4px', textDecoration: 'line-through', color: C.textMuted, fontFamily: font }}>{fmt(item.original_price)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 4px', fontWeight: 700, color: C.red, fontFamily: font }}>{fmt(item.corrected_price)}</td>
                    <td style={{ textAlign: 'center', padding: '8px 4px' }}>
                      <span style={{ padding: '3px 10px', borderRadius: 6, fontSize: '0.72em', fontWeight: 700, background: item.status === 'resolved' ? C.greenDim : C.redDim, color: item.status === 'resolved' ? C.green : C.red }}>{item.status === 'resolved' ? 'Resolved' : 'Pending'}</span>
                    </td>
                    <td style={{ padding: '8px 4px', fontSize: '0.78em', color: C.textMuted }}>{item.corrected_at || item.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── PRICE TAG PRINTER ────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'priceTag' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.amber, margin: 0 }}>Price Tag Printer</h2>
            <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
          </div>

          {/* Scan input */}
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Scan Barcode</label>
            <input ref={tagInputRef} value={tagScanInput}
              onChange={e => setTagScanInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleTagScan() } }}
              placeholder="Scan or type qty*barcode — press Enter"
              autoFocus
              style={{ ...inputStyle, padding: '16px 18px', fontSize: '1.15rem', borderColor: loading ? C.amber : C.amber, fontFamily: font }}
            />
          </div>

          {/* Tag count */}
          {tagItems.length > 0 && (
            <div style={{ ...cardStyle(C.amber), background: C.amberBg, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Products</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: C.amber }}>{tagItems.length} product{tagItems.length !== 1 ? 's' : ''}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Total Tags</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: C.amber, fontFamily: font }}>{tagItems.reduce((s, i) => s + i.qty, 0)}</div>
              </div>
            </div>
          )}

          {/* Items table */}
          {tagItems.length > 0 && (
            <>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem', marginBottom: 14 }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                    <th style={{ padding: '8px 6px', textAlign: 'left', color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Product</th>
                    <th style={{ padding: '8px 4px', textAlign: 'right', width: 80, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em' }}>Price</th>
                    <th style={{ padding: '8px 4px', textAlign: 'center', width: 50, color: C.textMuted, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em' }}>Tags</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {tagItems.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: `1px solid ${C.border}` }}>
                      <td style={{ padding: '10px 6px', fontWeight: 600, color: C.text }}>{item.prod_desc}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: font, color: C.amber }}>&#8369;{fmt(item.sell_price)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 800, color: C.accent, fontFamily: font }}>{item.qty}</td>
                      <td>
                        <button onClick={() => setTagItems(prev => prev.filter((_, i) => i !== idx))} style={{ border: 'none', background: 'none', color: C.red, cursor: 'pointer', fontSize: '1.1rem', padding: '2px 6px', opacity: 0.7 }}>&#10005;</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: 'flex', gap: 8, position: 'sticky', bottom: 0, zIndex: 10, background: C.bg, paddingTop: 10, paddingBottom: 6 }}>
                <button onClick={printPriceTags}
                  style={{ flex: 1, padding: '16px', fontSize: '1.1rem', fontWeight: 800, fontFamily: fontUI, background: C.amber, color: '#000', border: 'none', borderRadius: 10, cursor: 'pointer', letterSpacing: '0.03em', transition: 'all 0.15s' }}>
                  Print {tagItems.reduce((s, i) => s + i.qty, 0)} Price Tag{tagItems.reduce((s, i) => s + i.qty, 0) !== 1 ? 's' : ''}
                </button>
                <button onClick={() => setTagItems([])}
                  style={{ padding: '16px 20px', fontSize: '1.1rem', fontWeight: 800, fontFamily: fontUI, background: C.surface, color: C.textDim, border: `1.5px solid ${C.border}`, borderRadius: 10, cursor: 'pointer' }}>
                  Clear
                </button>
              </div>
            </>
          )}

          {tagItems.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: C.textMuted }}>
              <div style={{ fontSize: '2.2rem', marginBottom: 8, opacity: 0.4 }}>{'\u{1F3F7}'}</div>
              <p style={{ fontSize: '0.92rem', margin: 0 }}>Scan a barcode to generate price tags</p>
              <p style={{ fontSize: '0.8rem', margin: '6px 0 0', color: C.textMuted }}>Tip: type <span style={{ fontFamily: font, color: C.accent }}>3*barcode</span> to print 3 tags</p>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* ── RECEIPT ENCODING + INVENTORY ─────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {view === 'receipt' && (() => {
        const totals = computeTotals()
        const filteredSuppliers = receiptSupplierInput.trim()
          ? suppliers.filter(s => (s.sup_desc || '').toLowerCase().includes(receiptSupplierInput.toLowerCase()) || (s.sup_code || '').includes(receiptSupplierInput)).slice(0, 12)
          : []
        const lastSync = syncStatus.last_sync ? new Date(syncStatus.last_sync).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }) : 'never'
        const isFiber = (receiptSupplier?.sup_desc || '').toUpperCase().includes('FIBER')
        return (
          <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.green, margin: 0 }}>Receiver</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => { setReceiptSubview('form') }} style={btnStyle(C.green, receiptSubview === 'form')}>New</button>
                <button onClick={() => { setReceiptSubview('list'); loadReceiptList() }} style={btnStyle(C.accent, receiptSubview === 'list')}>List</button>
                <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
              </div>
            </div>

            {/* Sync status bar */}
            <div style={{ ...cardStyle(C.border), display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 14px', fontSize: '0.82rem' }}>
              <div style={{ color: C.textDim }}>
                <span style={{ color: C.textMuted }}>Products:</span> <span style={{ fontFamily: font, color: C.text, fontWeight: 700 }}>{syncStatus.count}</span>
                <span style={{ marginLeft: 12, color: C.textMuted }}>Suppliers:</span> <span style={{ fontFamily: font, color: C.text, fontWeight: 700 }}>{syncStatus.supplier_count || 0}</span>
                <span style={{ marginLeft: 12, color: C.textMuted }}>Last sync:</span> <span style={{ color: C.text }}>{lastSync}</span>
              </div>
              <button onClick={syncProducts} disabled={syncing} style={{ ...btnStyle(C.accent, false), padding: '6px 14px', fontSize: '0.8rem' }}>
                {syncing ? 'Syncing...' : 'Sync from POS'}
              </button>
            </div>

            {/* ── FORM SUBVIEW ──────────────────────────────────────── */}
            {receiptSubview === 'form' && (
              <>
                {/* Supplier picker (same UX as BO) */}
                {!receiptSupplier && (
                  <div style={{ marginTop: 30 }}>
                    <div style={{ textAlign: 'center', marginBottom: 20 }}>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 6px' }}>Select Supplier</h3>
                      <p style={{ color: C.textDim, fontSize: '0.85rem', margin: 0 }}>{suppliers.length === 0 ? 'Loading suppliers from supplier.dbf...' : 'Type the supplier name to begin encoding receipt'}</p>
                    </div>
                    <div style={{ position: 'relative', maxWidth: 500, margin: '0 auto' }}>
                      <input ref={receiptSupplierRef} value={receiptSupplierInput}
                        onChange={e => { setReceiptSupplierInput(e.target.value.toUpperCase()); setShowSupplierSuggestions(true) }}
                        onFocus={() => { if (receiptSupplierInput.trim()) setShowSupplierSuggestions(true) }}
                        onKeyDown={e => { if (e.key === 'Enter' && filteredSuppliers.length > 0) { e.preventDefault(); selectReceiptSupplier(filteredSuppliers[0]) } }}
                        placeholder="Type supplier name..." autoFocus
                        style={{ ...inputStyle, padding: '18px 20px', fontSize: '1.2rem', borderColor: C.green, textAlign: 'center' }} />
                      {showSupplierSuggestions && filteredSuppliers.length > 0 && (
                        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 10, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: '0 8px 32px rgba(0,0,0,0.5)', maxHeight: 360, overflowY: 'auto', marginTop: 6 }}>
                          {filteredSuppliers.map((s, i) => (
                            <div key={s.sup_code} onClick={() => selectReceiptSupplier(s)}
                              style={{ padding: '14px 18px', cursor: 'pointer', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: i === 0 ? C.surfaceHover : 'transparent' }}
                              onMouseEnter={e => e.currentTarget.style.background = C.surfaceHover}
                              onMouseLeave={e => e.currentTarget.style.background = i === 0 ? C.surfaceHover : 'transparent'}>
                              <div>
                                <span style={{ fontWeight: 700, fontSize: '1rem', color: C.text }}>{s.sup_desc}</span>
                                <span style={{ color: C.textMuted, fontSize: '0.8em', marginLeft: 8, fontFamily: font }}>{s.sup_code}</span>
                              </div>
                              {s.company_code && <span style={{ background: C.accentDim, color: C.accent, padding: '3px 10px', borderRadius: 6, fontSize: '0.78em', fontWeight: 700 }}>{s.company_code}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {receiptSupplier && receiptProfile && (
                  <>
                    {/* Editing indicator */}
                    {editingReceiptId && (
                      <div style={{ ...cardStyle(C.amber), background: C.amberBg, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontSize: '0.85rem', color: C.amber, fontWeight: 700 }}>
                          Editing draft #{editingReceiptId} — saving will replace the original
                        </div>
                        <button onClick={() => { setEditingReceiptId(null); clearReceiptSupplier() }} style={{ ...btnStyle(C.textDim, false), padding: '5px 12px', fontSize: '0.78rem' }}>Cancel Edit</button>
                      </div>
                    )}

                    {/* Supplier bar */}
                    <div style={{ ...cardStyle(C.green), display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: C.green }}></div>
                        <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>{receiptSupplier.sup_desc}</span>
                        <span style={{ color: C.textMuted, fontSize: '0.78em', fontFamily: font }}>{receiptSupplier.sup_code}</span>
                        {receiptSupplier.company_code && <span style={{ background: C.accentDim, color: C.accent, padding: '2px 8px', borderRadius: 5, fontSize: '0.7em', fontWeight: 700 }}>{receiptSupplier.company_code}</span>}
                        {isFiber && <span style={{ background: C.greenDim, color: C.green, padding: '2px 8px', borderRadius: 5, fontSize: '0.7em', fontWeight: 700 }}>FIBERWORLD</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => setShowProfile(s => !s)} style={{ ...btnStyle(C.accent, showProfile), padding: '6px 12px', fontSize: '0.78rem' }}>Profile</button>
                        <button onClick={clearReceiptSupplier} style={{ ...btnStyle(C.textDim, false), padding: '6px 12px', fontSize: '0.78rem' }}>Change</button>
                      </div>
                    </div>

                    {/* Profile editor */}
                    {showProfile && (
                      <div style={{ ...cardStyle(C.accent), background: C.surfaceAlt }}>
                        <div style={{ fontSize: '0.75rem', color: C.textMuted, fontWeight: 700, letterSpacing: '0.1em', marginBottom: 10 }}>RECEIPT PROFILE</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
                          <div>
                            <label style={labelStyle}>VAT mode</label>
                            <select value={receiptProfile.vat_mode} onChange={e => setReceiptProfile(p => ({ ...p, vat_mode: e.target.value }))} style={inputStyle}>
                              <option value="exclusive">Exclusive (add VAT)</option>
                              <option value="inclusive">Inclusive (VAT in price)</option>
                              <option value="exempt">Exempt (no VAT)</option>
                            </select>
                          </div>
                          <div>
                            <label style={labelStyle}>VAT %</label>
                            <input type="number" value={receiptProfile.vat_rate} onChange={e => setReceiptProfile(p => ({ ...p, vat_rate: e.target.value }))} style={inputStyle} />
                          </div>
                          <div>
                            <label style={labelStyle}>Default unit</label>
                            <select value={receiptProfile.default_unit_mode} onChange={e => setReceiptProfile(p => ({ ...p, default_unit_mode: e.target.value }))} style={inputStyle}>
                              <option value="pcs">Pieces</option>
                              <option value="case">Case</option>
                              <option value="both">Both (mixed)</option>
                            </select>
                          </div>
                          <div>
                            <label style={labelStyle}>Lookup priority</label>
                            <select value={receiptProfile.item_lookup_priority} onChange={e => setReceiptProfile(p => ({ ...p, item_lookup_priority: e.target.value }))} style={inputStyle}>
                              <option value="barcode,item_code,name">Barcode → Code → Name</option>
                              <option value="item_code,barcode,name">Code → Barcode → Name</option>
                              <option value="name,item_code,barcode">Name → Code → Barcode</option>
                            </select>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', color: C.text, cursor: 'pointer' }}>
                            <input type="checkbox" checked={!!receiptProfile.has_header_discount} onChange={e => setReceiptProfile(p => ({ ...p, has_header_discount: e.target.checked ? 1 : 0 }))} />
                            Has header discount
                          </label>
                          {!!receiptProfile.has_header_discount && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: '0.85rem', color: C.textDim }}>Default %:</span>
                              <input type="number" step="0.1" value={receiptProfile.default_discount_pct} onChange={e => setReceiptProfile(p => ({ ...p, default_discount_pct: e.target.value }))} style={{ ...inputStyle, width: 80, padding: '6px 10px' }} />
                            </div>
                          )}
                        </div>
                        <button onClick={saveProfile} style={{ ...btnStyle(C.accent, true), padding: '8px 18px' }}>Save Profile</button>
                      </div>
                    )}

                    {/* Receipt header form */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                      <div>
                        <label style={labelStyle}>Receipt #</label>
                        <input value={receiptHeader.receipt_no}
                          onChange={e => setReceiptHeader(h => ({ ...h, receipt_no: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); receiptScanRef.current?.focus() } }}
                          placeholder="optional — Enter to start scanning" style={inputStyle} />
                      </div>
                      <div>
                        <label style={labelStyle}>Date</label>
                        <input type="date" value={receiptHeader.receipt_date} onChange={e => setReceiptHeader(h => ({ ...h, receipt_date: e.target.value }))} style={inputStyle} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 14, padding: '10px 14px', background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                      <div style={{ fontSize: '0.82rem', color: C.textDim }}>
                        <span style={{ color: C.textMuted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginRight: 6 }}>VAT</span>
                        <span style={{ color: C.text, fontWeight: 700, textTransform: 'capitalize' }}>{receiptHeader.vat_mode}</span>
                        {receiptHeader.vat_mode !== 'exempt' && <span style={{ color: C.text, fontWeight: 700, marginLeft: 4 }}>{receiptHeader.vat_rate}%</span>}
                        <span style={{ color: C.textMuted, marginLeft: 8, fontSize: '0.74rem' }}>· edit in Profile</span>
                      </div>
                      {!!receiptProfile.has_header_discount && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <label style={{ fontSize: '0.72rem', color: C.textMuted, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Discount %</label>
                          <input type="number" step="0.01" value={receiptHeader.discount_pct} onChange={e => setReceiptHeader(h => ({ ...h, discount_pct: e.target.value }))}
                            style={{ ...inputStyle, padding: '6px 10px', width: 90, fontSize: '0.92rem', fontFamily: font, textAlign: 'right' }} />
                        </div>
                      )}
                    </div>

                    {/* Smart input */}
                    <div style={{ marginBottom: 12 }}>
                      <label style={labelStyle}>Add Item ({receiptProfile.item_lookup_priority.split(',')[0].replace('_', ' ')})</label>
                      <input ref={receiptScanRef} value={receiptScanInput}
                        onChange={e => setReceiptScanInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); lookupReceiptProduct() } }}
                        placeholder={`Type ${receiptProfile.item_lookup_priority.split(',').join(' / ')} — qty*code for quantity`}
                        autoFocus style={{ ...inputStyle, padding: '14px 16px', fontSize: '1.05rem', borderColor: C.green, fontFamily: font }} />
                    </div>

                    {/* Match picker (multiple results) */}
                    {receiptMatches.length > 1 && (
                      <div style={{ ...cardStyle(C.amber), background: C.amberBg }}>
                        <div style={{ fontSize: '0.78rem', color: C.amber, fontWeight: 700, marginBottom: 8 }}>{receiptMatches.length} matches — pick one:</div>
                        <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                          {receiptMatches.map(p => (
                            <div key={p.prod_code} onClick={() => openPendingLine(p, 1)}
                              style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: C.text, fontSize: '0.88rem' }}>{p.prod_desc}</span>
                              <span style={{ color: C.textMuted, fontSize: '0.78rem', fontFamily: font }}>{p.prod_code}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Lines table */}
                    {receiptLines.length > 0 && (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginBottom: 12, tableLayout: 'fixed' }}>
                        <thead>
                          <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                            <th style={{ padding: '8px 6px', textAlign: 'left', color: C.textMuted, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Item</th>
                            <th style={{ padding: '8px 4px', textAlign: 'center', width: 70, color: C.textMuted, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Qty</th>
                            <th style={{ padding: '8px 4px', textAlign: 'center', width: 90, color: C.textMuted, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Unit</th>
                            <th style={{ padding: '8px 4px', textAlign: 'right', width: 100, color: C.textMuted, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Price</th>
                            <th style={{ padding: '8px 4px', textAlign: 'right', width: 110, color: C.textMuted, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Total</th>
                            <th style={{ width: 32 }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {receiptLines.map((l, idx) => (
                            <tr key={idx} style={{ borderBottom: `1px solid ${C.border}` }}>
                              <td style={{ padding: '8px 6px', verticalAlign: 'middle' }}>
                                <div style={{ fontWeight: 600, color: C.text, fontSize: '0.88rem', wordBreak: 'break-word' }}>{l.prod_desc}</div>
                                <div style={{ fontSize: '0.72rem', color: C.textMuted, fontFamily: font, marginTop: 2 }}>{l.item_code || l.barcode}</div>
                              </td>
                              <td style={{ padding: '4px 4px' }}>
                                <input type="number" step="any" value={l.input_qty} onChange={e => updateLineField(idx, 'input_qty', e.target.value)}
                                  style={{ ...inputStyle, padding: '6px 4px', textAlign: 'center', fontSize: '0.92rem', fontFamily: font }} />
                              </td>
                              <td style={{ padding: '4px 4px' }}>
                                {l.case_qty > 1 ? (
                                  <select value={l.input_unit} onChange={e => {
                                    const newUnit = e.target.value
                                    setReceiptLines(prev => {
                                      const u = [...prev]
                                      const oldUnit = u[idx].input_unit
                                      let newPrice = u[idx].unit_price
                                      if (oldUnit === 'case' && newUnit === 'pcs') newPrice = round2(u[idx].unit_price / u[idx].case_qty)
                                      else if (oldUnit === 'pcs' && newUnit === 'case') newPrice = round2(u[idx].unit_price * u[idx].case_qty)
                                      u[idx] = { ...u[idx], input_unit: newUnit, unit_price: newPrice, line_total: round2((parseFloat(u[idx].input_qty) || 0) * newPrice) }
                                      return u
                                    })
                                  }} style={{ ...inputStyle, padding: '6px 2px', fontSize: '0.8rem', textAlign: 'center' }}>
                                    <option value="pcs">pcs</option>
                                    <option value="case">case×{l.case_qty}</option>
                                  </select>
                                ) : (
                                  <span style={{ color: C.textMuted, fontSize: '0.82rem' }}>pcs</span>
                                )}
                              </td>
                              <td style={{ padding: '4px 4px' }}>
                                <input type="number" step="0.01" value={l.unit_price} onChange={e => updateLineField(idx, 'unit_price', e.target.value)}
                                  style={{ ...inputStyle, padding: '6px 6px', textAlign: 'right', fontSize: '0.92rem', fontFamily: font, borderColor: parseFloat(l.unit_price) > 0 ? C.border : C.amber }} />
                                {l.pos_unit_cost > 0 && parseFloat(l.unit_price) === 0 && (
                                  <div style={{ fontSize: '0.66rem', color: C.textMuted, textAlign: 'right', marginTop: 2 }}>POS {fmt(l.input_unit === 'case' ? l.pos_unit_cost * l.case_qty : l.pos_unit_cost)}</div>
                                )}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: font, color: C.text, padding: '8px 6px', fontSize: '0.92rem' }}>{fmt(l.line_total)}</td>
                              <td style={{ textAlign: 'center', padding: '4px 0' }}>
                                <button onClick={() => removeReceiptLine(idx)} style={{ border: 'none', background: 'none', color: C.red, cursor: 'pointer', fontSize: '1.1rem', opacity: 0.7, padding: 4 }}>&#10005;</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {/* Totals card */}
                    {receiptLines.length > 0 && (
                      <div style={{ ...cardStyle(C.green), background: C.greenBg }}>
                        <table style={{ width: '100%', fontSize: '0.9rem', fontFamily: font }}>
                          <tbody>
                            <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Subtotal</td><td style={{ textAlign: 'right', color: C.text, fontWeight: 600 }}>&#8369;{fmt(totals.subtotal)}</td></tr>
                            {totals.discountAmt > 0 && (
                              <tr><td style={{ color: C.amber, padding: '3px 0' }}>Discount ({receiptHeader.discount_pct}%)</td><td style={{ textAlign: 'right', color: C.amber, fontWeight: 600 }}>−&#8369;{fmt(totals.discountAmt)}</td></tr>
                            )}
                            {totals.discountAmt > 0 && (
                              <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Net</td><td style={{ textAlign: 'right', color: C.text, fontWeight: 600 }}>&#8369;{fmt(totals.net)}</td></tr>
                            )}
                            {totals.vatAmt > 0 && (
                              <tr><td style={{ color: C.textDim, padding: '3px 0' }}>VAT ({receiptHeader.vat_rate}%) {receiptHeader.vat_mode === 'inclusive' ? '(incl)' : ''}</td><td style={{ textAlign: 'right', color: C.text, fontWeight: 600 }}>{receiptHeader.vat_mode === 'exclusive' ? '+' : ''}&#8369;{fmt(totals.vatAmt)}</td></tr>
                            )}
                            <tr style={{ borderTop: `1px solid ${C.green}40` }}>
                              <td style={{ color: C.green, padding: '6px 0 3px', fontWeight: 800, fontSize: '0.92rem' }}>Computed Total</td>
                              <td style={{ textAlign: 'right', color: C.green, fontWeight: 900, fontSize: '1.15rem', padding: '6px 0 3px' }}>&#8369;{fmt(totals.computedTotal)}</td>
                            </tr>
                          </tbody>
                        </table>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                          <label style={{ fontSize: '0.78rem', color: C.textMuted, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Receipt Total:</label>
                          <input type="number" step="0.01" value={receiptHeader.typed_total} onChange={e => setReceiptHeader(h => ({ ...h, typed_total: e.target.value }))}
                            placeholder="enter printed total" style={{ ...inputStyle, padding: '6px 10px', fontSize: '0.92rem', fontFamily: font, textAlign: 'right', flex: 1 }} />
                          {totals.typed != null && (
                            <span style={{ fontSize: '0.85rem', fontWeight: 800, fontFamily: font, color: Math.abs(totals.variance) < 0.05 ? C.green : C.red, whiteSpace: 'nowrap' }}>
                              {Math.abs(totals.variance) < 0.05 ? '✓ match' : `Δ ${totals.variance > 0 ? '+' : ''}${fmt(totals.variance)}`}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action buttons */}
                    {receiptLines.length > 0 && (
                      <div style={{ display: 'flex', gap: 8, position: 'sticky', bottom: 0, background: C.bg, paddingTop: 10, paddingBottom: 6 }}>
                        <button onClick={() => saveReceipt('draft')} disabled={loading}
                          style={{ flex: 1, padding: '14px', fontSize: '1rem', fontWeight: 700, fontFamily: fontUI, background: C.surface, color: C.text, border: `1.5px solid ${C.border}`, borderRadius: 10, cursor: loading ? 'not-allowed' : 'pointer' }}>
                          Save Draft
                        </button>
                        <button onClick={() => saveReceipt('post')} disabled={loading}
                          style={{ flex: 2, padding: '14px', fontSize: '1.05rem', fontWeight: 800, fontFamily: fontUI, background: loading ? C.textMuted : C.green, color: '#000', border: 'none', borderRadius: 10, cursor: loading ? 'not-allowed' : 'pointer', letterSpacing: '0.03em' }}>
                          {loading ? 'Posting...' : `Post Receipt — ₱${fmt(totals.computedTotal)}`}
                        </button>
                      </div>
                    )}

                    {receiptLines.length === 0 && (
                      <div style={{ textAlign: 'center', padding: '30px 20px', color: C.textMuted }}>
                        <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.4 }}>🧾</div>
                        <p style={{ fontSize: '0.92rem', margin: 0 }}>Type or scan to add items</p>
                        <p style={{ fontSize: '0.78rem', margin: '6px 0 0' }}>Tip: <span style={{ fontFamily: font, color: C.accent }}>5*ITEM_CODE</span> for qty 5</p>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── IMPORT SUBVIEW (bo.mdb one-time bootstrap) ───────── */}
            {receiptSubview === 'import' && (
              <>
                {/* Status card */}
                <div style={{ ...cardStyle(boMdbStatus?.exists ? C.green : C.red), background: boMdbStatus?.exists ? C.greenBg : C.redBg }}>
                  <div style={{ fontSize: '0.78rem', color: C.textMuted, fontWeight: 700, letterSpacing: '0.08em', marginBottom: 6 }}>BO.MDB STATUS</div>
                  <div style={{ fontSize: '0.85rem', color: C.text, fontFamily: font, marginBottom: 4 }}>{boMdbStatus?.path || '—'}</div>
                  {!boMdbStatus?.exists && <div style={{ color: C.red, fontSize: '0.85rem', fontWeight: 700 }}>File not found</div>}
                  {boMdbStatus?.exists && (
                    <div style={{ fontSize: '0.85rem', color: C.textDim }}>
                      <span>Total mappings: <span style={{ color: C.text, fontWeight: 700, fontFamily: font }}>{boMdbStatus.total_mappings}</span></span>
                      <span style={{ marginLeft: 14 }}>From bo.mdb: <span style={{ color: C.text, fontWeight: 700, fontFamily: font }}>{boMdbStatus.from_bo}</span></span>
                      <span style={{ marginLeft: 14 }}>Manual: <span style={{ color: C.text, fontWeight: 700, fontFamily: font }}>{boMdbStatus.manual}</span></span>
                      <span style={{ marginLeft: 14 }}>Aliases: <span style={{ color: C.text, fontWeight: 700, fontFamily: font }}>{boMdbStatus.aliases_set}</span></span>
                    </div>
                  )}
                </div>

                {/* Companies → suppliers mapping */}
                {boMdbStatus?.exists && (
                  <>
                    <div style={{ marginTop: 16, marginBottom: 10 }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 800, color: C.text, margin: 0 }}>Map bo.mdb companies → POS suppliers</h3>
                      <p style={{ fontSize: '0.82em', color: C.textMuted, margin: '4px 0 0' }}>For each Company string from bo.mdb, pick the matching POS supplier. Saved automatically; future imports use these aliases.</p>
                    </div>
                    {boCompanies.length === 0 && <div style={{ textAlign: 'center', padding: 30, color: C.textMuted }}>Loading bo.mdb companies...</div>}
                    {boCompanies.length > 0 && (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginBottom: 14 }}>
                        <thead>
                          <tr style={{ borderBottom: `2px solid ${C.borderLight}` }}>
                            <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>bo.mdb Company</th>
                            <th style={{ textAlign: 'right', padding: 8, color: C.textMuted, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', width: 60 }}>Rows</th>
                            <th style={{ textAlign: 'left', padding: 8, color: C.textMuted, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>POS Supplier</th>
                          </tr>
                        </thead>
                        <tbody>
                          {boCompanies.map(c => (
                            <tr key={c.bo_company} style={{ borderBottom: `1px solid ${C.border}`, opacity: c.sup_code ? 1 : 0.65 }}>
                              <td style={{ padding: 8, fontWeight: 600, color: C.text }}>{c.bo_company}</td>
                              <td style={{ padding: 8, textAlign: 'right', fontFamily: font, color: C.textDim }}>{c.count}</td>
                              <td style={{ padding: 8 }}>
                                <select value={c.sup_code || ''}
                                  onChange={e => saveBoAlias(c.bo_company, e.target.value)}
                                  style={{ padding: '6px 10px', fontSize: '0.85rem', borderRadius: 6, border: `1px solid ${C.border}`, background: C.surfaceAlt, color: C.text, fontFamily: fontUI, minWidth: 250 }}>
                                  <option value="">— Skip (no supplier) —</option>
                                  {suppliers.map(s => <option key={s.sup_code} value={s.sup_code}>{s.sup_desc} ({s.sup_code})</option>)}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={runSmartMap} disabled={importing}
                        style={{ flex: 1, padding: '14px', fontSize: '1rem', fontWeight: 800, fontFamily: fontUI, background: importing ? C.textMuted : C.accent, color: '#000', border: 'none', borderRadius: 10, cursor: importing ? 'not-allowed' : 'pointer', letterSpacing: '0.03em' }}>
                        {importing ? '...' : 'Smart Map'}
                      </button>
                      <button onClick={runBoImport} disabled={importing || !boCompanies.some(c => c.sup_code)}
                        style={{ flex: 2, padding: '14px', fontSize: '1rem', fontWeight: 800, fontFamily: fontUI, background: importing ? C.textMuted : '#c084fc', color: '#000', border: 'none', borderRadius: 10, cursor: importing ? 'not-allowed' : 'pointer', letterSpacing: '0.03em' }}>
                        {importing ? 'Importing...' : 'Run Import'}
                      </button>
                    </div>

                    {/* Result */}
                    {importResult && (
                      <div style={{ ...cardStyle(C.green), background: C.greenBg, marginTop: 14 }}>
                        <div style={{ fontSize: '0.78rem', color: C.textMuted, fontWeight: 700, letterSpacing: '0.08em', marginBottom: 8 }}>IMPORT RESULT</div>
                        <table style={{ width: '100%', fontSize: '0.88rem', fontFamily: font }}>
                          <tbody>
                            <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Mappings imported</td><td style={{ textAlign: 'right', color: C.green, fontWeight: 800 }}>{importResult.imported}</td></tr>
                            <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Products with case_qty backfilled</td><td style={{ textAlign: 'right', color: C.green, fontWeight: 800 }}>{importResult.backfilled}</td></tr>
                            <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Skipped (no alias for company)</td><td style={{ textAlign: 'right', color: C.amber, fontWeight: 700 }}>{importResult.skipped_no_alias}</td></tr>
                            <tr><td style={{ color: C.textDim, padding: '3px 0' }}>Skipped (barcode not in products)</td><td style={{ textAlign: 'right', color: C.textDim }}>{importResult.skipped_no_product}</td></tr>
                          </tbody>
                        </table>
                        {importResult.unmapped_companies?.length > 0 && (
                          <div style={{ marginTop: 8, fontSize: '0.78rem', color: C.amber }}>
                            Unmapped: {importResult.unmapped_companies.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ── LIST SUBVIEW ──────────────────────────────────────── */}
            {receiptSubview === 'list' && (
              <>
                {receiptList.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>No receipts yet.</div>}
                {receiptList.map(r => (
                  <div key={r.id} style={{ ...cardStyle(r.status === 'posted' ? C.green : r.status === 'voided' ? C.red : C.border), opacity: r.status === 'voided' ? 0.55 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ padding: '2px 8px', borderRadius: 5, fontSize: '0.7em', fontWeight: 800, background: r.status === 'posted' ? C.greenDim : r.status === 'voided' ? C.redDim : C.amberDim, color: r.status === 'posted' ? C.green : r.status === 'voided' ? C.red : C.amber, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{r.status}</span>
                        <span style={{ fontWeight: 800, color: C.text }}>{r.sup_desc || '—'}</span>
                        {r.receipt_no && <span style={{ fontSize: '0.78em', color: C.textMuted, fontFamily: font }}>{r.receipt_no}</span>}
                      </div>
                      <span style={{ fontWeight: 900, fontSize: '1.05rem', fontFamily: font, color: C.text }}>&#8369;{fmt(r.computed_total)}</span>
                    </div>
                    <div style={{ fontSize: '0.78em', color: C.textMuted }}>
                      {r.receipt_date && <span>{r.receipt_date} &middot; </span>}
                      {r.created_at}
                      {r.variance != 0 && <span style={{ color: C.red, marginLeft: 8 }}>Δ {fmt(r.variance)}</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      {r.status === 'draft' && <button onClick={() => loadReceiptForEdit(r.id)} style={{ ...btnStyle(C.accent, false), padding: '5px 12px', fontSize: '0.78rem' }}>Edit</button>}
                      {r.status === 'draft' && <button onClick={() => postDraftReceipt(r.id)} style={{ ...btnStyle(C.green, true), padding: '5px 12px', fontSize: '0.78rem' }}>Post</button>}
                      {r.status === 'draft' && <button onClick={() => deleteDraftReceipt(r.id)} style={{ ...btnStyle(C.red, false), padding: '5px 12px', fontSize: '0.78rem' }}>Delete</button>}
                      {r.status === 'posted' && <button onClick={() => voidReceipt(r.id)} style={{ ...btnStyle(C.red, false), padding: '5px 12px', fontSize: '0.78rem' }}>Void</button>}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )
      })()}

      </main>

      {/* ── ADD-LINE MODAL (centered overlay) ──────────────────────── */}
      {pendingLine && (
        <div onClick={cancelPendingLine}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') cancelPendingLine() }}
            style={{ background: C.surface, borderRadius: 14, padding: 24, width: 620, maxWidth: '92vw', border: `2px solid ${C.green}`, boxShadow: `0 20px 60px rgba(0,0,0,0.6), 0 0 60px ${C.green}25` }}>

            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: C.green, letterSpacing: '0.12em', marginBottom: 6 }}>ADD TO RECEIPT</div>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, color: C.text, marginBottom: 4 }}>{pendingLine.product.prod_desc}</div>
              <div style={{ fontSize: '0.78rem', color: C.textMuted, fontFamily: font }}>
                {pendingLine.product.prod_code}
                {pendingLine.product.item_code && pendingLine.product.item_code !== pendingLine.product.prod_code && ` · ${pendingLine.product.item_code}`}
                {pendingLine.product.unit_cost > 0 && <span style={{ marginLeft: 12, color: C.textDim }}>POS UNIT_COST: ₱{fmt(pendingLine.product.unit_cost)}/pc</span>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '90px 110px 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label style={labelStyle}>Qty</label>
                <input ref={pendingQtyRef} type="number" step="any" value={pendingLine.qty}
                  onChange={e => setPendingLine(p => ({ ...p, qty: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); pendingPriceRef.current?.focus(); pendingPriceRef.current?.select() } }}
                  style={{ ...inputStyle, padding: '14px 10px', textAlign: 'center', fontSize: '1.3rem', fontFamily: font, borderColor: C.green }} />
              </div>
              <div>
                <label style={labelStyle}>Unit</label>
                {pendingLine.case_qty > 1 ? (
                  <select value={pendingLine.unit}
                    onChange={e => {
                      const newUnit = e.target.value
                      setPendingLine(p => {
                        const posPerPc = parseFloat(p.product.unit_cost) || 0
                        const newPrice = newUnit === 'case' ? posPerPc * p.case_qty : posPerPc
                        return { ...p, unit: newUnit, unit_price: newPrice > 0 ? newPrice.toFixed(2) : '' }
                      })
                    }}
                    style={{ ...inputStyle, padding: '14px 6px', textAlign: 'center', fontSize: '0.95rem' }}>
                    <option value="pcs">pcs</option>
                    <option value="case">case×{pendingLine.case_qty}</option>
                  </select>
                ) : (
                  <div style={{ ...inputStyle, padding: '14px', textAlign: 'center', color: C.textMuted, background: C.surfaceAlt }}>pcs</div>
                )}
              </div>
              <div>
                <label style={labelStyle}>Unit Price (per {pendingLine.unit}) <span style={{ color: C.textMuted, fontWeight: 400 }}>· from POS</span></label>
                {(() => {
                  const posPerPc = round2(parseFloat(pendingLine.product.unit_cost) || 0)
                  const current = parseFloat(pendingLine.unit_price) || 0
                  // Compute per-pc cost from typed price (matches backend logic)
                  const ourPerPc = pendingLine.unit === 'case' && pendingLine.case_qty > 0
                    ? round2(current / pendingLine.case_qty)
                    : round2(current)
                  const perPcDelta = round2(ourPerPc - posPerPc)
                  const wouldFlag = posPerPc > 0 && current > 0 && Math.abs(perPcDelta) >= 0.01
                  // Visual delta in user's chosen unit (for display)
                  const posInUnit = pendingLine.unit === 'case' ? round2(posPerPc * pendingLine.case_qty) : posPerPc
                  const unitDelta = round2(current - posInUnit)
                  const hasUnitDelta = posInUnit > 0 && current > 0 && Math.abs(unitDelta) >= 0.01
                  const flagColor = perPcDelta > 0 ? C.amber : C.green
                  return (
                    <>
                      <input ref={pendingPriceRef} type="number" step="0.01" value={pendingLine.unit_price}
                        onChange={e => setPendingLine(p => ({ ...p, unit_price: e.target.value }))}
                        onBlur={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) setPendingLine(p => ({ ...p, unit_price: v.toFixed(2) })) }}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); savePendingLine() } }}
                        placeholder="enter to override"
                        style={{ ...inputStyle, padding: '14px 16px', textAlign: 'right', fontSize: '1.2rem', fontFamily: font, borderColor: wouldFlag ? flagColor : C.border }} />
                      {wouldFlag && (
                        <div style={{ fontSize: '0.74rem', color: flagColor, fontWeight: 700, textAlign: 'right', marginTop: 4 }}>
                          {perPcDelta > 0 ? '↑' : '↓'} {fmt(Math.abs(perPcDelta))}/pc {perPcDelta > 0 ? 'above' : 'below'} POS — will be flagged on post
                        </div>
                      )}
                      {!wouldFlag && hasUnitDelta && (
                        <div style={{ fontSize: '0.72rem', color: C.textMuted, textAlign: 'right', marginTop: 4 }}>
                          {unitDelta > 0 ? '+' : ''}{fmt(unitDelta)} vs POS per {pendingLine.unit} · matches POS per-pc (no flag)
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>

            <div style={{ background: C.surfaceAlt, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: 8, border: `2px solid ${C.green}`, marginBottom: 12 }}>
              <span style={{ fontSize: '0.8rem', color: C.green, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Subtotal — match this with receipt</span>
              <span style={{ fontSize: '1.5rem', fontWeight: 900, fontFamily: font, color: C.green }}>₱{fmt((parseFloat(pendingLine.qty) || 0) * (parseFloat(pendingLine.unit_price) || 0))}</span>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={cancelPendingLine} style={{ flex: 1, padding: '12px', fontSize: '0.95rem', fontWeight: 700, fontFamily: fontUI, background: C.surface, color: C.textDim, border: `1.5px solid ${C.border}`, borderRadius: 8, cursor: 'pointer' }}>Cancel</button>
              <button onClick={savePendingLine} style={{ flex: 2, padding: '12px', fontSize: '1rem', fontWeight: 800, fontFamily: fontUI, background: C.green, color: '#000', border: 'none', borderRadius: 8, cursor: 'pointer', letterSpacing: '0.03em' }}>Add to Receipt</button>
            </div>

            <div style={{ marginTop: 10, fontSize: '0.74rem', color: C.textMuted, textAlign: 'center' }}>
              Type qty → <span style={{ background: C.surfaceAlt, padding: '2px 6px', borderRadius: 4, color: C.text }}>Enter</span> to confirm price → <span style={{ background: C.surfaceAlt, padding: '2px 6px', borderRadius: 4, color: C.text }}>Enter</span> to add. Adjust price if subtotal doesn't match receipt. <span style={{ background: C.surfaceAlt, padding: '2px 6px', borderRadius: 4, color: C.text }}>Esc</span> to cancel.
            </div>
          </div>
        </div>
      )}

      {/* ── LINK-CODE MODAL (centered overlay) ─────────────────────── */}
      {unknownCode && (
        <div onClick={() => { setUnknownCode(null); setLinkMatches([]); setLinkSearchInput('') }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') { setUnknownCode(null); setLinkMatches([]); setLinkSearchInput('') } }}
            style={{ background: C.surface, borderRadius: 14, padding: 24, width: 600, maxWidth: '92vw', maxHeight: '85vh', border: `2px solid ${C.amber}`, boxShadow: `0 20px 60px rgba(0,0,0,0.6), 0 0 60px ${C.amber}25`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: C.amber, letterSpacing: '0.12em', marginBottom: 6 }}>NOT FOUND</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: C.text }}>
                  "<span style={{ fontFamily: font, color: C.amber }}>{unknownCode.code}</span>" — link to a product?
                </div>
                <div style={{ fontSize: '0.78rem', color: C.textMuted, marginTop: 4 }}>From <span style={{ color: C.text, fontWeight: 700 }}>{receiptSupplier?.sup_desc}</span></div>
              </div>
              <button onClick={() => { setUnknownCode(null); setLinkMatches([]); setLinkSearchInput('') }}
                style={{ background: 'none', border: 'none', color: C.textMuted, fontSize: '1.6rem', cursor: 'pointer', padding: '0 6px', lineHeight: 1 }}>×</button>
            </div>

            <input ref={linkSearchRef} value={linkSearchInput} autoFocus
              onChange={e => { const v = e.target.value; setLinkSearchInput(v); searchProductsForLink(v) }}
              onKeyDown={e => { if (e.key === 'Enter' && linkMatches.length > 0) { e.preventDefault(); linkCodeToProduct(linkMatches[0]) } }}
              placeholder="Search by product name or barcode..."
              style={{ ...inputStyle, padding: '12px 16px', fontSize: '1.02rem', marginBottom: 12 }} />

            <div style={{ flex: 1, overflowY: 'auto', minHeight: 120, maxHeight: 360, background: C.surfaceAlt, borderRadius: 8, border: `1px solid ${C.border}` }}>
              {linkMatches.length === 0 && (
                <div style={{ padding: 30, textAlign: 'center', color: C.textMuted, fontSize: '0.9rem' }}>
                  Type a product name or scan a barcode to search
                </div>
              )}
              {linkMatches.map(p => (
                <div key={p.prod_code} onClick={() => linkCodeToProduct(p)}
                  style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  onMouseEnter={e => e.currentTarget.style.background = C.surfaceHover}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <span style={{ color: C.text, fontSize: '0.92rem', fontWeight: 600 }}>{p.prod_desc}</span>
                  <span style={{ color: C.textMuted, fontSize: '0.78rem', fontFamily: font }}>{p.prod_code}</span>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 12, fontSize: '0.78rem', color: C.textMuted, textAlign: 'center' }}>
              Click a product → saves "<span style={{ color: C.amber, fontWeight: 700, fontFamily: font }}>{unknownCode.code}</span>" mapping for next time. Press <span style={{ background: C.surfaceAlt, padding: '2px 6px', borderRadius: 4, color: C.text }}>Esc</span> or click outside to cancel.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
