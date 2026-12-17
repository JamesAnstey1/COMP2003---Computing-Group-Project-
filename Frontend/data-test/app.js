// app.js
// The pages. Each page is a function that returns HTML.
// The part of the URL after # picks the page:
//   #products  #people  #gates  #checks  #tests  #sheets
//   #p-LG-0007 (a product)  #u-U07 (a person)  #site-UK (a site)
// Needs: lib.js, permissions.js, checks.js


// ---------- Who's viewing ----------

// The person picked in "View as" (remembered between visits)
let viewer = 'U07';
try { viewer = localStorage.getItem('lg-basic-who') || 'U07'; } catch (e) {}


// ---------- Small building blocks ----------

// Link to a product page
function productLink(id) {
  return id && PRODUCTS[id] ? `<a href="#p-${id}">${id}</a>` : (id || '—');
}

// Link to a person: "U07 Sarah Kent"
function personLink(id) {
  if (id === 'SYSTEM') return 'System';
  const person = USERS[id];
  if (!person) return id || '—';
  const leaver = person.active === 'N' ? ' <i>(leaver)</i>' : '';
  return `<a href="#u-${id}">${id}</a> ${person.name}${leaver}`;
}

// Link to a site page
function siteLink(code) {
  const site = DB.SITES.find(s => s[0] === code);
  return site ? `<a href="#site-${code}">${code}</a>` : (code || '—');
}

// Status with a shape as well as a word: ■ Red  ▲ Amber  ● Green
function ragBadge(level) {
  const css = { Red: 'R', Amber: 'A', Green: 'G', 'n/a': 'N' }[level];
  return `<span class="${css}">${level}</span>`;
}

// One table cell. Numbers are right-aligned; dates don't wrap.
function tableCell(value) {
  let css = '';
  if (typeof value === 'number') css = ' class="n"';
  else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) css = ' class="d"';
  return `<td${css}>${value ?? ''}</td>`;
}

// A table from headers and rows. An empty table says "none".
function table(headers, rows) {
  const head = headers.map(h => `<th>${h}</th>`).join('');
  const body = rows.length
    ? rows.map(row => `<tr>${row.map(tableCell).join('')}</tr>`).join('')
    : `<tr><td colspan="${headers.length}" class="mut">none</td></tr>`;
  return `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// A list of label / value pairs
function details(pairs) {
  const items = pairs.map(([label, value]) => `<dt>${label}</dt><dd>${value ?? '—'}</dd>`).join('');
  return `<dl class="k">${items}</dl>`;
}

const yesNo = value => (value ? 'yes' : 'no');


// ---------- Products list ----------

function productsPage() {
  const me = USERS[viewer];
  const rows = [];

  for (const p of DB.P) {
    const seen = access(viewer, p);
    if (!seen.view) continue;   // skip products this person can't see

    const status = calc(p);
    const hide = seen.statusOnly;   // employees only see the status
    rows.push([
      productLink(p.id), p.name, p.line, p.sub || '', p.status,
      `${phaseNumber(p)} ${p.ph}`, personLink(p.own), siteLink(p.lead),
      hide ? '<i>hidden</i>' : ragBadge(status.rag),
      hide ? '' : status.flag,
      hide ? '' : nextGateText(p),
    ]);
  }

  const line = me.line && me.line !== 'All' && me.line !== '—' ? ', ' + me.line : '';
  return `<h1>Products (${rows.length} of ${DB.P.length} visible to ${me.name})</h1>`
    + `<p class="small">${me.role}${line}. Rows this user can't see are not shown.</p>`
    + table(['ID', 'Name', 'Line', 'Sub-type', 'Status', 'Phase', 'Owner', 'Lead site', 'RAG', 'Why', 'Next gate'], rows);
}


// ---------- One product ----------

function productPage(id) {
  const p = PRODUCTS[id];
  if (!p) return '<p>Unknown product.</p>';

  const me = USERS[viewer];
  const seen = access(viewer, p);
  if (!seen.view) {
    return `<h1>${id}</h1><div class="box"><b>Denied for ${me.name}.</b> ${seen.why}.</div>`;
  }

  let html = `<h1>${id} · ${p.name}</h1><p class="small">Access for ${me.name}: ${seen.why}.</p>`;
  html += recordSection(p);

  // Employees stop here
  if (seen.statusOnly) {
    return html + `<div class="box">Employee view: status only. Gates, commercial data and flags are not sent.</div>`;
  }

  return html
    + ragSection(p)
    + gatesSection(p)
    + commercialSection(p, seen.commercial)
    + technicalSection(p)
    + historySection(p)
    + whoCanOpenSection(p);
}

