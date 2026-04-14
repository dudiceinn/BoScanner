// Auto-map DBF suppliers to ChequeMate companies via API
// Run: node map-suppliers.js

const http = require('http');

const mappings = [
  { dbf_sup_code: '00001', dbf_sup_desc: 'AJINOMOTO PHILIPPINES CORPORAT', company_id: 63 },
  { dbf_sup_code: '00002', dbf_sup_desc: 'PADSA ENTERPRISES', company_id: 44 },
  { dbf_sup_code: '00003', dbf_sup_desc: 'ADLI', company_id: 46 },
  { dbf_sup_code: '00004', dbf_sup_desc: 'DOXO INGREDIENTS', company_id: 68 },
  { dbf_sup_code: '00005', dbf_sup_desc: 'GOODLUCK SALES', company_id: 35 },
  { dbf_sup_code: '00007', dbf_sup_desc: 'SFP KARLAS MARKETING', company_id: 9 },
  { dbf_sup_code: '00008', dbf_sup_desc: 'RICH AXXESS (COLGATE)', company_id: 17 },
  { dbf_sup_code: '00009', dbf_sup_desc: 'M.K.C. MARKETING', company_id: 6 },
  { dbf_sup_code: '00013', dbf_sup_desc: 'REBISCO', company_id: 1 },
  { dbf_sup_code: '00014', dbf_sup_desc: 'TPCI', company_id: 38 },
  { dbf_sup_code: '00015', dbf_sup_desc: 'J.A.S. PHILTRADE', company_id: 27 },
  { dbf_sup_code: '00016', dbf_sup_desc: 'WING-AN MRKT', company_id: 137 },
  { dbf_sup_code: '00017', dbf_sup_desc: 'JKDC', company_id: 69 },
  { dbf_sup_code: '00018', dbf_sup_desc: 'EBG TIDE', company_id: 11 },
  { dbf_sup_code: '00019', dbf_sup_desc: 'AHNDZ MARKETING', company_id: 8 },
  { dbf_sup_code: '00021', dbf_sup_desc: 'G528 CORP.', company_id: 59 },
  { dbf_sup_code: '00022', dbf_sup_desc: 'MACNICSON DIST.', company_id: 26 },
  { dbf_sup_code: '00023', dbf_sup_desc: 'EBG LUCKY ME', company_id: 11 },
  { dbf_sup_code: '00024', dbf_sup_desc: 'EB2Y ENTERPRISES (SUGO)', company_id: 109 },
  { dbf_sup_code: '00025', dbf_sup_desc: 'LAINERIK FOOD DIST.', company_id: 74 },
  { dbf_sup_code: '00026', dbf_sup_desc: 'MAXIPLUS MARKETING CORPORATION', company_id: 56 },
  { dbf_sup_code: '00027', dbf_sup_desc: 'BATZAM GENERAL MERCHANDISE', company_id: 29 },
  { dbf_sup_code: '00028', dbf_sup_desc: 'CMDV TRADING', company_id: 32 },
  { dbf_sup_code: '00029', dbf_sup_desc: 'MEEE', company_id: 31 },
  { dbf_sup_code: '00031', dbf_sup_desc: 'CLASSICBRAND DISTRIBUTORSHIP I', company_id: 19 },
  { dbf_sup_code: '00032', dbf_sup_desc: 'OCAMPOS METROSALES INC.', company_id: 71 },
  { dbf_sup_code: '00033', dbf_sup_desc: 'MANABAT-SAMPANG MKTG', company_id: 82 },
  { dbf_sup_code: '00034', dbf_sup_desc: 'E.E.A. MARKETING', company_id: 23 },
  { dbf_sup_code: '00035', dbf_sup_desc: 'CONSUMER REACH INC.', company_id: 73 },
  { dbf_sup_code: '00037', dbf_sup_desc: 'EMPERADOR DISTILLERS', company_id: 57 },
  { dbf_sup_code: '00132', dbf_sup_desc: 'OCAMPOS MARKETING', company_id: 138 },
  { dbf_sup_code: '00039', dbf_sup_desc: 'OTO MARKETING INC.', company_id: 45 },
  { dbf_sup_code: '00040', dbf_sup_desc: 'CRYSTAL CITY (ZESTO)', company_id: 28 },
  { dbf_sup_code: '00041', dbf_sup_desc: 'SF JUNFEL MARKETING', company_id: 47 },
  { dbf_sup_code: '00042', dbf_sup_desc: 'GARDENIA BAKERIES', company_id: 228 },
  { dbf_sup_code: '00043', dbf_sup_desc: 'RIGHT PRICE CORPORATION', company_id: 24 },
  { dbf_sup_code: '00044', dbf_sup_desc: 'EBG PUREFOOD', company_id: 11 },
  { dbf_sup_code: '00045', dbf_sup_desc: 'PRIME GLOBAL FLD CORP.', company_id: 89 },
  { dbf_sup_code: '00046', dbf_sup_desc: 'BGI SALES AND DISTRIBUTION', company_id: 155 },
  { dbf_sup_code: '00047', dbf_sup_desc: 'VRMC MARKETING', company_id: 36 },
  { dbf_sup_code: '00049', dbf_sup_desc: 'CONVOY MARKETING', company_id: 193 },
  { dbf_sup_code: '00050', dbf_sup_desc: 'PRFT SALES MARKETING', company_id: 10 },
  { dbf_sup_code: '00051', dbf_sup_desc: 'PMFTC INC.', company_id: 42 },
  { dbf_sup_code: '00052', dbf_sup_desc: 'RODZON MARKETING', company_id: 79 },
  { dbf_sup_code: '00053', dbf_sup_desc: 'ATLAS SALES AND DISTRIBUTION I', company_id: 117 },
  { dbf_sup_code: '00054', dbf_sup_desc: 'EBG COLUMBIA', company_id: 11 },
  { dbf_sup_code: '00055', dbf_sup_desc: 'MIX MARKET', company_id: 64 },
  { dbf_sup_code: '00057', dbf_sup_desc: 'JOSEF DANIEL SF MARKETING', company_id: 72 },
  { dbf_sup_code: '00058', dbf_sup_desc: 'LAND TRADE MARKETING', company_id: 34 },
  { dbf_sup_code: '00059', dbf_sup_desc: 'EBG GROCERY', company_id: 11 },
  { dbf_sup_code: '00060', dbf_sup_desc: 'ULTRA MEGA', company_id: 58 },
  { dbf_sup_code: '00061', dbf_sup_desc: 'EMPERADOR DISTILLERS,INC.', company_id: 57 },
  { dbf_sup_code: '00062', dbf_sup_desc: 'PROS MARKETING', company_id: 60 },
  { dbf_sup_code: '00063', dbf_sup_desc: 'EBG BATTERY', company_id: 11 },
  { dbf_sup_code: '00066', dbf_sup_desc: 'SUNFA FOOD MANUFACTURING', company_id: 14 },
  { dbf_sup_code: '00067', dbf_sup_desc: 'COMFOODS', company_id: 90 },
  { dbf_sup_code: '00068', dbf_sup_desc: 'FDSF', company_id: 39 },
  { dbf_sup_code: '00069', dbf_sup_desc: 'EMILTESS ENTERPRISES', company_id: 98 },
  { dbf_sup_code: '00070', dbf_sup_desc: 'JTEC', company_id: 22 },
  { dbf_sup_code: '00071', dbf_sup_desc: 'ENERLIFE PHIL.INC.', company_id: 54 },
  { dbf_sup_code: '00073', dbf_sup_desc: 'FULL LINE', company_id: 91 },
  { dbf_sup_code: '00074', dbf_sup_desc: 'VALUE CHAIN SOLUTION', company_id: 135 },
  { dbf_sup_code: '00075', dbf_sup_desc: 'LILIY PRODUCT', company_id: 87 },
  { dbf_sup_code: '00078', dbf_sup_desc: 'IPI', company_id: 75 },
  { dbf_sup_code: '00080', dbf_sup_desc: 'INVICTUS FOOD PRODUCTS CORP.', company_id: 41 },
  { dbf_sup_code: '00082', dbf_sup_desc: 'SANITARY CARE PRODUCT ASIA,INC', company_id: 21 },
  { dbf_sup_code: '00083', dbf_sup_desc: 'CAYSING MARKETING', company_id: 49 },
  { dbf_sup_code: '00084', dbf_sup_desc: 'UNIVERSAL SIMBA DIST.CORP.', company_id: 52 },
  { dbf_sup_code: '00085', dbf_sup_desc: 'CENTERPOINT DISTRIBUTION,INC.', company_id: 80 },
  { dbf_sup_code: '00086', dbf_sup_desc: 'FIBERWORLD INC', company_id: 62 },
  { dbf_sup_code: '00087', dbf_sup_desc: 'GABBYS MARKETING INC.', company_id: 65 },
  { dbf_sup_code: '00088', dbf_sup_desc: 'ADVECT MARKETING (JOHNSONS)', company_id: 81 },
  { dbf_sup_code: '00089', dbf_sup_desc: 'GYMBOREE', company_id: 130 },
  { dbf_sup_code: '00090', dbf_sup_desc: 'ESS MARKETING', company_id: 84 },
  { dbf_sup_code: '00100', dbf_sup_desc: 'A AND B CANDLE', company_id: 15 },
  { dbf_sup_code: '00091', dbf_sup_desc: 'OPTIPRIME (EQ)', company_id: 25 },
  { dbf_sup_code: '00092', dbf_sup_desc: 'SUPREME WAX', company_id: 191 },
  { dbf_sup_code: '00093', dbf_sup_desc: 'GOLDENRISE FOOD CORP.', company_id: 94 },
  { dbf_sup_code: '00094', dbf_sup_desc: 'DOU-MAR GEN.MER.', company_id: 100 },
  { dbf_sup_code: '00095', dbf_sup_desc: 'SPI CORPORATION', company_id: 3 },
  { dbf_sup_code: '00096', dbf_sup_desc: 'SUNCREST FOODS INC.', company_id: 5 },
  { dbf_sup_code: '00097', dbf_sup_desc: 'JBC FOOD CORP.', company_id: 2 },
  { dbf_sup_code: '00098', dbf_sup_desc: 'MULTIRICH FOODS CORP.', company_id: 4 },
  { dbf_sup_code: '00101', dbf_sup_desc: 'AMBO MARKETING', company_id: 175 },
  { dbf_sup_code: '00102', dbf_sup_desc: 'ERIC COMMERCIAL INC', company_id: 13 },
  { dbf_sup_code: '00103', dbf_sup_desc: 'BERNES MARKETING', company_id: 20 },
  { dbf_sup_code: '00104', dbf_sup_desc: 'MEKONE', company_id: 176 },
  { dbf_sup_code: '00105', dbf_sup_desc: 'TRIUMP TECHNOLOGIES', company_id: 88 },
  { dbf_sup_code: '00107', dbf_sup_desc: 'FGL', company_id: 61 },
  { dbf_sup_code: '00108', dbf_sup_desc: 'RIANO BLAST', company_id: 181 },
  { dbf_sup_code: '00109', dbf_sup_desc: 'AJQ MARKETING', company_id: 70 },
  { dbf_sup_code: '00111', dbf_sup_desc: 'CARINGAL', company_id: 219 },
  { dbf_sup_code: '00112', dbf_sup_desc: 'L.A.V. TRADING', company_id: 92 },
  { dbf_sup_code: '00113', dbf_sup_desc: 'ELIXIUM INC.', company_id: 18 },
  { dbf_sup_code: '00114', dbf_sup_desc: 'ALLYSSA', company_id: 188 },
  { dbf_sup_code: '00115', dbf_sup_desc: 'JMO (SPEED)', company_id: 77 },
  { dbf_sup_code: '00116', dbf_sup_desc: 'FILGEN BUSINESS SOLUTION', company_id: 96 },
  { dbf_sup_code: '00117', dbf_sup_desc: 'FORTUNE GROUP CORP', company_id: 76 },
  { dbf_sup_code: '00118', dbf_sup_desc: 'CLK MARKETING', company_id: 157 },
  { dbf_sup_code: '00119', dbf_sup_desc: 'BOX & BASICS DISTRIBUTION,INC.', company_id: 134 },
  { dbf_sup_code: '00120', dbf_sup_desc: 'JC SICAT MARKETING', company_id: 132 },
  { dbf_sup_code: '00121', dbf_sup_desc: 'PEPSI-COLA PRODUCTS PHILLIPINE', company_id: 140 },
  { dbf_sup_code: '00123', dbf_sup_desc: '4RM DISTRIBUTION', company_id: 86 },
  { dbf_sup_code: '00124', dbf_sup_desc: 'BRANDLINES ENTERPRISES, INC.', company_id: 150 },
  { dbf_sup_code: '00130', dbf_sup_desc: 'BGI SALES AND DISTRIBUTION', company_id: 155 },
  { dbf_sup_code: '00131', dbf_sup_desc: 'WL', company_id: 179 },
  { dbf_sup_code: '00133', dbf_sup_desc: 'COCA-COLA', company_id: 147 },
  { dbf_sup_code: '00134', dbf_sup_desc: 'MACNICSON POWDER', company_id: 26 },
  { dbf_sup_code: '00135', dbf_sup_desc: 'CONSUMER TUNA', company_id: 73 },
  { dbf_sup_code: '00137', dbf_sup_desc: 'ROMEN FOOD PRODUCTS', company_id: 218 },
  { dbf_sup_code: '00138', dbf_sup_desc: 'CONSUMER REACH INC. (CENTURY)', company_id: 73 },
  { dbf_sup_code: '00139', dbf_sup_desc: 'ONEFASTTRADE', company_id: 192 },
  { dbf_sup_code: '00140', dbf_sup_desc: 'EB2Y ENTERPRISES (SILKA)', company_id: 109 },
  { dbf_sup_code: '00141', dbf_sup_desc: 'ADVECT MARKETING (BATTERY)', company_id: 81 },
  { dbf_sup_code: '00142', dbf_sup_desc: 'RICH AXXESS (AJI NO MOTO)', company_id: 17 },
  { dbf_sup_code: '00143', dbf_sup_desc: 'OPTIPRIME (COLOMBIAS)', company_id: 25 },
  { dbf_sup_code: '00144', dbf_sup_desc: 'BIG E FOOD CORP.', company_id: 231 },
  { dbf_sup_code: '00145', dbf_sup_desc: 'MEGA SOFT HYGEINIC PRODUCTS', company_id: 180 },
  { dbf_sup_code: '000146', dbf_sup_desc: 'KIMBERLIN ENT.', company_id: 213 },
  { dbf_sup_code: '00146', dbf_sup_desc: 'JMO (IDEAL)', company_id: 77 },
  { dbf_sup_code: '148', dbf_sup_desc: 'NUEVA ECIJA RICE', company_id: 234 },
];

const body = JSON.stringify({ mappings });

const req = http.request({
  hostname: 'posmaster',
  port: 3002,
  path: '/api/company-map',
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
}, res => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    const result = JSON.parse(data);
    if (!Array.isArray(result)) { console.log('Response:', data); return; }
    const mapped = result.filter(r => r.company_id);
    const unmapped = result.filter(r => !r.company_id);
    console.log(`Mapped: ${mapped.length} suppliers`);
    console.log(`Unmapped: ${unmapped.length} suppliers`);
    if (unmapped.length) {
      console.log('\n--- UNMAPPED (need manual mapping) ---');
      unmapped.forEach(u => console.log(`  ${u.dbf_sup_code} - ${u.dbf_sup_desc}`));
    }
  });
});

req.write(body);
req.end();
