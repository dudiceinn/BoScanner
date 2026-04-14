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
  const [view, setView] = useState('main') // main, history, setup, wrongPrice, priceHistory
  const [mode, setMode] = useState('bo') // bo, pullout, order_slip
  const [historyFilter, setHistoryFilter] = useState('all') // all, bo, pullout, order_slip
  const [wrongPriceItems, setWrongPriceItems] = useState([])
  const [priceHistory, setPriceHistory] = useState([])
  const [companyMap, setCompanyMap] = useState([])
  const [dbfSuppliers, setDbfSuppliers] = useState([])
  const [customSuppliers, setCustomSuppliers] = useState([])
  const [mapFilter, setMapFilter] = useState('unmapped') // all, mapped, unmapped, deactivated
  const inputRef = useRef(null)
  const supplierRef = useRef(null)

  const modeConfig = {
    bo:         { label: 'Bad Order',   short: 'BO',  prefix: 'BO#',  color: C.red,    gradient: `linear-gradient(135deg, ${C.red}, ${C.amber})` },
    pullout:    { label: 'Pullout',     short: 'PLO', prefix: 'PLO#', color: '#c084fc', gradient: `linear-gradient(135deg, #c084fc, #818cf8)` },
    order_slip: { label: 'Order Slip',  short: 'OS',  prefix: 'OS#',  color: '#38bdf8', gradient: `linear-gradient(135deg, #38bdf8, #34d399)` },
  }
  const mc = modeConfig[mode]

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
    if (v === 'wrongPrice') axios.get('/api/wrong-prices').then(r => setWrongPriceItems(r.data)).catch(() => setWrongPriceItems([]))
    if (v === 'priceHistory') axios.get('/api/price-history').then(r => setPriceHistory(r.data)).catch(() => setPriceHistory([]))
    if (v === 'setup') {
      Promise.all([axios.get('/api/company-map'), axios.get('/api/suppliers-dbf'), axios.get('/api/custom-suppliers')])
        .then(([m, s, cs]) => { setCompanyMap(m.data); setDbfSuppliers(s.data); setCustomSuppliers(cs.data) }).catch(() => {})
    }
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

  // Auto-focus scan input when barcode scanner fires while input not focused
  useEffect(() => {
    function handleKeyDown(e) {
      if (!isMain || !selectedSupplier) return
      const el = inputRef.current
      if (!el || document.activeElement === el) return
      // Ignore modifier keys, function keys, and non-printable keys (except Enter)
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key.length > 1 && e.key !== 'Enter') return
      el.focus()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isMain, selectedSupplier])

  // ── Shared styles ─────────────────────────────────────────────────────
  const btnStyle = (color, active) => ({
    padding: '10px 18px', border: `1.5px solid ${active ? color : C.border}`, borderRadius: 8,
    background: active ? (color + '18') : C.surface, color: active ? color : C.textDim,
    cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, fontFamily: fontUI,
    transition: 'all 0.15s', letterSpacing: '0.02em',
  })
  const cardStyle = (borderColor) => ({
    background: C.surface, border: `1px solid ${borderColor || C.border}`, borderRadius: 12,
    padding: 16, marginBottom: 12,
  })
  const labelStyle = { fontSize: '0.72rem', fontWeight: 700, color: C.textMuted, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, display: 'block', fontFamily: fontUI }
  const inputStyle = { width: '100%', padding: '12px 14px', fontSize: '1rem', fontWeight: 600, background: C.surfaceAlt, border: `1.5px solid ${C.border}`, borderRadius: 8, color: C.text, outline: 'none', fontFamily: font }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '12px 14px', fontFamily: fontUI, background: C.bg, minHeight: '100vh', color: C.text }}>

      {/* ── Header ──────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, padding: '8px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => nav('main')}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: mc.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: mc.short.length > 2 ? '0.7rem' : '1.1rem', fontWeight: 900, color: '#000' }}>{mc.short}</div>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, letterSpacing: '0.03em', lineHeight: 1.1 }}>{mc.label} Scanner</div>
            <div style={{ fontSize: '0.68rem', color: C.textMuted, letterSpacing: '0.08em' }}>{mc.label.toUpperCase()} MANAGEMENT</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => nav('wrongPrice')} style={btnStyle(C.red, view === 'wrongPrice')}>Wrong Price</button>
          <button onClick={() => nav('history')} style={btnStyle(C.accent, view === 'history')}>History</button>
          <button onClick={() => nav('setup')} style={btnStyle(C.textDim, view === 'setup')}>Setup</button>
        </div>
      </div>

      {/* ── Mode selector ──────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: C.surfaceAlt, borderRadius: 10, padding: 4, border: `1px solid ${C.border}` }}>
        {Object.entries(modeConfig).filter(([key]) => key !== 'order_slip').map(([key, cfg]) => (
          <button key={key} onClick={() => switchMode(key)}
            style={{ flex: 1, padding: '9px 8px', border: mode === key ? `1.5px solid ${cfg.color}` : '1.5px solid transparent', borderRadius: 8,
              background: mode === key ? (cfg.color + '18') : 'transparent', color: mode === key ? cfg.color : C.textMuted,
              cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, fontFamily: fontUI, transition: 'all 0.15s', letterSpacing: '0.02em' }}>
            {cfg.label}
          </button>
        ))}
      </div>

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: C.red, margin: 0 }}>Wrong Price Report</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => nav('priceHistory')} style={btnStyle(C.textDim, false)}>History</button>
              {wrongPriceItems.length > 0 && <button onClick={printWrongPrices} style={btnStyle(C.red, false)}>Print</button>}
              <button onClick={() => nav('main')} style={btnStyle(C.textDim, false)}>Back</button>
            </div>
          </div>

          {wrongPriceItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>
              <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.4 }}>&#10003;</div>
              <p>No price corrections pending</p>
            </div>
          ) : (
            <>
              <div style={{ ...cardStyle(C.red), background: C.redBg, padding: '10px 16px', color: C.red, fontWeight: 700, fontSize: '0.88rem' }}>
                {wrongPriceItems.length} item{wrongPriceItems.length !== 1 ? 's' : ''} with wrong pricing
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
          )}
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

      {/* ── Version ────────────────────────────────────────────────── */}
      <div style={{ textAlign: 'center', padding: '20px 0 8px', fontSize: '0.7rem', color: C.textMuted, letterSpacing: '0.08em', fontFamily: fontUI }}>v2.4.0</div>
    </div>
  )
}