// The product's own row from the Products sheet
function recordSection(p) {
  const riskTicks = RISK_FACTORS.map(([field, label]) => `${label}: ${p[field] || 'N'}`).join(' · ');
  const endOfLife = [p.eol, p.ltb, p.ls].map(date => date || '—').join(' / ');

  return `<h2>Record (Products sheet)</h2>` + details([
    ['Part number', p.pn],
    ['Description', p.desc],
    ['Line / sub-type', `${p.line}${p.sub ? ' / ' + p.sub : ''}`],
    ['Status', p.status],
    ['Phase', `${phaseNumber(p)} · ${p.ph}`],
    ['Funnel priority', p.prio],
    ['Source', p.src],
    ['Originator', personLink(p.orig)],
    ['Owner', personLink(p.own)],
    ['Segment', p.seg],
    ['Customer', p.cust],
    ['Lead site', `${siteLink(p.lead)} → Exec ${personLink(execForSite(p.lead))}`],
    ['Manufacturing site', siteLink(p.mfg)],
    ['Initiated', p.init],
    ['Planned release', p.rel],
    ['Risk ticks', riskTicks],
    ['EOL / LTB / last ship', endOfLife],
    ['Replacement', productLink(p.repl)],
  ]);
}

// Shows how the red / amber / green status was worked out
function ragSection(p) {
  const s = calc(p);
  const m = s.money;
  const S = SETTINGS;
  const badge = level => (level == null ? ragBadge('n/a') : ragBadge(LEVELS[level]));

  // Schedule: list each open gate's slip
  let scheduleInput = 'no baseline';
  if (s.hasBaseline) {
    scheduleInput = s.openGates.length
      ? s.openGates.map(g => {
          const slip = g.baseline && g.forecast ? daysBetween(g.baseline, g.forecast) + ' days' : '—';
          return `G${g.number}: baseline ${g.baseline || '—'}, forecast ${g.forecast || '—'} → ${slip}`;
        }).join('<br>')
      : 'no open gates';
  }

  const costInput = s.hasBaseline
    ? `BoM ${m.bb} → ${m.bc} (${formatPercent(s.bomChange)})<br>Price ${m.pb} → ${m.pc} (${formatPercent(s.priceChange)})`
    : 'no baseline';

  // Compare with the ExpectedFlags check sheet
  const expected = DB.EF[p.id];
  const matches = s.rag === expected
    ? '<span class="ok">✓ match</span>'
    : '<span class="bad">✗ mismatch</span>';
  const overallInput = p.status === 'Active' && s.hasBaseline
    ? 'worst of the three'
    : `status ${p.status}${s.hasBaseline ? '' : ', no baseline'}`;

  return `<h2>RAG working (Thresholds sheet)</h2>` + table(['Flag', 'Input', 'Rule', 'Result'], [
    ['Schedule', scheduleInput,
      `max slip > ${S.schedule_amber_days} amber, > ${S.schedule_red_days} red`, badge(s.schedule)],
    ['Cost / price', costInput,
      `|change| > ${S.cost_price_amber_pct * 100}% amber, > ${S.cost_price_red_pct * 100}% red`, badge(s.costPrice)],
    ['Risk', `${s.riskTicks} ticked`,
      `≥ ${S.risk_amber_ticks} amber, ≥ ${S.risk_red_ticks} red`, badge(s.risk)],
    ['<b>Overall</b>', overallInput, 'only Active products with a baseline',
      `${ragBadge(s.rag)} · check sheet says <b>${expected}</b> ${matches}`],
  ]);
}

