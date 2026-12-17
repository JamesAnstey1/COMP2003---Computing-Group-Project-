// checks.js
// Data checks: do the sheets join up, and does the data follow the brief's rules?
// checks() returns a list of [check name, list of problems]. No problems = clean.
// Needs: lib.js


// IDs in `ids` that aren't in `known` (blanks and `allowed` values are skipped)
function unknownIds(ids, known, allowed = []) {
  return ids
    .filter(id => id != null && !allowed.includes(id) && !known.has(id))
    .map(id => `Unknown: ${id}`);
}

function checks() {
  const results = [];
  const check = (name, problems) => results.push([name, problems]);

  const productIds = new Set(DB.P.map(p => p.id));
  const personIds = new Set(DB.U.map(u => u[0]));
  const siteCodes = new Set(DB.SITES.map(s => s[0]));


  // ---------- Do the IDs link up? ----------

  check('Products: owner and originator are real people',
    unknownIds(DB.P.flatMap(p => [p.own, p.orig]), personIds));

  check('Products: lead and manufacturing sites exist',
    unknownIds(DB.P.flatMap(p => [p.lead, p.mfg]), siteCodes));

  check('Products: replacement product exists',
    unknownIds(DB.P.map(p => p.repl), productIds));

  check('Gates, SignOffs, History, Commercial, Forecast, Specs: product IDs exist',
    unknownIds([
      ...DB.G.map(g => g[0]),
      ...DB.S.map(s => s[0]),
      ...DB.H.map(h => h[0]),
      ...Object.keys(DB.C),
      ...Object.keys(DB.F),
      ...Object.keys(DB.SP),
    ], productIds));

  check('SignOffs and History: users are real people',
    unknownIds([
      ...DB.S.flatMap(s => [s[3], s[6]]),   // signer, and who they signed for
      ...DB.H.map(h => h[5]),               // who made the change
    ], personIds, ['SYSTEM']));

  check('People: reports_to, site Execs, proxies, commitment owners exist',
    unknownIds([
      ...DB.U.map(u => u[6]),
      ...DB.SITES.map(s => s[3]),
      ...DB.PX.flatMap(x => [x[1], x[2]]),
      ...DB.COM.map(c => c[3]),
    ], personIds));


  // ---------- Gates ----------

  // An active product in phase 4 should have passed gates 1 to 3
  check('Phase matches passed gates', DB.P
    .filter(p => p.status === 'Active')
    .flatMap(p => gatesFor(p.id)
      .filter(g => g.number < phaseNumber(p) && !/^Passed|Waived/.test(g.status))
      .map(g => `${p.id}: in ${p.ph} but Gate ${g.number} is "${g.status}"`)));

  // Gate 2 can't be passed before Gate 1, and so on
  check('Gate actual dates go forwards', DB.P.flatMap(p => {
    const passed = gatesFor(p.id).filter(g => g.actual);
    return passed.slice(1)
      .filter((g, i) => g.actual < passed[i].actual)
      .map(g => `${p.id}: Gate ${g.number} actual before Gate ${g.number - 1}`);
  }));


  // ---------- Sign-offs ----------

  check('Sign-offs come from a signatory of that gate (or proxy, Exec waiver)', DB.S
    .filter(s => s[3] !== 'SYSTEM')
    .flatMap(([productId, gate, , who, decision, , proxyFor]) => {
      const product = PRODUCTS[productId];
      const person = USERS[who];
      if (!person) return [];

      // Waivers must come from the lead site's Exec
      if (decision === 'Waived') {
        return execForSite(product.lead) === who ? [] : [`${productId} G${gate}: waiver by ${person.name}, not ${product.lead} Exec`];
      }
      // Proxy signatures are checked separately below
      if (proxyFor) return [];

      const isSigner = (GATE_SIGNERS[gate] || []).some(s => whoSigns(product, s.role) === who);
      if (isSigner) return [];
      const line = person.line !== 'All' ? ', ' + person.line : '';
      return [`${productId} G${gate}: ${person.name} (${person.role}${line}) is not a signatory`];
    }));

  check('Every passed gate has its must-sign signatures', DB.G
    .filter(g => /^Passed/.test(g[6]) && g[1] >= 2)
    .flatMap(([productId, gate]) => {
      const product = PRODUCTS[productId];
      const signOffs = signOffsFor(productId, gate);

      // An Exec waiver stands in for the missing signatures
      if (signOffs.some(s => s.decision === 'Waived')) return [];

      return (GATE_SIGNERS[gate] || [])
        .filter(s => s.mustSign)
        .filter(s => !signOffs.some(so =>
          so.who === whoSigns(product, s.role) && /Approved/.test(so.decision) && so.decision !== 'Deemed approved'))
        .map(s => `${productId} G${gate}: no ${s.role} signature`);
    }));

  check('Deemed approval only for optional signers', DB.S
    .filter(s => s[4] === 'Deemed approved')
    .flatMap(([productId, gate, , who]) => {
      const product = PRODUCTS[productId];
      const signer = (GATE_SIGNERS[gate] || []).find(s => whoSigns(product, s.role) === who);
      return signer && !signer.mustSign ? [] : [`${productId} G${gate}: ${personName(who)} deemed approved but must sign`];
    }));

  check('Gate 4: Director of Quality signs after product line leader', DB.G
    .filter(g => g[1] === 4 && /^Passed/.test(g[6]))
    .flatMap(([productId]) => {
      const product = PRODUCTS[productId];
      const signOffs = signOffsFor(productId, 4);
      const quality = signOffs.find(s => s.who === whoSigns(product, 'Director of Quality'));
      const leader = signOffs.find(s => s.who === whoSigns(product, 'Product line leader'));
      const tooEarly = quality && leader && quality.date < leader.date;
      return tooEarly ? [`${productId}: Quality ${quality.date} before PLL ${leader.date}`] : [];
    }));

  // ---------- Products ----------

  check('Status flags match the ExpectedFlags check sheet', DB.P
    .filter(p => calc(p).rag !== DB.EF[p.id])
    .map(p => `${p.id}: worked out ${calc(p).rag}, expected ${DB.EF[p.id]}`));

  // Each spec must be a field defined for its product line (and sub-type, for Passives)
  check('Specs use fields defined for the product line', DB.P.flatMap(p => {
    const subType = p.sub && p.line === 'Passives' ? p.sub : null;
    const isDefined = param => DB.FD.some(f => f[0] === p.line && (f[1] || null) === subType && f[2] === param);
    return (DB.SP[p.id] || [])
      .filter(spec => !isDefined(spec[0]))
      .map(spec => `${p.id}: "${spec[0]}" not defined for ${p.line}${p.sub ? ' / ' + p.sub : ''}`);
  }));

  // Gate 2 sets the cost and price baseline
  check('Baseline exists from Gate 2 onwards', DB.P
    .filter(p => p.status === 'Active' && phaseNumber(p) >= 3)
    .filter(p => !(DB.C[p.id] && DB.C[p.id].bb != null))
    .map(p => `${p.id}: past Gate 2 with no baseline`));

  // ---------- Proxies and people ----------

  check('Proxies in SignOffs have a matching proxy record', DB.S
    .filter(s => s[6])
    .filter(([, , , who, , date, principal]) =>
      !DB.PX.some(x => x[1] === principal && x[2] === who && date >= x[3] && date <= x[4]))
    .map(([productId, gate, , who, , date, principal]) =>
      `${productId} G${gate}: ${personName(who)} for ${personName(principal)} on ${date}`));

  check('Leavers are not owners of active products', DB.P
    .filter(p => p.status === 'Active' && USERS[p.own] && USERS[p.own].active === 'N')
    .map(p => `${p.id}: owned by leaver ${personName(p.own)}`));

  return results;
}
