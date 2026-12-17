// Loads everything from the LaunchGate backend (FastAPI) and converts it into the same
// DB shape that lib.js, permissions.js, checks.js and app.js use.
//
// Where the API is. Defaults to the uni server (needs the uni VPN).
// To use another one, add ?api=... to the page URL, e.g. ?api=http://localhost:8000
const API_BASE = new URLSearchParams(location.search).get('api') || 'http://10.244.135.57:8000';

// Test expectations aren't app data, so the API doesn't serve them.
// They come from fixtures.js, or from /permission-tests if that endpoint is added.
const OPTIONAL = ['permission-tests'];

const ENDPOINTS = ['products', 'users', 'sites', 'roles', 'permissions', 'gate-signatories',
  'escalation-rules', 'proxies', 'holiday-calendars', 'commitments', 'gates', 'sign-offs',
  'phase-history', 'commercial', 'forecasts', 'specs', 'field-definitions', 'lookups', 'thresholds',
  ...OPTIONAL];

const ROLE_COLS = ['Employee', 'Engineer', 'Project manager', 'Product line leader',
  'Director of Engineering', 'Director of Quality', 'Exec', 'Senior management', 'Admin'];
const ALL_LINES = ['Director of Engineering', 'Director of Quality', 'Exec', 'Senior management'];

const yn = b => (b ? 'Y' : 'N');
// Specs store target/measured as text; turn "6000" back into 6000 but leave "Flange" alone.
const num = v => (v != null && /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : v);
const groupBy = (rows, key, map) => rows.reduce((o, r) => ((o[r[key]] = o[r[key]] || []).push(map(r)), o), {});

async function getJSON(path) {
  const res = await fetch(`${API_BASE}/${path}`);
  if (!res.ok) {
    if (OPTIONAL.includes(path)) return null;
    throw new Error(`GET /${path} returned ${res.status}`);
  }
  return res.json();
}

function toDB(r) {
  return {
    P: r.products.map(p => ({
      id: p.product_id, pn: p.part_number, name: p.name, desc: p.description,
      line: p.product_line, sub: p.sub_type, src: p.source, orig: p.originator_id, own: p.owner_id,
      seg: p.market_segment, cust: p.target_customer, lead: p.lead_site, mfg: p.manufacturing_site,
      status: p.status, ph: p.current_phase, prio: p.funnel_priority, init: p.date_initiated,
      rel: p.planned_release_date, rp: yn(p.risk_new_process), rs: yn(p.risk_new_supplier),
      rt: yn(p.risk_new_technology), rm: yn(p.risk_new_market), cur: p.currency,
      eol: p.eol_notice_date, ltb: p.last_time_buy_date, ls: p.last_shipment_date,
      repl: p.replacement_product_id,
    })),
    G: r.gates.map(g => [g.product_id, g.gate, g.original_baseline_date, g.baseline_date,
      g.forecast_date, g.actual_date, g.gate_status]),
    S: r['sign-offs'].map(s => [s.product_id, s.gate, s.attempt, s.signatory_id, s.decision,
      s.date, s.proxy_for_id, s.comment]),
    H: r['phase-history'].map(h => [h.product_id, h.date, h.event, h.from_phase, h.to_phase,
      h.by_user_id, h.reason]),
    C: Object.fromEntries(r.commercial.map(c => [c.product_id, {
      cur: c.currency, bb: c.bom_cost_baseline, bc: c.bom_cost_current,
      pb: c.selling_price_baseline, pc: c.selling_price_current, nre: c.nre,
      drv: (c.cost_drivers_json || []).map(d => [d.name, d.cost]),
    }])),
    F: groupBy(r.forecasts, 'product_id', f => [f.year, f.forecast_volume, f.forecast_price]),
    SP: groupBy(r.specs, 'product_id', s => [s.parameter, s.unit, num(s.target), num(s.measured), s.measured_at_gate]),
    FD: r['field-definitions'].map(f => [f.product_line, f.sub_type, f.parameter, f.unit,
      f.data_type, f.allowed_values, yn(f.required_at_gate1)]),
    // product_line is NULL in the API for "All"; employees have no line.
    U: r.users.map(u => [u.user_id, u.name, u.role,
      u.product_line || (ALL_LINES.includes(u.role) ? 'All' : '—'), u.site, u.job_title,
      u.reports_to_id, yn(u.active), u.email, yn(u.mfa_enrolled), u.notes]),
    T: Object.fromEntries(r.thresholds.map(t => [t.setting, t.value_json])),
    TN: Object.fromEntries(r.thresholds.map(t => [t.setting, t.note])),
    L: groupBy(r.lookups, 'list', l => [l.value, l.note]),
    SITES: r.sites.map(s => [s.site_code, s.site_name, s.site_type, s.exec_user_id, s.time_zone, s.notes]),
    ROLES: r.roles.map(x => [x.role, x.what_they_do, x.data_scope]),
    PERM: r.permissions.map(x => [x.action, ...ROLE_COLS.map(c => x.role_matrix_json[c]), x.notes]),
    GS: r['gate-signatories'].map(g => [g.gate, g.transition, g.signatory_role, g.resolves_to,
      g.signatory_role === 'System' ? 'n/a' : yn(g.must_sign),
      g.signing_order || 'n/a', g.deemed_approved_after_working_days, g.notes]),
    ESC: r['escalation-rules'].map(e => [e.event, e.who_is_told, e.when, e.notes]),
    PX: r.proxies.map(x => [x.proxy_id, x.principal_id, x.proxy_user_id, x.valid_from, x.valid_to,
      x.gates_covered, x.reason]),
    HOL: r['holiday-calendars'].map(h => [h.site_code, h.date, h.name, h.type]),
    COM: r.commitments.map(c => [c.product_line, c.year, c.products_into_volume_production,
      c.set_by_id, c.set_date, c.status]),
    PT: r['permission-tests']
      ? r['permission-tests'].map(t => [t.test_id, t.user, t.action, t.expected_result, t.why])
      : FIXTURES.PT,
    EF: FIXTURES.EF,
  };
}

async function loadDB() {
  const results = await Promise.all(ENDPOINTS.map(getJSON));
  return toDB(Object.fromEntries(ENDPOINTS.map((e, i) => [e, results[i]])));
}

// Load the data, then the rest of the page's scripts in order.
(async () => {
  const status = document.getElementById('v');
  status.innerHTML = `<p>Loading from <code>${API_BASE}</code>…</p>`;
  try {
    window.DB = await loadDB();
  } catch (err) {
    status.innerHTML = `<div class="box"><b>Couldn't load from the API at <code>${API_BASE}</code>.</b><br>${
      String(err.message).replace(/[<>&]/g, '')}<br>Are you on the uni VPN, and is the backend running? ` +
      `To use another address, add <code>?api=http://host:port</code> to this page's URL.</div>`;
    return;
  }
  document.getElementById('src').textContent = `Data: live from ${API_BASE}`;
  for (const f of ['lib.js', 'permissions.js', 'checks.js', 'app.js']) {
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = f; s.onload = ok; s.onerror = () => fail(new Error(`Couldn't load ${f}`));
      document.body.appendChild(s);
    });
  }
})();
