// permissions.js
// Who can see and sign what, using the rules in dataset 2
// (Roles, Permissions, GateSignatories, Proxies).
// In the real app these checks must run on the server.
// Needs: lib.js


// ---------- Seeing products ----------

// Roles that see every product line
const SEES_ALL_LINES = ['Director of Engineering', 'Director of Quality', 'Exec', 'Senior management', 'Admin'];

// Roles that only see their own product line
const SEES_OWN_LINE = ['Engineer', 'Project manager', 'Product line leader'];

// Can this person open this product, and see its money figures?
// Returns { view, commercial, statusOnly, why }
function access(userId, product) {
  const user = USERS[userId];

  // Leavers can't log in at all
  if (!user || user.active !== 'Y') {
    return { view: false, why: 'Account deactivated: cannot log in' };
  }

  if (SEES_ALL_LINES.includes(user.role)) {
    const why = user.role === 'Admin' ? 'Admin: full access (logged, flagged)' : `${user.role}: all product lines`;
    return { view: true, commercial: true, why };
  }

  if (SEES_OWN_LINE.includes(user.role)) {
    if (product.line !== user.line) {
      return { view: false, why: `${user.role}: own line only (${user.line})` };
    }
    // Engineers never see prices or costs
    const isEngineer = user.role === 'Engineer';
    const why = `${user.role}, own line${isEngineer ? ', never commercial values' : ''}`;
    return { view: true, commercial: !isEngineer, why };
  }

  // Everyone else is an Employee: only ideas they submitted, status only
  if (product.orig === userId) {
    return { view: true, commercial: false, statusOnly: true, why: 'Employee: own submission, status only' };
  }
  return { view: false, why: 'Employee: own submissions only' };
}


// ---------- Signing gates ----------

// At Gate 4 the Director of Quality signs after the product line leader
function breaksGate4Order(gate, role, rolesSignedSoFar) {
  return gate === 4 && role === 'Director of Quality' && !rolesSignedSoFar.includes('Product line leader');
}

// Can this person sign this gate in their own right?
function canSign(userId, product, gate, rolesSignedSoFar = []) {
  const user = USERS[userId];
  if (!user || user.active !== 'Y') return 'Blocked';

  // Which signing roles does this person fill on this gate?
  const myRoles = (GATE_SIGNERS[gate] || []).filter(s => whoSigns(product, s.role) === userId);

  // Not a signer: only an admin can step in, and it gets flagged
  if (myRoles.length === 0) {
    return user.role === 'Admin' ? 'Allowed, flagged as admin action' : 'Blocked';
  }

  // One person never gives two signatures on the same gate
  if (myRoles.length > 1) return 'Blocked';

  if (breaksGate4Order(gate, myRoles[0].role, rolesSignedSoFar)) return 'Blocked';
  return 'Allowed';
}

// Can this person sign for someone else (as their proxy) on this date?
function canSignAsProxy(proxyId, principalId, product, gate, date, rolesSignedSoFar = []) {
  // There must be a proxy record linking the two people...
  const proxy = DB.PX.find(x => x[1] === principalId && x[2] === proxyId);
  if (!proxy) return 'Blocked';

  // ...that covers this gate and this date
  const [, , , validFrom, validTo] = proxy;
  if (!gatesCovered(proxy).includes(gate)) return 'Blocked';
  if (date < validFrom || date > validTo) return 'Blocked';

  const signers = GATE_SIGNERS[gate] || [];

  // A proxy can't sign a gate they already sign themselves
  if (signers.some(s => whoSigns(product, s.role) === proxyId)) return 'Blocked';

  // The person they stand in for must be a signer of this gate
  const theirRole = signers.find(s => whoSigns(product, s.role) === principalId);
  if (!theirRole) return 'Blocked';

  if (breaksGate4Order(gate, theirRole.role, rolesSignedSoFar)) return 'Blocked';
  return 'Allowed, recorded as proxy';
}

// What happens if a signer doesn't respond for 5 working days?
function ifNoResponse(gate, role) {
  const signer = (GATE_SIGNERS[gate] || []).find(s => s.role === role);
  if (!signer) return 'n/a';
  return signer.mustSign
    ? 'Not deemed approved; escalates daily to lead site Exec'
    : 'Deemed approved, no response';
}

// Only the Exec for the product's lead site can waive a gate (or an admin)
function canWaive(userId, product) {
  const user = USERS[userId];
  if (user.role === 'Admin') return 'Allowed, flagged as admin action';
  return user.role === 'Exec' && execForSite(product.lead) === userId ? 'Allowed' : 'Blocked';
}


// ---------- The 20 permission tests ----------
// One per row of the PermissionTests sheet. Each returns what our rules give,
// which the Permission tests page compares with the expected result.

const TESTS = {
  T01: () => (access('U11', PRODUCTS['LG-0011']).view ? 'Allowed' : 'Denied'),
  T02: () => (access('U11', PRODUCTS['LG-0013']).commercial ? 'Allowed' : 'Hidden'),
  T03: () => {
    const a = access('U11', PRODUCTS['LG-0013']);
    if (!a.view) return 'No alert';
    return a.commercial ? 'Alert with figures' : 'Alert without figures';
  },
  T04: () => (access('U09', PRODUCTS['LG-0013']).commercial ? 'Allowed' : 'Hidden'),
  T05: () => (access('U12', PRODUCTS['LG-0004']).view ? 'Allowed' : 'Denied'),
  T06: () => (access('U01', PRODUCTS['LG-0001']).view ? 'Allowed' : 'Denied'),
  T07: () => {
    const a = access('U16', PRODUCTS['LG-0020']);
    if (!a.view) return 'Denied';
    return a.statusOnly ? 'Allowed, status only' : 'Allowed';
  },
  T08: () => (access('U15', PRODUCTS['LG-0020']).view ? 'Allowed' : 'Denied'),
  T09: () => canSign('U06', PRODUCTS['LG-0008'], 4),
  T10: () => canSignAsProxy('U02', 'U05', PRODUCTS['LG-0014'], 3, '2026-12-15'),
  T11: () => canSignAsProxy('U09', 'U07', PRODUCTS['LG-0008'], 4, '2027-01-06'),
  T12: () => canSignAsProxy('U09', 'U07', PRODUCTS['LG-0008'], 4, '2027-01-11'),
  T13: () => canSignAsProxy('U09', 'U07', PRODUCTS['LG-0020'], 2, '2027-01-06'),
  T14: () => canWaive('U03', PRODUCTS['LG-0013']),
  T15: () => canWaive('U02', PRODUCTS['LG-0013']),
  T16: () => (USERS.U19.active === 'Y' ? 'Allowed' : 'Blocked'),
  T17: () => ifNoResponse(3, 'Director of Engineering'),
  T18: () => ifNoResponse(4, 'Director of Quality'),
  T19: () => canSign('U01', PRODUCTS['LG-0014'], 3),
  T20: () => (['Employee', 'Engineer'].includes(USERS.U15.role) ? 'Field not shown' : 'Field shown'),
};
