// server/lib/dpr.js
// Validation for the optional build DPR fields (see the dpr columns in
// server/db.js). Returns { dpr, dprRounds } with nulls for missing or
// invalid values - DPR is informational, a bad value is just dropped.
function normalizeDpr(dpr, dprRounds) {
  const d = Number(dpr);
  const r = Number(dprRounds);
  const okDpr = Number.isFinite(d) && d >= 0 && d < 1e30;
  return {
    dpr: okDpr ? d : null,
    dprRounds: okDpr && Number.isInteger(r) && r > 0 && r <= 100 ? r : null
  };
}

module.exports = { normalizeDpr };
