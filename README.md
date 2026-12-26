# @orbidlegal/data-breach-deadlines

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25657821.svg)](https://doi.org/10.5281/zenodo.25657821)

Zero-dependency statutory data breach notification deadline calculator, machine-readable JSON ruleset, and DevSecOps CLI for **EU GDPR** and **APAC (Singapore, Thailand, Indonesia, Malaysia)**.

Built for incident-response runbooks, security engineering teams, privacy officers, and legal-ops automation on Node.js `>=18` with **zero runtime dependencies**.

- Live web calculator: https://orbidlegal.com/tools/data-breach-deadline
- 2026 Cross-Border Legal Benchmark: https://orbidlegal.com/benchmark
- Fixed-fee cross-border contract review: https://orbidlegal.com/fixed-fee-cross-border-contract-review
- Source code and JSON ruleset: https://github.com/orbidlegal/global-data-breach-deadlines

## Scope Notice

> Operational planning reference only. Orbid Legal (operated by Galaxias Inc., United States) is not a law firm and does not give legal advice. Confirm statutory filing deadlines, exemptions, and filing channels with independent licensed local counsel.

v1.0.0 covers **5 verified EU and APAC jurisdictions**: EU GDPR, Singapore PDPA, Thailand PDPA, Indonesia UU PDP, and Malaysia PDPA. Philippine NPC and US state breach notification statutes are planned for v1.1 and welcome via pull request.

## Verified 5-Jurisdiction Clock Summary

| Jurisdiction | Statute | Regulator Clock | Data Subject Notice | Significant-Scale Threshold | Primary Authority / Source |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `eu_gdpr` | GDPR Art. 33(1), 33(2) & 34 | 72 hours from awareness (where feasible) | Without undue delay if high risk | Risk-based (no fixed count) | EU DPA / BfDI ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)) |
| `sg_pdpa` | Singapore PDPA ss. 26B, 26C & 26D; Regs. 2021 | 3 calendar days after determination day in SGT (30-day assessment benchmark) | As soon as practicable, at same time as or after PDPC notice | `>= 500` individuals or significant harm | PDPC Singapore ([PDPC Guide](https://www.pdpc.gov.sg/-/media/Files/PDPC/PDF-Files/Other-Guides/Guide-on-Managing-and-Notifying-Data-Breaches-under-the-PDPA-15-Mar-2021.pdf)) |
| `th_pdpa` | Thailand PDPA B.E. 2562 s. 37(4) & Notification B.E. 2565 | 72 hours from awareness (where feasible) | Without delay if high risk | Risk-based (no fixed count) | Office of the PDPC Thailand ([MDES Law Portal](https://mdes.go.th/law/detail/6336)) |
| `id_uupdp` | Indonesia Law No. 27 of 2022 (UU PDP) Art. 46(1) & 4(2) | 3 x 24 hours (72 hours) written notice | Within 3 x 24 hours (check Art. 50 exemptions) | Failure to protect personal data (confirm filing body locally) | Confirm filing body/channel locally ([JDIH BPK](https://peraturan.bpk.go.id/Download/224884/UU%20Nomor%2027%20Tahun%202022.pdf)) |
| `my_pdpa` | Malaysia PDPA 2010 (Act 709) s. 12B & DBN Guidelines | 72 hours from awareness | Without unnecessary delay, within 7 days after notifying Commissioner (significant harm) | `> 1,000` individuals (strictly exceeding 1,000) or significant harm | JPDP Malaysia ([DBN Guidelines PDF](https://www.pdp.gov.my/wp-content/uploads/2025/08/GP_DBN_ENG.pdf)) |

Note on Singapore PDPA: s. 26B(4) excludes specified unauthorised access, collection, use, disclosure, copying, or modification confined to a single organisation. This engine does not model that exclusion.

## Quick CLI Usage

Run directly from a local checkout or via `npx`:

```bash
# Calculate all 5 verified jurisdictions as machine-readable JSON for incident runbooks
node bin/cli.mjs --all --detected 2026-11-26T09:00:00Z --affected 750 --json

# Naive wall-clock timestamp with DST-aware IANA timezone resolution
node bin/cli.mjs \
  --jurisdictions eu_gdpr,sg_pdpa,my_pdpa \
  --detected 2026-11-26T17:00 \
  --timezone Asia/Singapore \
  --affected 1200 \
  --sensitive \
  --role processor \
  --sg-assessment-days 5

# Readable brief for Slack, PagerDuty, or Jira incident tickets
node bin/cli.mjs -j eu_gdpr,sg_pdpa,th_pdpa,id_uupdp,my_pdpa -d 2026-11-26T09:00:00Z -a 1500
```

CLI flags:

- `-j, --jurisdictions <list>`: Comma-separated IDs (`eu_gdpr,sg_pdpa,th_pdpa,id_uupdp,my_pdpa`)
- `--all`: Calculate all 5 verified EU/APAC jurisdictions (default)
- `-d, --detected <iso>`: ISO-8601 awareness/detection timestamp (defaults to current time)
- `--timezone <iana>`: IANA timezone for naive wall-clock `--detected` timestamps (default: `UTC`)
- `-a, --affected <count|band>`: Exact integer count (e.g. `500`, `1001`) or band (`under_500`, `500_to_1000`, `over_1000`, `500_plus`)
- `--sensitive`: Flag incident as involving sensitive data / significant harm
- `--role <role>`: `controller` or `processor` (default: `controller`)
- `--sg-assessment-days <0-30>`: Singapore PDPA assessment period in calendar days (default: `0`)
- `--json`: Emit JSON output for CI, SOAR, and runbook automation

## SDK Usage (ESM & TypeScript)

```js
import {
  DEADLINE_RULESET,
  computeDataBreachDeadlines,
  buildDataBreachBriefText,
  zonedLocalDateTimeToIso,
} from "@orbidlegal/data-breach-deadlines";

const awarenessIso = zonedLocalDateTimeToIso("2026-11-26T17:00", "Asia/Singapore");

const result = computeDataBreachDeadlines({
  awarenessIso,
  jurisdictions: ["eu_gdpr", "sg_pdpa", "th_pdpa", "id_uupdp", "my_pdpa"],
  affectedCount: 1000, // SG >= 500 -> true; MY > 1,000 -> false (for general data)
  dataSensitivity: "general",
  role: "controller",
  sgAssessmentDays: 5,
});

console.log(result.earliestJurisdiction, result.earliestDeadlineIsoUtc);
console.log(buildDataBreachBriefText({ affectedCount: 1000 }, result));
console.log(DEADLINE_RULESET.jurisdictions.length); // 5
```

Full TypeScript declarations ship in `src/index.d.ts`, and the standalone machine-readable ruleset lives at `data/deadlines.json` (exported as `@orbidlegal/data-breach-deadlines/data/deadlines.json`).

## Testing

```bash
npm test
```

Runs `node --test test/*.test.mjs` with zero external packages across Node.js 18, 20, and 22.

## Contributing (v1.1 Roadmap)

PRs adding verified primary-source statutory rules for additional jurisdictions (starting with Philippines NPC Circular 16-03 and US state breach notification statutes) are welcome. Every jurisdiction PR must link directly to the primary statutory text or official regulator guideline and include boundary unit tests.

## License

MIT License. Copyright (c) 2026 Galaxias Inc. (Orbid Legal).

Contact: `founders@orbidlegal.com`