// Each gate: dates, who signs, and the sign-offs recorded
function gatesSection(p) {
  const rows = calc(p).gates.map(g => {
    const signers = (GATE_SIGNERS[g.number] || []).map(s => signerText(p, g, s)).join('<br>');
    const signOffs = signOffsFor(p.id, g.number).map(signOffText).join('<br>');
    return [
      `G${g.number} ${PHASES_SHORT[g.number - 1]}→${PHASES_SHORT[g.number]}`,
      g.originalBaseline, g.baseline, g.forecast, g.actual, g.status,
      signers, signOffs,
    ];
  });
  return `<h2>Gates (Gates + GateSignatories + SignOffs + Proxies)</h2>`
    + table(['Gate', 'Original baseline', 'Baseline', 'Forecast', 'Actual', 'Status', 'Who must / may sign', 'Sign-offs recorded'], rows);
}

// "U07 Sarah Kent (Product line leader, must)", plus any proxy on an open gate
function signerText(p, gate, signer) {
  if (signer.role === 'System') return 'System (automatic)';

  const who = whoSigns(p, signer.role);
  const rule = signer.mustSign ? 'must' : `optional, ${signer.deemedAfter}d`;
  const order = signer.order && signer.order !== 'Any' && signer.order !== 'n/a' ? `, order ${signer.order}` : '';
  let text = `${personLink(who)} <span class="small">(${signer.role}, ${rule}${order})</span>`;

  const proxy = who && DB.PX.find(x => x[1] === who && gatesCovered(x).includes(gate.number) && isOpenGate(gate.status));
  if (proxy) {
    text += `<br><span class="small">proxy ${proxy[0]}: ${personLink(proxy[2])} ${proxy[3]}–${proxy[4]}</span>`;
  }
  return text;
}

// "#1 U07 Sarah Kent: Approved 2025-03-07"
function signOffText(s) {
  const forWhom = s.proxyFor ? ` (for ${personLink(s.proxyFor)})` : '';
  const comment = s.comment ? `<br><span class="small">${s.comment}</span>` : '';
  return `#${s.attempt} ${personLink(s.who)}: <b>${s.decision}</b> ${s.date || ''}${forWhom}${comment}`;
}

// Costs, prices and the 5-year forecast (hidden for some roles)
function commercialSection(p, canSeeMoney) {
  let html = `<h2>Commercial (Commercial + Forecast sheets)</h2>`;
  if (!canSeeMoney) {
    return html + `<div class="box">Hidden for ${USERS[viewer].role}. Not sent to the browser.</div>`;
  }

  const m = calc(p).money;
  const drivers = m.drv || [];
  const driverTotal = drivers.reduce((sum, d) => sum + d[1], 0);
  const driverText = drivers.map(([name, cost]) => `${name} ${cost} (${Math.round(cost / m.bc * 100)}%)`).join(' · ')
    + (drivers.length ? ` · sum ${driverTotal.toFixed(2)} vs BoM ${m.bc}` : '');

  html += details([
    ['Currency', m.cur + (m.cur === 'USD' ? ` (→ GBP at ${SETTINGS.usd_to_gbp})` : '')],
    ['BoM baseline → current', `${m.bb ?? '—'} → ${m.bc}`],
    ['Price baseline → current', `${m.pb ?? '—'} → ${m.pc}`],
    ['NRE (not deducted)', m.nre],
    ['BoM drivers', driverText],
  ]);

  // Revenue and gross profit for each forecast year
  let totalRevenue = 0;
  let totalProfit = 0;
  const rows = (DB.F[p.id] || []).map(([year, volume, price]) => {
    const revenue = volume * price;
    const profit = volume * (price - m.bc);
    totalRevenue += revenue;
    totalProfit += profit;
    return [year, volume, price, Math.round(revenue), Math.round(profit)];
  });
  rows.push(['<b>Total</b>', '', '', Math.round(totalRevenue), Math.round(totalProfit)]);

  return html + table(['Year', 'Volume', 'Price', 'Revenue = vol × price', 'Gross profit = vol × (price − BoM now)'], rows);
}

// Every field defined for this product line, with its target and measured values
function technicalSection(p) {
  const subType = p.line === 'Passives' ? p.sub : null;
  const fields = DB.FD.filter(f => f[0] === p.line && (f[1] || null) === subType);
  const specs = DB.SP[p.id] || [];

  const rows = fields.map(([, , param, unit, , , requiredAtGate1]) => {
    const spec = specs.find(s => s[0] === param);
    if (!spec) return [param, unit, '<i>missing</i>', '', '', requiredAtGate1];
    const [, , target, measured, atGate] = spec;
    return [param, unit, target, measured, atGate, requiredAtGate1];
  });
  return `<h2>Technical (Specs + FieldDefinitions)</h2>`
    + table(['Field', 'Unit', 'Target', 'Measured', 'At gate', 'Gate 1 required?'], rows);
}

