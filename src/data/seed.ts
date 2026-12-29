/** Demo data. Transactions are produced by running the real workflow actions, so every record is linked by ID. */
import { stateOfCity } from './places.ts'
import type { DB, Inquiry, Quotation, Role, SupplierQuote } from './types.ts'
import { DB_VERSION } from './storage.ts'
import * as A from '../domain/actions.ts'
import { addDays, billInfo, invoiceInfo, round, today, TERM_DAYS } from '../domain/calc.ts'

const slug = (s: string) => s.toLowerCase().split(/[^a-z]+/)[0]
const mob = (n: number) => `98${String(25000000 + n * 7919).padStart(8, '0')}`
const gstin = (state: string, n: number) => `${state}AABCD${String(1000 + n)}E1Z${n % 9}`

function empty(): DB {
  return {
    version: DB_VERSION,
    settings: {
      companyName: 'Vardhman Enterprise', tagline: 'Industrial Trading & Procurement',
      address: 'Unit 14, Shree Industrial Estate, MIDC Road, Andheri East, Mumbai, Maharashtra 400093',
      gstin: '27AABCV0000D1Z5', phone: '022 4000 0000', email: 'sales@vardhman.example.com',
      bankName: 'Demo Bank, Andheri East', accountNo: '000000000000', ifsc: 'DEMO0000000',
      quoteTerms: '1. Prices are valid till the date mentioned above.\n2. GST as applicable at the time of supply.\n3. Warranty as per manufacturer terms.\n4. Goods once sold will not be taken back.',
      poTerms: '1. Material must match the specification and grade mentioned.\n2. Send test certificates with the material.\n3. Rejected material will be returned at supplier cost.\n4. Mention our PO number on the invoice.',
      invoiceTerms: '1. Payment is due on or before the due date.\n2. Interest at 18% p.a. may apply on delayed payments.\n3. Subject to Mumbai jurisdiction.',
      deliveryTerms: 'Ex-Mumbai, freight extra as applicable', quoteValidDays: 15, defaultMarginPct: 15,
    },
    counters: {},
    employees: [], leads: [], customers: [], suppliers: [], categories: [], products: [], inquiries: [], enquiries: [], supplierQuotes: [],
    costings: [], quotations: [], orders: [], requisitions: [], purchaseOrders: [], grns: [], bills: [], supplierPayments: [],
    jobWorks: [], dispatches: [], invoices: [], receipts: [], followUps: [], expenses: [], stockEntries: [], activities: [],
  }
}

const CATEGORIES: [string, string][] = [
  ['Mechanical', 'Pumps, Valves, Bearings, Pipes & Fittings, Transmission'], ['Electrical', 'Motors, Cables, Switchgear, Lighting'],
  ['Electronics', 'Power Supplies, Components, Meters'], ['Automation', 'PLC, Drives, Sensors, HMI, Pneumatics'],
  ['Civil', 'Steel, Cement, Waterproofing'], ['Industrial Consumables', 'Welding, Abrasives, Lubricants, Sealing'],
  ['Machinery', 'Compressors, Material Handling'], ['Safety Equipment', 'Head Protection, Footwear, Fall Protection, Fire'],
  ['Tools & Accessories', 'Power Tools, Hand Tools, Measuring'], ['Project Materials', 'Structural, Insulation'], ['Other', 'General'],
]

