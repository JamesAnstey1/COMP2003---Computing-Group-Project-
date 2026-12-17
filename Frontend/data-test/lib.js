// lib.js
// Shared helpers used by every page, plus calc(), which works out
// a product's red / amber / green (RAG) status.
// Needs: DB (loaded by api.js)


// ---------- Make the data safe to show ----------

// Turn characters like < and & into plain text, so data can't inject HTML.
function escapeText(text) {
  const safe = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, char => safe[char]);
}

// Escape every piece of text in the data, once, before anything is shown.
function escapeAll(obj) {
  for (const key in obj) {
    const value = obj[key];
    if (typeof value === 'string') obj[key] = escapeText(value);
    else if (value && typeof value === 'object') escapeAll(value);
  }
}
escapeAll(DB);


// ---------- Fixed lists ----------

const PHASES = ['Concept', 'Planning', 'Prototype', 'Qualification', 'Volume Production', 'End-of-Life'];
const PHASES_SHORT = ['Concept', 'Planning', 'Prototype', 'Qualification', 'Volume prod.', 'End-of-Life'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// RAG levels: 0 = Green, 1 = Amber, 2 = Red
const LEVELS = ['Green', 'Amber', 'Red'];

// The four risk boxes on a product: [field name, label]
const RISK_FACTORS = [
  ['rp', 'New process'],
  ['rs', 'New supplier'],
  ['rt', 'New technology'],
  ['rm', 'New market'],
];

// Thresholds sheet, e.g. SETTINGS.schedule_amber_days
const SETTINGS = DB.T;

// "Today" for the sample data, so results match the check sheet
const AS_OF = SETTINGS.as_of_date;


// ---------- Lookups ----------

// Products by ID, e.g. PRODUCTS['LG-0007']
const PRODUCTS = {};
for (const p of DB.P) PRODUCTS[p.id] = p;

// People by ID, e.g. USERS['U07'].name
const USERS = {};
for (const [id, name, role, line, site, title, reportsTo, active, email, mfa, notes] of DB.U) {
  USERS[id] = { id, name, role, line, site, title, reportsTo, active, email, mfa, notes };
}

// 'U07' -> 'Sarah Kent'
function personName(id) {
  if (id === 'SYSTEM') return 'System';
  return USERS[id] ? USERS[id].name : (id || '—');
}

// The Exec for a site, e.g. 'UK' -> 'U02'
function execForSite(siteCode) {
  const site = DB.SITES.find(s => s[0] === siteCode);
  return site ? site[3] : undefined;
}


// ---------- Dates and numbers ----------

// '2026-12-14' -> '14 Dec 2026'
function longDate(iso) {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[month - 1]} ${year}`;
}

// '2026-12-14' -> '14 Dec'
function shortDate(iso) {
  if (!iso) return '—';
  const [, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[month - 1]}`;
}

// Whole days from one date to another
function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

// 0.099 -> '+9.9%', -0.118 -> '−11.8%'
function formatPercent(x) {
  if (x == null) return '—';
  const sign = x > 0.00049 ? '+' : x < -0.00049 ? '−' : '';
  return sign + Math.abs(x * 100).toFixed(1) + '%';
}


// ---------- Gates and sign-offs ----------

// Phase number 1–6 for a product
function phaseNumber(product) {
  return PHASES.indexOf(product.ph) + 1;
}

// A gate counts as "open" until it is passed or closed
function isOpenGate(status) {
  return /^(Pending|Rejected|Not started)/.test(status);
}

// All gates for one product, as readable objects
function gatesFor(productId) {
  return DB.G
    .filter(g => g[0] === productId)
    .map(([product, number, originalBaseline, baseline, forecast, actual, status]) =>
      ({ product, number, originalBaseline, baseline, forecast, actual, status }));
}

// Sign-offs for one product (and optionally one gate)
function signOffsFor(productId, gate) {
  return DB.S
    .filter(s => s[0] === productId && (gate == null || s[1] === gate))
    .map(([product, gateNo, attempt, who, decision, date, proxyFor, comment]) =>
      ({ product, gate: gateNo, attempt, who, decision, date, proxyFor, comment }));
}

// Who signs each gate (GateSignatories sheet).
// GATE_SIGNERS[3] = [{ role, mustSign, order, deemedAfter }, ...]
const GATE_SIGNERS = {};
for (const [gate, , role, , must, order, deemedAfter] of DB.GS) {
  if (!GATE_SIGNERS[gate]) GATE_SIGNERS[gate] = [];
  GATE_SIGNERS[gate].push({ role, mustSign: must === 'Y', order, deemedAfter });
}

// The person who fills a role for this product.
// e.g. 'Product line leader' on an Amplifiers product -> 'U07'
function whoSigns(product, role) {
  const person = DB.U.find(u => u[2] === role && (u[3] === 'All' || u[3] === product.line));
  return person ? person[0] : null;
}

// The gates a proxy covers: '3, 4, 5' -> [3, 4, 5]
function gatesCovered(proxyRow) {
  return String(proxyRow[5]).split(', ').map(Number);
}


// ---------- RAG status ----------

const statusCache = {};