function historySection(p) {
  const rows = historyFor(p.id).map(e => [e.date, personLink(e.who), e.text, e.reason || '']);
  return `<h2>History (PhaseHistory + SignOffs)</h2>` + table(['Date', 'Who', 'Event', 'Reason'], rows);
}

// Runs the permission rules for every person against this product
function whoCanOpenSection(p) {
  const rows = DB.U.map(([id, , role]) => {
    const seen = access(id, p);
    return [personLink(id), role, yesNo(seen.view), seen.view ? yesNo(seen.commercial) : '', seen.why];
  });
  return `<h2>Who can open this product</h2>`
    + table(['Person', 'Role', 'Opens it?', 'Sees commercial?', 'Why'], rows);
}


// ---------- People ----------

function peoplePage() {
  const rows = DB.U.map(([id, name, role, line, site, title, reportsTo, active, , mfa]) => {
    const visible = DB.P.filter(p => access(id, p).view).length;
    return [`<a href="#u-${id}">${id}</a>`, name, title, role, line, siteLink(site), personLink(reportsTo), active, mfa, visible];
  });
  return `<h1>People (${DB.U.length})</h1>`
    + table(['ID', 'Name', 'Job title', 'Role', 'Line', 'Site', 'Reports to', 'Active', '2FA', 'Products visible'], rows);
}

// Column order of the Permissions sheet
const ROLE_COLUMNS = ['Employee', 'Engineer', 'Project manager', 'Product line leader',
  'Director of Engineering', 'Director of Quality', 'Exec', 'Senior management', 'Admin'];

function personPage(id) {
  const u = USERS[id];
  if (!u) return '<p>Unknown person.</p>';

  const directReports = DB.U.filter(x => x[6] === id).map(x => personLink(x[0])).join('<br>');
  const execSites = DB.SITES.filter(s => s[3] === id).map(s => siteLink(s[0])).join(', ');

  let html = `<h1>${id} · ${u.name}</h1>` + details([
    ['Job title', u.title],
    ['Role', u.role],
    ['Product line', u.line],
    ['Site', siteLink(u.site)],
    ['Reports to', personLink(u.reportsTo)],
    ['Direct reports', directReports || '—'],
    ['Active', u.active],
    ['Email', u.email],
    ['2FA enrolled', u.mfa],
    ['Notes', u.notes],
    ['Exec for sites', execSites || '—'],
  ]);

  // Products they're linked to, or can see
  const productRows = [];
  for (const p of DB.P) {
    const links = [];
    if (p.own === id) links.push('owner');
    if (p.orig === id) links.push('originator');
    if (whoSigns(p, 'Product line leader') === id) links.push('PLL');
    if (whoSigns(p, 'Project manager') === id) links.push('PM');

    const seen = access(id, p);
    if (!links.length && !seen.view) continue;
    productRows.push([productLink(p.id) + ' ' + p.name, links.join(', ') || '—', yesNo(seen.view), yesNo(seen.commercial)]);
  }
  html += `<h2>Products</h2>` + table(['Product', 'Relationship', 'Can open?', 'Commercial?'], productRows);

  const signOffRows = DB.S
    .filter(s => s[3] === id)
    .map(([product, gate, attempt, , decision, date, proxyFor, comment]) =>
      [productLink(product), gate, attempt, decision, date, personLink(proxyFor), comment]);
  html += `<h2>Sign-offs given</h2>` + table(['Product', 'Gate', 'Attempt', 'Decision', 'Date', 'For', 'Comment'], signOffRows);

  const proxyRows = DB.PX
    .filter(x => x[1] === id || x[2] === id)
    .map(([pxId, principal, proxy, from, to, gates, reason]) =>
      [pxId, personLink(principal), personLink(proxy), from, to, gates, reason]);
  html += `<h2>Proxies</h2>` + table(['ID', 'Principal', 'Proxy', 'From', 'To', 'Gates', 'Reason'], proxyRows);

  // Their column from the Permissions sheet
  const column = ROLE_COLUMNS.indexOf(u.role) + 1;
  if (column) {
    const rows = DB.PERM.map(row => [row[0], row[column], row[10] || '']);
    html += `<h2>Permissions for ${u.role}</h2>` + table(['Action', 'Allowed', 'Note'], rows);
  }
  return html;
}