// name | category | subcategory | brand | model | specification | grade | size | unit | hsn | gst | base cost | reorder
const PRODUCTS = `Centrifugal Water Pump 5 HP|0|Pumps|Kirloskar|KDS-538|Flow 30 m3/hr, head 32 m, 3 phase, 2900 RPM|CI body, SS shaft|65x50 mm|Nos|8413|18|28500|2
Gate Valve 4 inch PN16|0|Valves|Audco|GV-PN16-100|Rising stem, flanged ends, IS 14846|Cast Iron|DN100|Nos|8481|18|6200|4
SS Ball Valve 2 inch|0|Valves|L&T|BV-SS-50|Three piece, full bore, screwed, 1000 WOG|SS 316|DN50|Nos|8481|18|2350|10
Deep Groove Ball Bearing 6310|0|Bearings|SKF|6310-2RS1|50x110x27 mm, sealed both sides|Chrome steel|50 mm bore|Nos|8482|18|1850|20
MS Seamless Pipe 4 inch Sch40|0|Pipes & Fittings|Jindal|ASTM-A106|Seamless, plain end, 6 m length|A106 Gr B|114.3 x 6.02 mm|Mtr|7304|18|1180|0
SS Flange 3 inch Class 150|0|Pipes & Fittings|Metalfort|SORF-150|Slip-on raised face, ASME B16.5|SS 304|DN80|Nos|7307|18|1420|0
V-Belt C Section C-120|0|Transmission|Fenner|C-120|Classical wrapped V-belt|Rubber|C120|Nos|4010|18|640|10
Induction Motor 10 HP IE3|1|Motors|Siemens|1LE7501-132|7.5 kW, 1440 RPM, 415 V, foot mounted, IP55|IE3|132M frame|Nos|8501|18|36500|1
Copper Armoured Cable 4C x 16 sqmm|1|Cables|Polycab|2XFY-4C16|XLPE insulated, 1.1 kV, IS 7098|EC grade copper|4C x 16 sqmm|Mtr|8544|18|610|0
MCCB 250A 3 Pole|1|Switchgear|Schneider|LV525303|36 kA, thermal magnetic release|Type N|250 A|Nos|8536|18|11800|2
LED Flood Light 200W|1|Lighting|Havells|FL-200-CW|IP66, 6500K, 24000 lm, surge protection|Die-cast aluminium|200 W|Nos|9405|18|4300|6
SMPS Power Supply 24V 10A|2|Power Supplies|Mean Well|NDR-240-24|DIN rail, input 90-264 VAC|Industrial|240 W|Nos|8504|18|3150|5
Multifunction Energy Meter|2|Meters|Selec|MFM384|3 phase, RS485 Modbus, LCD|Class 1|96x96 mm|Nos|9028|18|2650|0
PLC Compact CPU 14 DI/10 DO|3|PLC|Siemens|6ES7214-1AG40|S7-1200 CPU 1214C, 24 VDC, PROFINET|Industrial|S7-1200|Nos|8537|18|24800|1
Variable Frequency Drive 7.5 kW|3|Drives|Danfoss|FC-051-7K5|3 phase 415 V, built-in RFI filter, Modbus|IP20|7.5 kW|Nos|8504|18|27900|1
Inductive Proximity Sensor M18|3|Sensors|Omron|E2E-X8MD1|Sn 8 mm, PNP NO, 10-30 VDC|IP67|M18|Nos|8536|18|1450|15
Pneumatic Cylinder 63x200|3|Pneumatics|Festo|DSBC-63-200|Double acting, ISO 15552, adjustable cushioning|Aluminium|63 bore, 200 stroke|Nos|8412|18|8600|0
TMT Reinforcement Bar 12mm|4|Steel|Tata Tiscon|Fe550D-12|IS 1786, high ductility|Fe 550D|12 mm|Kg|7214|18|62|0
OPC Cement 53 Grade|4|Cement|UltraTech|OPC-53|IS 12269|53 Grade|50 kg bag|Bag|2523|28|385|0
Polymer Waterproofing Compound|4|Waterproofing|Dr. Fixit|URP-101|Acrylic polymer modified, two component|Polymer|20 kg|Set|3824|18|3450|0
Welding Electrode E6013 3.15mm|5|Welding|Ador|Supabond|AWS A5.1, general purpose mild steel|E6013|3.15 x 450 mm|Box|8311|18|520|20
Cutting Wheel 4 inch|5|Abrasives|Bosch|2608600005|105 x 1.0 x 16 mm, for metal and SS|A60|105 mm|Nos|6804|18|24|200
Hydraulic Oil ISO VG 68|5|Lubricants|Castrol|AWS-68|Anti-wear hydraulic oil, 210 L barrel|ISO VG 68|210 L|Drum|2710|18|27500|1
PTFE Gland Packing 12mm|5|Sealing|Champion|CH-500|Pure PTFE braided, lubricated|PTFE|12 mm square|Kg|6815|18|1650|5
Screw Air Compressor 20 HP|6|Compressors|Elgi|EG-15|15 kW, 8.5 bar, 80 cfm, air cooled|Oil flooded|20 HP|Set|8414|18|315000|0
Electric Chain Hoist 2 Ton|6|Material Handling|Indef|CH-2T|Lift 6 m, single speed, pendant control|M4 duty|2 T|Set|8425|18|78000|0
Safety Helmet with Ratchet|7|Head Protection|Karam|PN-521|IS 2925, ratchet type, chin strap|HDPE|Free size|Nos|6506|18|185|100
Safety Shoes Steel Toe|7|Footwear|Bata Industrials|Endura-LC|IS 15298, double density PU sole|S1P|Size 6-11|Pair|6403|18|1250|40
Full Body Safety Harness|7|Fall Protection|3M|1390234|Double lanyard with shock absorber|EN 361|Universal|Set|6307|18|2900|10
Angle Grinder 4 inch 850W|8|Power Tools|Bosch|GWS-800|850 W, 11000 RPM, side handle|Professional|100 mm|Nos|8467|18|2750|5
Digital Vernier Caliper 150mm|8|Measuring|Mitutoyo|500-196-30|Resolution 0.01 mm, stainless steel|IP54|0-150 mm|Nos|9017|18|7400|2
MS Structural Channel ISMC 100|9|Structural|SAIL|ISMC-100|IS 2062, hot rolled, 6 m length|E250 Gr A|100 x 50 mm|Kg|7216|18|64|0
Rockwool Insulation Mattress 50mm|9|Insulation|Rockwool|LRB-100|Lightly resin bonded, wire netted one side|100 kg/m3|50 mm thick|Sqm|6806|18|310|0`