// Work out a product's status from the Thresholds sheet.
// Three flags (schedule, cost/price, risk); overall = the worst.
function calc(p) {
  if (statusCache[p.id]) return statusCache[p.id];

  const gates = gatesFor(p.id);
  const money = DB.C[p.id] || {};
  const openGates = gates.filter(g => isOpenGate(g.status));

  // Schedule: the biggest slip (forecast minus baseline) on any open gate
  let slipDays = 0;
  let slipGate = null;
  for (const g of openGates) {
    if (!g.baseline || !g.forecast) continue;
    const slip = daysBetween(g.baseline, g.forecast);
    if (slip > slipDays) {
      slipDays = slip;
      slipGate = g;
    }
  }

  // Cost and price: % change since the Gate 2 baseline
  const hasBaseline = money.bb != null;
  const bomChange = hasBaseline ? (money.bc - money.bb) / money.bb : null;
  const priceChange = hasBaseline ? (money.pc - money.pb) / money.pb : null;

  // Risk: how many risk boxes are ticked
  const riskTicks = RISK_FACTORS.filter(([field]) => p[field] === 'Y').length;

  // Turn a number into a level (tiny allowance for rounding errors)
  const level = (value, amber, red) =>
    value > red + 1e-9 ? 2 : value > amber + 1e-9 ? 1 : 0;

  const S = SETTINGS;
  const schedule = hasBaseline ? level(slipDays, S.schedule_amber_days, S.schedule_red_days) : null;
  const biggestChange = hasBaseline ? Math.max(Math.abs(bomChange), Math.abs(priceChange)) : null;
  const costPrice = hasBaseline ? level(biggestChange, S.cost_price_amber_pct, S.cost_price_red_pct) : null;
  const risk = riskTicks >= S.risk_red_ticks ? 2 : riskTicks >= S.risk_amber_ticks ? 1 : 0;

  // Only active products with a baseline get an overall status
  const counts = p.status === 'Active' && hasBaseline;
  const rag = counts ? LEVELS[Math.max(schedule, costPrice, risk)] : 'n/a';

  // Reasons for amber/red, worst first: [level, text]
  const reasons = [];
  if (counts) {
    if (schedule) reasons.push([schedule, `Gate ${slipGate.number} forecast ${slipDays} days late`]);
    if (costPrice) {
      const bomIsBigger = Math.abs(bomChange) >= Math.abs(priceChange);
      reasons.push([costPrice, bomIsBigger
        ? `BoM cost ${formatPercent(bomChange)}`
        : `Selling price ${formatPercent(priceChange)}`]);
    }
    if (risk) reasons.push([risk, `${riskTicks} risk factor${riskTicks > 1 ? 's' : ''}`]);
    reasons.sort((a, b) => b[0] - a[0]);
  }

  // Next gate: the lowest open gate, else any gate not passed or closed
  const nextGate = [...openGates].sort((a, b) => a.number - b.number)[0]
    || gates.find(g => !/^Passed/.test(g.status) && !/^Closed/.test(g.status));

  // One short line explaining the status
  const blocked = nextGate && /^Incomplete/.test(nextGate.status);
  let flag;
  if (p.status === 'Proposed' && p.prio) flag = `In funnel · priority ${p.prio}`;
  else if (p.status === 'Proposed' && !blocked) flag = 'Proposed';
  else if (p.status === 'Rejected') flag = 'Rejected at Gate 2';
  else if (p.status === 'Cancelled') flag = 'Cancelled';
  else if (blocked) flag = 'Gate 1 blocked: missing ' + nextGate.status.split(': ')[1].toLowerCase();
  else if (reasons.length) flag = reasons[0][1];
  else if (p.ph === 'End-of-Life') flag = `Last time buy ${longDate(p.ltb)}`;
  else if (p.ph === 'Volume Production') flag = 'In production';
  else flag = 'On track';

  const result = {
    gates, money, openGates, slipDays, slipGate, hasBaseline,
    bomChange, priceChange, riskTicks, schedule, costPrice, risk,
    rag, reasons, nextGate, flag,
  };
  statusCache[p.id] = result;
  return result;
}

// 'Gate 3 · 14 Dec', or 'Gate 2 · Waiting in funnel'
function nextGateText(product) {
  const g = calc(product).nextGate;
  if (!g) return '—';

  // Gates waiting on something show their status instead of a date
  if (/^(Waiting|Incomplete|Closed)/.test(g.status)) {
    return `Gate ${g.number} · ${g.status.split(' – ')[0]}`;
  }

  // Add the year if the forecast isn't this year
  const otherYear = g.forecast && g.forecast.slice(0, 4) !== AS_OF.slice(0, 4);
  const year = otherYear ? ' ' + g.forecast.slice(0, 4) : '';
  return `Gate ${g.number} · ${shortDate(g.forecast || g.baseline)}${year}`;
}


// ---------- History ----------

// Plain-English text for a PhaseHistory event
function describeEvent(event, from, to) {
  if (event === 'Gate passed') return `Moved ${from} → ${to}`;
  if (event === 'Submitted') return 'Submitted as a new idea';
  if (event === 'Redesign') return `Sent back ${from} → ${to} (redesign)`;
  if (event === 'Re-baseline') return 'Re-baselined';
  if (event === 'Rejected') return 'Rejected from the funnel';
  return event;
}

// Everything that happened to a product (or all products), newest first.
// Combines PhaseHistory and SignOffs.
function historyFor(productId) {
  const items = [];

  for (const [product, date, event, from, to, who, reason] of DB.H) {
    if (productId && product !== productId) continue;
    items.push({ date, product, who, text: describeEvent(event, from, to), reason });
  }

  for (const [product, gate, attempt, who, decision, date, , comment] of DB.S) {
    if (productId && product !== productId) continue;
    if (who === 'SYSTEM') continue;
    const attemptText = attempt > 1 ? ` (attempt ${attempt})` : '';
    items.push({ date, product, who, text: `Gate ${gate}${attemptText}: ${decision.toLowerCase()}`, reason: comment });
  }

  // Newest first (items on the same date keep their order)
  return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
