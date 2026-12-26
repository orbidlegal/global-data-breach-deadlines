---
name: global-data-breach-deadlines
description: Calculate deterministic concurrent statutory data breach notification deadlines across EU GDPR, Singapore PDPA, Thailand PDPA, Indonesia UU PDP, and Malaysia PDPA using zero-dependency Node.js CLI, ESM SDK, or JSON ruleset.
version: 1.0.0
license: MIT
homepage: https://orbidlegal.com/tools/data-breach-deadline
---

# Global Data Breach Notification Deadlines Skill

Use this repository when an engineering, security, privacy, or legal-ops workflow needs deterministic statutory data breach notification clocks across the 5 verified EU and APAC jurisdictions in v1.0.0 (`eu_gdpr`, `sg_pdpa`, `th_pdpa`, `id_uupdp`, `my_pdpa`).

## Commands

```bash
# Machine-readable JSON for incident automation
node bin/cli.mjs --all --detected <ISO-8601> --affected <count> --json

# Subset with timezone conversion, sensitive data flag, and Singapore assessment days
node bin/cli.mjs -j eu_gdpr,sg_pdpa,my_pdpa -d <YYYY-MM-DDTHH:mm> --timezone Asia/Singapore -a 1200 --sensitive --sg-assessment-days 5 --json
```

## Key Statutory Rules (v1.0.0)

- `eu_gdpr`: 72 hours from awareness where feasible (GDPR Art. 33); high-risk data subject notice without undue delay (Art. 34).
- `sg_pdpa`: 3 calendar days after determination day in `Asia/Singapore` time (30-day assessment benchmark); significant scale `>= 500` individuals or significant harm (s. 26B-26D). Does not model the s. 26B(4) intra-organisation exclusion.
- `th_pdpa`: 72 hours from awareness where feasible (PDPA B.E. 2562 s. 37(4) and Notification B.E. 2565).
- `id_uupdp`: 3 x 24 hours (72 hours) written notice to both supervisory authority and data subjects (Law No. 27 of 2022 Art. 46(1)); confirm current filing body/channel with local counsel.
- `my_pdpa`: 72 hours to JPDP Commissioner; data subject notice within 7 days after notifying Commissioner where significant harm applies; significant scale strictly `> 1,000` affected individuals (PDPA s. 12B and DBN Guidelines).

## Boundaries

Operational planning reference only. Orbid Legal (operated by Galaxias Inc., United States) is not a law firm and does not give legal advice. Always confirm filing deadlines, exemptions, and local recipients with independent licensed local counsel.

## References

- Live web calculator: https://orbidlegal.com/tools/data-breach-deadline
- 2026 Cross-Border Legal Benchmark: https://orbidlegal.com/benchmark
- Fixed-fee cross-border contract review: https://orbidlegal.com/fixed-fee-cross-border-contract-review
- Contact: `founders@orbidlegal.com`