// company | city | state | gst state | category | categories served | terms | rating
const SUPPLIERS = `Shakti Pumps & Valves Stockists|Pune|Maharashtra|27|Mechanical|0|30 Days|4.5
Bharat Bearing Corporation|Mumbai|Maharashtra|27|Mechanical|0,5|15 Days|4.2
Gujarat Pipe & Fitting Mart|Ahmedabad|Gujarat|24|Mechanical|0,4,9|30 Days|4.0
Deccan Electricals|Hyderabad|Telangana|36|Electrical|1,2|30 Days|4.3
Prime Switchgear Distributors|Mumbai|Maharashtra|27|Electrical|1,2,3|45 Days|4.6
Nova Automation Systems|Pune|Maharashtra|27|Automation|3,2,1|15 Days|4.7
Techline Controls|Bengaluru|Karnataka|29|Automation|3,2|Advance|3.9
Konkan Build Supplies|Thane|Maharashtra|27|Civil|4,9|7 Days|4.1
Sunrise Steel Traders|Raipur|Chhattisgarh|22|Civil|4,9,0|Advance|3.8
Universal Industrial Consumables|Vadodara|Gujarat|24|Consumables|5,8,7|30 Days|4.4
SafeGuard PPE Solutions|Chennai|Tamil Nadu|33|Safety|7,5|15 Days|4.3
Precision Tools House|Mumbai|Maharashtra|27|Tools|8,5,0|30 Days|4.0
Western Machinery Agency|Surat|Gujarat|24|Machinery|6,1,0|50% Advance, 50% on Delivery|4.2
Metro Hardware & Mill Stores|Mumbai|Maharashtra|27|General|0,1,5,7,8,9|30 Days|3.7
Orient Multi-Supply Co|Delhi|Delhi|07|General|0,1,2,3,6,7,8|45 Days|3.9
Sahyadri Engineering Works|Bhosari|Maharashtra|27|Job Work|0,9|15 Days|4.4
Om Surface Coaters|Taloja|Maharashtra|27|Job Work|9,6,4|15 Days|4.1`

// company | contact | city | state | gst state | industry | terms | credit limit
const CUSTOMERS = `Aarav Chemicals Pvt Ltd|Nitin Desai|Ankleshwar|Gujarat|24|Chemicals|30 Days|1500000
Sigma Pharma Labs Ltd|Kavita Rao|Hyderabad|Telangana|36|Pharmaceuticals|45 Days|2000000
Trident Auto Components|Sameer Joshi|Pune|Maharashtra|27|Automotive|30 Days|1200000
Narmada Sugar Mills|Harish Patel|Bharuch|Gujarat|24|Sugar|30 Days|800000
BlueRock Infra Projects|Farhan Qureshi|Navi Mumbai|Maharashtra|27|Construction|45 Days|2500000
Vindhya Cement Works|Anil Tiwari|Satna|Madhya Pradesh|23|Cement|60 Days|3000000
Kaveri Food Processors|Lakshmi Iyer|Coimbatore|Tamil Nadu|33|Food Processing|15 Days|600000
Orbit Textiles Ltd|Jignesh Shah|Surat|Gujarat|24|Textiles|30 Days|900000
Eastern Power Services|Debashish Sen|Durgapur|West Bengal|19|Power|45 Days|1800000
Meridian Packaging Industries|Ritu Agarwal|Vapi|Gujarat|24|Packaging|15 Days|700000`


const EMPLOYEES: [string, Role][] = [['Vardhman Shah', 'Owner'], ['Priya Mehta', 'Sales'], ['Amit Kulkarni', 'Sales'], ['Rahul Jain', 'Purchase'], ['Sneha Patil', 'Accounts'], ['Imran Shaikh', 'Operations']]