// ---------- Sites ----------

function sitePage(code) {
  const site = DB.SITES.find(s => s[0] === code);
  if (!site) return '<p>Unknown site.</p>';
  const [, name, type, exec, timeZone, notes] = site;

  const holidays = DB.HOL.filter(h => h[0] === code).map(([, date, holiday, kind]) => [date, holiday, kind]);
  const people = DB.U.filter(u => u[4] === code).map(u => [personLink(u[0]), u[2]]);
  const products = DB.P.filter(p => p.lead === code).map(p => [productLink(p.id) + ' ' + p.name, p.ph]);

  return `<h1>Site ${code}</h1>`
    + details([['Name', name], ['Type', type], ['Exec', personLink(exec)], ['Time zone', timeZone], ['Notes', notes]])
    + `<h2>Holidays</h2>` + table(['Date', 'Name', 'Type'], holidays)
    + `<h2>People</h2>` + table(['Person', 'Role'], people)
    + `<h2>Products led here</h2>` + table(['Product', 'Phase'], products);
}


// ---------- Gates and commitments ----------

function gatesPage() {
  // Open gates (Gate 2 onwards) that have a date, soonest first
  const dateOf = g => g[4] || g[3];   // forecast, else baseline
  const openGates = DB.G
    .filter(g => isOpenGate(g[6]) && g[1] >= 2 && dateOf(g))
    .sort((a, b) => (dateOf(a) < dateOf(b) ? -1 : 1));

  const gateRows = openGates.map(([productId, gate, , baseline, forecast, , status]) => {
    const p = PRODUCTS[productId];
    const date = forecast || baseline;
    const signers = GATE_SIGNERS[gate] || [];

    const mustSign = signers.filter(s => s.mustSign).map(s => personLink(whoSigns(p, s.role))).join('<br>');

    // Is anyone standing in as a proxy on that date?
    const proxies = signers.map(s => {
      const who = whoSigns(p, s.role);
      const proxy = who && DB.PX.find(x =>
        x[1] === who && gatesCovered(x).includes(gate) && date >= x[3] && date <= x[4]);
      return proxy ? `${personLink(proxy[2])} for ${personName(who)}` : '';
    }).filter(Boolean).join('<br>');

    const slip = baseline && forecast ? daysBetween(baseline, forecast) : '';
    return [date, productLink(productId), gate, baseline, slip, status, mustSign, proxies || '—'];
  });

  // Commitments: products into Volume Production each year, per line
  const commitmentRows = DB.COM.map(([line, year, committed, setBy, , status]) => {
    const gate4s = DB.G.filter(g => g[1] === 4 && !/Closed/.test(g[6]) && PRODUCTS[g[0]].line === line);
    const actual = gate4s.filter(g => (g[5] || '').startsWith(String(year))).length;
    const forecast = gate4s.filter(g => !g[5] && (g[4] || '').startsWith(String(year))).length;
    const total = actual + forecast;
    const result = total >= committed ? '✓' : `✗ short ${committed - total}`;
    return [line, year, committed, actual, forecast, `${total} ${result}`, personLink(setBy), status];
  });

  return `<h1>Open gates by forecast date</h1>`
    + `<p class="small">Used for the bottleneck forecast. Gate 3 → preliminary datasheet; Gate 4 → final datasheet + catalogue release.</p>`
    + table(['Forecast', 'Product', 'Gate', 'Baseline', 'Slip (days)', 'Status', 'Must sign', 'Proxy on that date?'], gateRows)
    + `<h2>Commitments (Commitments sheet vs Gate 4 dates)</h2>`
    + table(['Line', 'Year', 'Committed', 'Gate 4 actual', 'Gate 4 forecast', 'Total', 'Set by', 'Status'], commitmentRows);
}


