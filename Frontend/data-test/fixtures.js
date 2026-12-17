// Test expectations from the sample spreadsheets (ExpectedFlags, PermissionTests). Do not edit by hand.
const FIXTURES = {
 "EF": {
  "LG-0001": "Green",
  "LG-0002": "Green",
  "LG-0003": "Green",
  "LG-0004": "Green",
  "LG-0005": "Green",
  "LG-0006": "Amber",
  "LG-0007": "Red",
  "LG-0008": "Amber",
  "LG-0009": "n/a",
  "LG-0010": "Green",
  "LG-0011": "Red",
  "LG-0012": "Green",
  "LG-0013": "Red",
  "LG-0014": "Amber",
  "LG-0015": "Amber",
  "LG-0016": "Green",
  "LG-0017": "Red",
  "LG-0018": "Green",
  "LG-0019": "n/a",
  "LG-0020": "n/a",
  "LG-0021": "n/a",
  "LG-0022": "n/a",
  "LG-0023": "n/a",
  "LG-0024": "n/a",
  "LG-0025": "n/a"
 },
 "PT": [
  [
   "T01",
   "U11 James Holt (Engineer, Amplifiers)",
   "View LG-0011 (Passives filter)",
   "Denied",
   "Engineers see their own line only"
  ],
  [
   "T02",
   "U11 James Holt (Engineer, Amplifiers)",
   "View BoM cost of LG-0013",
   "Hidden",
   "Engineers never see commercial values"
  ],
  [
   "T03",
   "U11 James Holt (Engineer, Amplifiers)",
   "Receives alert when LG-0013 price changes",
   "Alert without figures",
   "States what changed and who changed it"
  ],
  [
   "T04",
   "U09 Mark Davies (Project manager, Amplifiers)",
   "View BoM cost of LG-0013",
   "Allowed",
   null
  ],
  [
   "T05",
   "U12 Kevin Brooks (Engineer, Amplifiers, US)",
   "View LG-0004",
   "Allowed",
   "Same line, different site"
  ],
  [
   "T06",
   "U01 Shana Bodge (Admin)",
   "View LG-0001",
   "Allowed",
   "Admin has full access; viewing is logged"
  ],
  [
   "T07",
   "U16 Ben Carter (Employee)",
   "View status of LG-0020 (he submitted it)",
   "Allowed, status only",
   "No commercial data"
  ],
  [
   "T08",
   "U15 Olivia Grant (Employee)",
   "View LG-0020 (submitted by someone else)",
   "Denied",
   null
  ],
  [
   "T09",
   "U06 Tom Ellery (Director of Quality)",
   "Sign Gate 4 of LG-0008 before the product line leader",
   "Blocked",
   "Quality signs after the product line leader"
  ],
  [
   "T10",
   "U02 Helen Marsh, as proxy for U05",
   "Sign Gate 3 of LG-0014 on 2026-12-15",
   "Allowed, recorded as proxy",
   "Inside PX01"
  ],
  [
   "T11",
   "U09 Mark Davies, as proxy for U07",
   "Sign Gate 4 of LG-0008 on 2027-01-06",
   "Allowed, recorded as proxy",
   "Inside PX03"
  ],
  [
   "T12",
   "U09 Mark Davies, as proxy for U07",
   "Sign Gate 4 of LG-0008 on 2027-01-11",
   "Blocked",
   "Outside PX03 date range"
  ],
  [
   "T13",
   "U09 Mark Davies, as proxy for U07",
   "Sign Gate 2 of any product",
   "Blocked",
   "Gate 2 not covered; one person cannot give two signatures on one gate"
  ],
  [
   "T14",
   "U03 Daniel Ortiz (Exec, US)",
   "Waive a gate on LG-0013 (lead site UK)",
   "Blocked",
   "Only the lead site's Exec (U02)"
  ],
  [
   "T15",
   "U02 Helen Marsh (Exec, UK)",
   "Waive a gate on LG-0013",
   "Allowed",
   "Reason and password or 2FA required"
  ],
  [
   "T16",
   "U19 Peter Lowe (leaver)",
   "Log in",
   "Blocked",
   "Name still shown in history"
  ],
  [
   "T17",
   "U05 Priya Nair (Director of Engineering)",
   "No response to Gate 3 of LG-0014 for 5 working days",
   "Deemed approved, no response",
   "Optional signatory"
  ],
  [
   "T18",
   "U06 Tom Ellery (Director of Quality)",
   "No response to Gate 4 for 5 working days",
   "Not deemed approved; escalates daily to lead site Exec",
   "Required signatory"
  ],
  [
   "T19",
   "U01 Shana Bodge (Admin)",
   "Sign Gate 3 of LG-0014 to clear a stuck approval",
   "Allowed, flagged as admin action",
   "Reason required; the one-person-one-signature rule still applies"
  ],
  [
   "T20",
   "U15 Olivia Grant (Employee)",
   "Enter a selling price when submitting a customer request",
   "Field not shown",
   "No financial data at submission"
  ]
 ]
};