type Stage = 'paid' | 'partpaid' | 'overdue' | 'unpaid' | 'partdispatch' | 'processing' | 'partpurchase' | 'popending' | 'approval' | 'ready' | 'accepted' | 'quoted' | 'negotiation' | 'costed' | 'quoting' | 'review' | 'new' | 'rejected'
// customer, days ago, stage, [product index, quantity][], job work on first item?
const FLOWS: [number, number, Stage, [number, number][], boolean?][] = [
  [0, 168, 'paid', [[0, 4], [1, 12]]], [1, 138, 'paid', [[5, 60], [4, 180]], true], [2, 120, 'overdue', [[13, 3], [15, 40]]],
  [2, 104, 'partpaid', [[7, 4], [9, 6]]], [3, 88, 'overdue', [[3, 60], [6, 80], [23, 25]]], [1, 75, 'paid', [[26, 250], [27, 90]]],
  [7, 60, 'rejected', [[24, 1]]], [4, 50, 'partdispatch', [[17, 8000], [18, 600]]], [0, 45, 'unpaid', [[2, 45], [29, 14]]],
  [5, 32, 'processing', [[31, 4200], [32, 500]], true], [9, 30, 'ready', [[10, 30], [8, 400]]], [6, 26, 'partpurchase', [[14, 3], [11, 12]]],
  [7, 18, 'popending', [[20, 80], [21, 600]]], [8, 16, 'negotiation', [[25, 2]]], [8, 14, 'approval', [[28, 40], [26, 120]]],
  [0, 13, 'accepted', [[22, 6]]], [3, 12, 'quoted', [[0, 2], [1, 6], [3, 24], [23, 10]]], [4, 7, 'costed', [[19, 45], [4, 120]]],
  [5, 5, 'quoting', [[7, 3], [14, 3]]], [9, 2, 'review', [[16, 8], [15, 24]]], [6, 0, 'new', [[12, 10], [11, 8]]],
]

const VARIANCE = [1, 0.955, 1.035, 1.08, 0.975, 1.015, 0.94]
const DELIVERY = [7, 14, 5, 4, 10, 8, 21]
const VENDOR_TERMS = ['30 Days', '15 Days', '45 Days', 'Advance', '30 Days', '7 Days', 'Advance']