// ---------- Tests and checks ----------

function testsPage() {
  const rows = DB.PT.map(([testId, user, action, expected]) => {
    const got = TESTS[testId] ? TESTS[testId]() : 'not coded';
    const result = got === expected ? '<span class="ok">✓ pass</span>' : '<span class="bad">✗ fail</span>';
    return [testId, user, action, expected, got, result];
  });
  const passed = rows.filter(r => r[5].includes('pass')).length;

  return `<h1>Permission tests: ${passed} of ${rows.length} pass</h1>`
    + `<p class="small">Each test runs the permission rules written in this page against the datasets and compares with the expected result in the PermissionTests sheet.</p>`
    + table(['Test', 'User', 'Action', 'Expected', 'This page gives', 'Result'], rows);
}

function checksPage() {
  const results = checks();
  const clean = results.filter(([, problems]) => problems.length === 0).length;

  // Show up to 12 problems per check
  const rows = results.map(([name, problems]) => {
    const result = problems.length ? `<span class="bad">✗ ${problems.length}</span>` : '<span class="ok">✓</span>';
    const more = problems.length > 12 ? `<br>…and ${problems.length - 12} more` : '';
    return [name, result, problems.slice(0, 12).join('<br>') + more];
  });

  return `<h1>Data checks: ${clean} of ${results.length} clean</h1>`
    + `<p class="small">Joins between sheets and rules from the brief, run on load.</p>`
    + table(['Check', 'Result', 'Problems found'], rows);
}


// ---------- Raw sheets ----------

const PRODUCT_COLUMNS = ['id', 'pn', 'name', 'line', 'sub', 'status', 'ph', 'prio', 'own', 'orig', 'lead', 'mfg', 'cust', 'rel'];

// Turn ID columns into links
function productCell(p, column) {
  if (column === 'id') return productLink(p[column]);
  if (column === 'own' || column === 'orig') return personLink(p[column]);
  if (column === 'lead' || column === 'mfg') return siteLink(p[column]);
  return p[column];
}

// Each sheet: () => [headers, rows]
const SHEETS = {
  Products: () => [PRODUCT_COLUMNS,
    DB.P.map(p => PRODUCT_COLUMNS.map(column => productCell(p, column)))],
  Gates: () => [['product', 'gate', 'original baseline', 'baseline', 'forecast', 'actual', 'status'],
    DB.G.map(([product, ...rest]) => [productLink(product), ...rest])],
  SignOffs: () => [['product', 'gate', 'attempt', 'signatory', 'decision', 'date', 'proxy for', 'comment'],
    DB.S.map(([product, gate, attempt, who, decision, date, proxyFor, comment]) =>
      [productLink(product), gate, attempt, personLink(who), decision, date, personLink(proxyFor), comment])],
  PhaseHistory: () => [['product', 'date', 'event', 'from', 'to', 'by', 'reason'],
    DB.H.map(([product, date, event, from, to, who, reason]) =>
      [productLink(product), date, event, from, to, personLink(who), reason])],
  Commercial: () => [['product', 'currency', 'BoM base', 'BoM now', 'price base', 'price now', 'NRE', 'drivers'],
    Object.entries(DB.C).map(([id, c]) =>
      [productLink(id), c.cur, c.bb, c.bc, c.pb, c.pc, c.nre, (c.drv || []).map(d => d.join(' ')).join('; ')])],
  Forecast: () => [['product', 'year', 'volume', 'price'],
    Object.entries(DB.F).flatMap(([id, years]) => years.map(row => [productLink(id), ...row]))],
  Specs: () => [['product', 'parameter', 'unit', 'target', 'measured', 'at gate'],
    Object.entries(DB.SP).flatMap(([id, specs]) => specs.map(row => [productLink(id), ...row]))],
  FieldDefinitions: () => [['line', 'sub-type', 'parameter', 'unit', 'type', 'allowed', 'gate 1 required'], DB.FD],
  People: () => [['id', 'name', 'role', 'line', 'site', 'title', 'reports to', 'active', 'email', '2FA', 'notes'],
    DB.U.map(([id, name, role, line, site, title, reportsTo, active, email, mfa, notes]) =>
      [personLink(id), name, role, line, siteLink(site), title, personLink(reportsTo), active, email, mfa, notes])],
  Sites: () => [['code', 'name', 'type', 'exec', 'time zone', 'notes'],
    DB.SITES.map(([code, name, type, exec, timeZone, notes]) =>
      [siteLink(code), name, type, personLink(exec), timeZone, notes])],
  GateSignatories: () => [['gate', 'transition', 'role', 'resolves to', 'must sign', 'order', 'deemed after', 'notes'], DB.GS],
  Proxies: () => [['id', 'principal', 'proxy', 'from', 'to', 'gates', 'reason'],
    DB.PX.map(([id, principal, proxy, from, to, gates, reason]) =>
      [id, personLink(principal), personLink(proxy), from, to, gates, reason])],
  HolidayCalendars: () => [['site', 'date', 'name', 'type'],
    DB.HOL.map(([site, ...rest]) => [siteLink(site), ...rest])],
  Commitments: () => [['line', 'year', 'products', 'set by', 'set date', 'status'],
    DB.COM.map(([line, year, count, setBy, setDate, status]) =>
      [line, year, count, personLink(setBy), setDate, status])],
  EscalationRules: () => [['event', 'who is told', 'when', 'notes'], DB.ESC],
  Thresholds: () => [['setting', 'value', 'note'],
    Object.entries(DB.T).map(([setting, value]) => [setting, value, DB.TN[setting]])],
  ExpectedFlags: () => [['product', 'expected RAG', 'worked out here'],
    Object.entries(DB.EF).map(([id, expected]) => [productLink(id), expected, calc(PRODUCTS[id]).rag])],
};

