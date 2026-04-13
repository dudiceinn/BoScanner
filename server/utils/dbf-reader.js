const fs = require('fs')

/**
 * Read a FoxPro/dBase III+ DBF file and return records as array of objects.
 * Read-only — never modifies the file.
 * @param {string} filePath - Path to the .dbf file
 * @returns {{ fields: Array, records: Array<Object> }}
 */
function readDbf(filePath) {
  const buf = fs.readFileSync(filePath)

  const numRecords = buf.readUInt32LE(4)
  const headerSize = buf.readUInt16LE(8)
  const recordSize = buf.readUInt16LE(10)

  // Parse field descriptors (32 bytes each, starting at offset 32)
  const fields = []
  let offset = 32
  while (offset < headerSize - 1 && buf[offset] !== 0x0D) {
    const name = buf.slice(offset, offset + 11).toString('ascii').replace(/\0/g, '').trim()
    const type = String.fromCharCode(buf[offset + 11])
    const len = buf[offset + 16]
    const dec = buf[offset + 17]
    fields.push({ name, type, len, dec })
    offset += 32
  }

  // Parse records
  const records = []
  for (let i = 0; i < numRecords; i++) {
    const start = headerSize + i * recordSize
    const deleteFlag = buf[start]
    if (deleteFlag === 0x2A) continue // skip deleted records

    const rec = {}
    let pos = 1 // skip delete flag byte
    for (const f of fields) {
      const raw = buf.slice(start + pos, start + pos + f.len).toString('ascii').trim()
      pos += f.len

      switch (f.type) {
        case 'N': // Numeric
          rec[f.name] = raw === '' ? null : parseFloat(raw)
          break
        case 'D': // Date YYYYMMDD
          if (raw && raw.length === 8) {
            rec[f.name] = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
          } else {
            rec[f.name] = null
          }
          break
        case 'L': // Logical
          rec[f.name] = raw === 'T' || raw === 't' || raw === 'Y' || raw === 'y'
          break
        default: // C (Character) and others
          rec[f.name] = raw
          break
      }
    }
    records.push(rec)
  }

  return { fields, records }
}

module.exports = { readDbf }