export function seed(): DB {
  const db = empty()
  const now = today()
  const ago = (n: number) => addDays(now, -n)
  const uid = A.uid

  EMPLOYEES.forEach(([name, role], i) => db.employees.push({ id: `emp-${role.toLowerCase()}${i === 2 ? '2' : ''}`, code: A.nextCode(db, 'EMP'), name, role, email: `${name.split(' ')[0].toLowerCase()}@vardhman.example.com`, mobile: mob(i + 200), active: true }))
  const sales = db.employees.filter((e) => e.role === 'Sales')
  CATEGORIES.forEach(([name, subcategories], i) => db.categories.push({ id: `cat-${i}`, name, subcategories }))

  const supRows = SUPPLIERS.split('\n').map((r) => r.split('|'))
  const serves = supRows.map((r) => r[5].split(',').map(Number))
  supRows.forEach(([company, city, state, gs, category, , terms, rating], i) => db.suppliers.push({
    id: `sup-${i}`, code: A.nextCode(db, 'SUP'), company, contact: ['Rakesh Gupta', 'Suresh Nair', 'Mehul Parekh', 'Venkat Reddy', 'Deepak Sharma'][i % 5],
    mobile: mob(i + 100), email: `orders@${slug(company)}.example.com`, address: `Plot ${12 + i}, Industrial Area`, city, state, country: 'India', gstin: gstin(gs, i + 50),
    category, productIds: [], paymentTerms: terms, bankName: 'Demo Bank', accountNo: `0000000${1000 + i}`, ifsc: 'DEMO0000000', rating: Number(rating), status: 'Active', notes: '',
  }))

  const rows = PRODUCTS.split('\n').map((r) => r.split('|'))
  const price = rows.map((r) => Number(r[11]))
  /** Suppliers able to quote a product (job-work vendors excluded), 4 to 7 of them. */
  const quoters = (p: number) => {
    const cat = Number(rows[p][1])
    const match = supRows.map((_, i) => i).filter((i) => i < 15 && serves[i].includes(cat))
    for (const extra of [13, 14, 2, 9]) if (match.length < 4 && !match.includes(extra)) match.push(extra)
    return match.slice(0, 7)
  }
  rows.forEach(([name, cat, sub, brand, model, specs, grade, dim, unit, hsn, gst, , reorder], i) => {
    const preferred = quoters(i).slice(0, 2)
    preferred.forEach((s) => db.suppliers[s].productIds.push(`prd-${i}`))
    db.products.push({
      id: `prd-${i}`, code: A.nextCode(db, 'PRD'), name, categoryId: `cat-${cat}`, subcategory: sub, brand, manufacturer: brand, model,
      partNo: `${brand.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()}-${1000 + i * 37}`, specs, grade, dimensions: dim, unit, hsn, gstRate: Number(gst),
      description: `${brand} ${name}`, preferredSupplierIds: preferred.map((s) => `sup-${s}`), status: 'Active', reorderLevel: Number(reorder),
    })
  })

  CUSTOMERS.split('\n').map((r) => r.split('|')).forEach(([company, contact, city, state, gs, industry, terms, limit], i) => db.customers.push({
    id: `cus-${i}`, code: A.nextCode(db, 'CUS'), company, contact, mobile: mob(i), email: `purchase@${slug(company)}.example.com`, gstin: gstin(gs, i),
    billingAddress: `Plot ${40 + i}, GIDC / MIDC Industrial Estate, ${city}, ${state}`, shippingAddress: `Works Gate 2, Plot ${40 + i}, ${city}, ${state}`,
    city, state, country: 'India', industry, paymentTerms: terms, creditLimit: Number(limit), salesId: sales[i % 2].id, status: 'Active', notes: '', documents: [],
  }))

  // Stamp the activity / history entries created by a step with that step's date.
  const at = <T,>(date: string, who: number, fn: () => T): T => {
    const d = date > now ? now : date
    A.setActor(db.employees[who].name)
    const before = db.activities.length
    const counts = new Map(db.inquiries.map((i) => [i.id, i.history.length]))
    const out = fn()
    const stamp = `${d}T${d === now ? '04:00' : '10:30'}:00.000Z`
    db.activities.slice(0, db.activities.length - before).forEach((a) => { a.at = stamp })
    db.inquiries.forEach((i) => i.history.slice(0, i.history.length - (counts.get(i.id) || 0)).forEach((h) => { h.at = stamp }))
    return out
  }
  const day = (start: number, offset: number) => ago(Math.max(0, start - offset))

  FLOWS.forEach(([c, t, stage, lines, hasJob], n) => {
    const customer = db.customers[c]
    const inq: Inquiry = {
      id: `inq-${n}`, code: '', date: ago(t), customerId: customer.id, contact: customer.contact, rfqRef: `RFQ/${slug(customer.company).toUpperCase()}/${410 + n}`,
      source: ['Email', 'Phone', 'WhatsApp', 'Website', 'Visit'][n % 5], salesId: customer.salesId, requiredDate: addDays(ago(t), 30), priority: ['High', 'Medium', 'Low'][n % 3],
      status: stage === 'review' ? 'Under Review' : 'New', remarks: '', attachments: [], history: [],
      items: lines.map(([p, qty], k) => {
        const x = db.products[p]
        return { id: `inq-${n}-i${k}`, productId: x.id, brand: x.brand, manufacturer: x.manufacturer, model: x.model, specs: x.specs, grade: x.grade, size: x.dimensions, unit: x.unit, qty, requiredDate: addDays(ago(t), 30), targetPrice: round(price[p] * 1.18), remarks: '' }
      }),
    }
    at(ago(t), c % 2 + 1, () => A.saveInquiry(db, inq))
    if (stage === 'new' || stage === 'review') return

    const inflation = 1 - t * 0.00025 // older quotations are slightly cheaper
    const panel = lines.map(([p]) => stage === 'quoting' ? [...new Set([...quoters(p), 3, 4, 5, 12, 13, 14, 6])].slice(0, 7) : quoters(p))
    at(day(t, 1), 3, () => A.sendSupplierEnquiries(db, inq.id, [...new Set(panel.flat())].map((s) => `sup-${s}`), day(t, 1)))
    const quoteIds = lines.map(([p, qty], k) => {
      if (stage === 'quoting' && k > 0) return []
      return panel[k].map((s, j) => {
        const v = (j + p) % 7
        const q: SupplierQuote = {
          id: uid(), code: '', supplierId: `sup-${s}`, inquiryId: inq.id, inquiryItemId: inq.items[k].id, productId: `prd-${p}`, ref: `${slug(supRows[s][0]).slice(0, 3).toUpperCase()}/Q/${200 + n * 7 + j}`,
          date: day(t, 2), qty, unitRate: round(price[p] * VARIANCE[v] * inflation), discountPct: [0, 2, 3, 5, 0, 1, 0][v], gstRate: db.products[p].gstRate,
          freight: round(price[p] * qty * [0.01, 0.022, 0, 0.005, 0.015, 0.008, 0.03][v]), packing: round(price[p] * qty * [0, 0.004, 0.006, 0, 0.003, 0, 0.005][v]), other: 0,
          deliveryDays: DELIVERY[v], paymentTerms: VENDOR_TERMS[v], validUntil: addDays(day(t, 2), 30), remarks: v === 6 ? 'Lowest basic rate, but long delivery and advance payment' : '', attachments: [],
        }
        at(q.date, 3, () => A.saveSupplierQuote(db, q))
        return q
      })
    })
    if (stage === 'quoting') return

    lines.forEach((_, k) => {
      // Purchase picks the best balance of landed cost and delivery time, not simply the cheapest.
      const score = (q: SupplierQuote) => (q.qty * q.unitRate * (1 - q.discountPct / 100) + q.freight + q.packing) * (1 + q.deliveryDays * 0.004)
      const best = [...quoteIds[k]].sort((a, b) => score(a) - score(b))[0]
      at(day(t, 3), 3, () => A.saveCosting(db, {
        inquiryId: inq.id, inquiryItemId: inq.items[k].id, quoteId: best.id, processingCost: hasJob && k === 0 ? round(best.qty * best.unitRate * 0.05) : 0,
        otherExpense: round(best.qty * best.unitRate * 0.004), marginPct: [18, 15, 20, 12, 16][(n + k) % 5], customerDiscountPct: 0, reason: 'Best balance of landed cost, delivery time and supplier rating',
      }, day(t, 3)))
    })

    const q: Quotation = {
      id: `qt-${n}`, code: '', baseCode: '', revision: 0, date: day(t, 4), customerId: customer.id, inquiryId: inq.id, validUntil: addDays(day(t, 4), 20), paymentTerms: customer.paymentTerms,
      deliveryTerms: db.settings.deliveryTerms, currency: 'INR', items: A.quotationLines(db, inq), overallDiscountPct: n % 4 === 1 ? 1 : 0, otherCharges: n % 3 === 0 ? 1500 : 0,
      notes: 'Thank you for your enquiry. We are pleased to quote as below.', terms: db.settings.quoteTerms, status: 'Draft',
    }
    at(q.date, c % 2 + 1, () => A.saveQuotation(db, q))
    if (stage === 'costed') return
    at(day(t, 4), c % 2 + 1, () => A.setQuotationStatus(db, q.id, 'Submitted'))
    if (stage === 'quoted') return
    if (stage === 'negotiation') { at(day(t, 7), 1, () => A.reviseQuotation(db, q.id)); return }
    if (stage === 'rejected') { at(day(t, 9), 1, () => A.setQuotationStatus(db, q.id, 'Rejected')); return }
    at(day(t, 7), c % 2 + 1, () => A.setQuotationStatus(db, q.id, 'Accepted'))
    if (stage === 'accepted') return

    const soDate = day(t, 8)
    const soId = at(soDate, c % 2 + 1, () => A.convertQuotation(db, q.id, { customerPO: `PO-${slug(customer.company).toUpperCase()}-${7000 + n * 13}`, deliveryDate: addDays(soDate, stage === 'ready' ? 24 : 21) }, soDate))
    if (stage === 'approval') return
    at(soDate, 0, () => A.approveOrder(db, soId))
    const pDate = day(t, 9)
    at(pDate, 3, () => A.generateRequisitions(db, soId, pDate))
    const prIds = db.requisitions.filter((r) => r.salesOrderId === soId).map((r) => r.id)
    const poIds = at(pDate, 3, () => A.generatePOs(db, prIds, pDate))
    poIds.forEach((id) => at(pDate, 3, () => A.setPOStatus(db, id, 'Issued')))
    if (stage === 'popending') return

    const gDate = day(t, 14)
    const grnIds: string[] = []
    poIds.forEach((poId, idx) => {
      const po = A.byId(db.purchaseOrders, poId)!
      if (stage === 'partpurchase' && idx > 0) return
      grnIds.push(at(gDate, 5, () => A.createGRN(db, {
        poId, date: gDate, location: 'Main Store', remarks: n === 2 && idx === 0 ? 'Minor transit damage rejected and replaced' : '',
        items: po.items.map((l) => ({ poItemId: l.id, received: stage === 'partpurchase' ? Math.ceil(l.qty / 2) : l.qty, rejected: 0 })),
      })))
    })
    grnIds.forEach((grnId, idx) => {
      const x = A.billFromGRN(db, grnId)
      const terms = x.po.paymentTerms
      const billId = at(gDate, 4, () => A.saveBill(db, { supplierInvoiceNo: `INV/${slug(A.byId(db.suppliers, x.po.supplierId)!.company).toUpperCase()}/${900 + n * 5 + idx}`, grnId, date: gDate, dueDate: addDays(gDate, TERM_DAYS[terms] ?? 30), taxable: x.taxable, tax: x.tax }))
      const total = billInfo(db, A.byId(db.bills, billId)!).total
      const share = t > 70 ? 1 : (n + idx) % 3 === 0 ? 0.5 : 0
      if (share) {
        const date = day(t, 20)
        at(date, 4, () => A.paySupplier(db, { billId, date, mode: 'NEFT', amount: share === 1 ? total : round(total * share), reference: `UTR${600000 + n * 31 + idx}`, notes: '' }))
      }
    })
    if (stage === 'partpurchase') return

    const so = A.byId(db.orders, soId)!
    if (hasJob) {
      const item = so.items[0]
      const sent = day(t, 15)
      const done = stage !== 'processing'
      at(sent, 5, () => A.saveJobWork(db, {
        id: uid(), code: '', salesOrderId: soId, productId: item.productId, qty: item.qty, vendorId: done ? 'sup-15' : 'sup-16', process: done ? 'Machining' : 'Coating', location: 'Main Store',
        sentDate: sent, expectedDate: addDays(sent, done ? 5 : 16), processCost: round(item.qty * item.costRate * 0.04), transportCost: 1800,
        returnedQty: done ? item.qty : 0, returnDate: done ? day(t, 18) : '', status: done ? 'Material Received' : 'Processing', remarks: done ? 'Drilling as per customer drawing' : 'Red oxide primer and enamel coating',
      }))
      if (stage === 'processing') return
    }
    if (stage === 'ready') return

    const dDate = day(t, 19)
    const partial = stage === 'partdispatch'
    const dcId = at(dDate, 5, () => A.createDispatch(db, {
      salesOrderId: soId, date: dDate, location: 'Main Store', transporter: ['VRL Logistics', 'TCI Freight', 'Safexpress', 'Own Tempo'][n % 4], vehicle: `MH04 XX ${1000 + n * 111}`, lrNo: `LR${52000 + n * 17}`,
      address: so.shippingAddress, expectedDate: addDays(dDate, 3), items: so.items.map((l) => ({ soItemId: l.id, qty: partial ? Math.floor(l.qty / 2) : l.qty })),
    }))
    if (partial) { /* first lot is still in transit */ A.byId(db.dispatches, dcId)!.status = 'In Transit' }
    else at(day(t, 22), 5, () => A.setDispatchStatus(db, dcId, 'Delivered', day(t, 22)))
    const invDate = day(t, 22)
    const invId = at(invDate, 4, () => A.createInvoice(db, soId, invDate))
    const inv = A.byId(db.invoices, invId)!
    const total = invoiceInfo(db, inv).total
    const pay = (amount: number, date: string, mode: string) => at(date, 4, () => A.receivePayment(db, { invoiceId: invId, date: date > now ? now : date, mode, amount, reference: `UTR${800000 + n * 53 + db.receipts.length}`, notes: '' }))
    if (stage === 'paid') { pay(round(total * 0.4), addDays(invDate, 10), 'NEFT'); pay(invoiceInfo(db, inv).outstanding, addDays(invDate, 28), 'RTGS') }
    if (stage === 'partpaid') pay(round(total * 0.55), addDays(invDate, 20), 'Cheque')
    if (stage === 'overdue' && n === 2) pay(round(total * 0.25), addDays(invDate, 15), 'NEFT')
  })

  // Follow-ups on money still owed
  db.invoices.filter((i) => invoiceInfo(db, i).outstanding > 0).forEach((inv, n) => db.followUps.push({
    id: uid(), kind: 'Payment', customerId: inv.customerId, invoiceId: inv.id, date: ago(4), mode: 'Phone', nextDate: addDays(now, [0, -2, 3, 6, 1][n % 5]), assignedId: 'emp-accounts',
    priority: invoiceInfo(db, inv).overdueDays > 15 ? 'High' : 'Medium', status: 'Open', notes: ['Accounts team promised payment after internal approval', 'Cheque expected this week', 'Send statement of account before calling'][n % 3],
  }))

  // Leads
  const leadRows: [string, string, string, string, string, string, string, number][] = [
    ['Aarav Chemicals Pvt Ltd', 'Nitin Desai', 'Ankleshwar', 'Chemicals', 'Referral', 'Converted', 'High', 0],
    ['Orbit Textiles Ltd', 'Jignesh Shah', 'Surat', 'Textiles', 'Exhibition', 'Converted', 'Medium', 7],
    ['Galaxy Agro Exports', 'Prakash Jadhav', 'Nashik', 'Food Processing', 'Website', 'New', 'Medium', -1],
    ['Ruby Ceramics', 'Mahesh Solanki', 'Morbi', 'Ceramics', 'IndiaMART', 'Contacted', 'High', -1],
    ['Zenith Paper Mills', 'Arjun Menon', 'Vapi', 'Paper', 'Cold Call', 'Qualified', 'Medium', -1],
    ['Coastal Marine Fabricators', 'Joseph D\'Souza', 'Ratnagiri', 'Marine', 'Referral', 'Inquiry Received', 'High', -1],
    ['Apex Dairy Cooperative', 'Sunita Yadav', 'Anand', 'Dairy', 'Exhibition', 'Negotiation', 'High', -1],
    ['Northstar Warehousing', 'Karan Bedi', 'Bhiwandi', 'Logistics', 'Website', 'Lost', 'Low', -1],
    ['Sterling Plastics', 'Neha Kapoor', 'Daman', 'Plastics', 'IndiaMART', 'New', 'Low', -1],
    ['Triveni Rolling Mills', 'Ashok Verma', 'Jalna', 'Steel', 'Referral', 'Contacted', 'Medium', -1],
    ['Sunfield Solar EPC', 'Vivek Nanda', 'Pune', 'Renewable Energy', 'LinkedIn', 'Qualified', 'High', -1],
    ['Harbour Cold Chain', 'Salim Khan', 'Mumbai', 'Cold Storage', 'Visit', 'New', 'Medium', -1],
  ]
  leadRows.forEach(([company, contact, city, industry, source, status, priority, cus], i) => {
    const id = `lead-${i}`
    const open = !['Converted', 'Lost'].includes(status)
    db.leads.push({
      id, code: A.nextCode(db, 'LD'), company, contact, mobile: cus >= 0 ? db.customers[cus].mobile : mob(i + 300), email: `info@${slug(company)}.example.com`, address: 'Industrial Area', city,
      state: cus >= 0 ? db.customers[cus].state : stateOfCity('India', city), country: 'India', industry, source, salesId: sales[i % 2].id, priority, status,
      nextFollowUp: open ? addDays(now, [0, 1, -1, 3, 5][i % 5]) : '', notes: '', customerId: cus >= 0 ? `cus-${cus}` : undefined, createdAt: ago(i < 2 ? 175 : i * 4),
    })
    if (status !== 'New') db.followUps.push({
      id: uid(), kind: 'Sales', leadId: id, date: ago(i + 1), mode: ['Phone', 'Email', 'Visit', 'WhatsApp'][i % 4], nextDate: open ? addDays(now, [0, 1, -1, 3, 5][i % 5]) : '', assignedId: sales[i % 2].id,
      priority, status: open ? 'Open' : 'Done', notes: 'Discussed annual requirement and shared company profile',
    })
  })

  const exp: [number, string, number, string][] = [
    [160, 'Transport', 6500, 'Freight to Ankleshwar'], [130, 'Loading & Unloading', 2200, 'Labour charges'], [95, 'Office', 14500, 'Stationery and utilities'],
    [70, 'Travel', 8200, 'Customer visit, Pune'], [48, 'Transport', 9400, 'Site delivery'], [31, 'Packing', 3100, 'Wooden crating'], [12, 'Office', 12800, 'Internet and utilities'], [3, 'Travel', 4300, 'Supplier visit'],
  ]
  exp.forEach(([d, category, amount, description]) => db.expenses.push({ id: uid(), code: A.nextCode(db, 'EXP', ago(d)), date: ago(d), category, amount, mode: 'Bank Transfer', description }))

  // Store stock of fast-moving consumables
  ;([[21, 350], [20, 45], [26, 80], [3, 12], [29, 4], [23, 3]] as const).forEach(([p, qty]) => db.stockEntries.push({ id: uid(), date: ago(178), productId: `prd-${p}`, type: 'Opening', qty, location: 'Main Store', remarks: 'Opening stock' }))
  db.stockEntries.push({ id: uid(), date: ago(20), productId: 'prd-21', type: 'Transfer', qty: 100, location: 'Main Store', toLocation: 'Bhiwandi Warehouse', remarks: 'Moved to warehouse' })
  db.stockEntries.push({ id: uid(), date: ago(9), productId: 'prd-20', type: 'Material Issue', qty: 5, location: 'Main Store', remarks: 'Issued for site maintenance' })

  db.activities.sort((a, b) => b.at.localeCompare(a.at))
  A.setActor('System')
  return db
}