let currentSheet = 'Products';

function sheetsPage() {
  const [headers, rows] = SHEETS[currentSheet]();
  const options = Object.keys(SHEETS)
    .map(name => `<option ${name === currentSheet ? 'selected' : ''}>${name}</option>`)
    .join('');
  return `<h1>Raw sheets</h1>`
    + `<p><label>Sheet <select id="sh">${options}</select></label> <span class="small mut">${rows.length} rows</span></p>`
    + table(headers, rows);
}


// ---------- Showing the right page ----------

const PAGES = {
  products: productsPage,
  people: peoplePage,
  gates: gatesPage,
  checks: checksPage,
  tests: testsPage,
  sheets: sheetsPage,
};

const NAV = [
  ['products', 'Products'],
  ['people', 'People'],
  ['gates', 'Gates and commitments'],
  ['checks', 'Data checks'],
  ['tests', 'Permission tests'],
  ['sheets', 'Raw sheets'],
];

function showPage() {
  const hash = location.hash.slice(1) || 'products';

  let html;
  if (hash.startsWith('p-')) html = productPage(hash.slice(2));
  else if (hash.startsWith('u-')) html = personPage(hash.slice(2));
  else if (hash.startsWith('site-')) html = sitePage(hash.slice(5));
  else html = (PAGES[hash] || productsPage)();
  document.getElementById('v').innerHTML = html;

  // Highlight the current page in the menu
  document.getElementById('nav').innerHTML = NAV
    .map(([key, label]) => `<a href="#${key}" ${hash === key ? 'aria-current="page"' : ''}>${label}</a>`)
    .join('');
}


// ---------- Start up ----------

// Fill the "View as" dropdown with everyone
const picker = document.getElementById('who');
picker.innerHTML = DB.U.map(([id, name, role, line, , , , active]) => {
  const lineText = line !== 'All' && line !== '—' ? ' · ' + line : '';
  const leaver = active === 'N' ? ' (leaver)' : '';
  return `<option value="${id}" ${id === viewer ? 'selected' : ''}>${id} ${name} · ${role}${lineText}${leaver}</option>`;
}).join('');

// Switching person redraws the page
picker.addEventListener('change', () => {
  viewer = picker.value;
  try { localStorage.setItem('lg-basic-who', viewer); } catch (e) {}
  showPage();
});

// Switching sheet on the Raw sheets page
document.addEventListener('change', e => {
  if (e.target.id === 'sh') {
    currentSheet = e.target.value;
    showPage();
  }
});

// Clicking a link changes the # part of the URL
window.addEventListener('hashchange', () => {
  showPage();
  window.scrollTo(0, 0);
});

showPage();
