#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  AFFECTED_COUNT_BANDS,
  BREACH_JURISDICTIONS,
  buildDataBreachBriefText,
  computeDataBreachDeadlines,
  normalizeAwarenessIso,
  zonedLocalDateTimeToIso,
} from "../src/index.mjs";

const PKG = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

function printHelp() {
  console.log(`breach-deadlines v${PKG.version}
Zero-dependency statutory data breach notification deadline calculator
for EU GDPR and APAC (SG, TH, ID, MY).

USAGE:
  breach-deadlines [options]

OPTIONS:
  -j, --jurisdictions <list>   Comma-separated IDs: ${BREACH_JURISDICTIONS.join(",")}
      --all                    Calculate all 5 verified EU/APAC jurisdictions (default)
  -d, --detected <iso>         ISO-8601 awareness/detection timestamp (defaults to now)
      --timezone <iana>        IANA timezone for naive wall-clock --detected values (default: UTC)
  -a, --affected <count|band>  Affected individuals count (e.g. 750) or band:
                               ${AFFECTED_COUNT_BANDS.join(", ")} (default: 500_plus)
      --sensitive              Mark breach as involving sensitive data / significant harm
      --role <role>            controller | processor (default: controller)
      --sg-assessment-days <n> Singapore PDPA assessment days from awareness, 0-30 (default: 0)
      --json                   Emit machine-readable JSON for incident runbooks & CI
  -v, --version                Print version
  -h, --help                   Show this help

EXAMPLES:
  breach-deadlines --all --detected 2026-11-26T09:00:00Z --affected 750 --json
  breach-deadlines -j eu_gdpr,sg_pdpa,my_pdpa -d 2026-11-26T17:00 --timezone Asia/Singapore -a 1200 --sensitive
  breach-deadlines -j sg_pdpa,id_uupdp -a 200 --role processor --sg-assessment-days 5

SCOPE NOTICE:
  Operational planning reference only. Orbid Legal (operated by Galaxias Inc.,
  United States) is not a law firm and does not give legal advice.
  Web calculator: https://orbidlegal.com/tools/data-breach-deadline`);
}

function parseArgs(argv) {
  const opts = {
    jurisdictions: [...BREACH_JURISDICTIONS],
    detected: undefined,
    timezone: "UTC",
    affected: undefined,
    sensitive: false,
    role: "controller",
    sgAssessmentDays: 0,
    json: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "-v" || arg === "--version") {
      opts.version = true;
    } else if (arg === "--all") {
      opts.jurisdictions = [...BREACH_JURISDICTIONS];
    } else if (arg === "--sensitive") {
      opts.sensitive = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "-j" || arg === "--jurisdictions") {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} requires a comma-separated list of jurisdiction IDs.`);
      const parsed = value
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const invalid = parsed.filter((id) => !BREACH_JURISDICTIONS.includes(id));
      if (invalid.length > 0) {
        throw new Error(
          `Unknown jurisdiction(s): ${invalid.join(", ")}. Valid IDs: ${BREACH_JURISDICTIONS.join(", ")}.`,
        );
      }
      if (parsed.length === 0) {
        throw new Error(`${arg} must include at least one valid jurisdiction ID.`);
      }
      opts.jurisdictions = parsed;
    } else if (arg === "-d" || arg === "--detected") {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} requires an ISO-8601 timestamp.`);
      opts.detected = value;
    } else if (arg === "--timezone") {
      const value = argv[++i];
      if (!value) throw new Error("--timezone requires an IANA timezone name.");
      opts.timezone = value;
    } else if (arg === "-a" || arg === "--affected") {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} requires a count or band.`);
      opts.affected = value;
    } else if (arg === "--role") {
      const value = argv[++i];
      if (value !== "controller" && value !== "processor") {
        throw new Error("--role must be 'controller' or 'processor'.");
      }
      opts.role = value;
    } else if (arg === "--sg-assessment-days") {
      const value = argv[++i];
      const num = Number(value);
      if (!Number.isFinite(num) || num < 0 || num > 30) {
        throw new Error("--sg-assessment-days must be a number between 0 and 30.");
      }
      opts.sgAssessmentDays = num;
    } else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        argv.splice(i, 1, arg.slice(0, eq), arg.slice(eq + 1));
        i -= 1;
      } else {
        throw new Error(`Unknown flag: ${arg}. Run with --help for usage.`);
      }
    } else {
      throw new Error(`Unexpected argument: ${arg}. Run with --help for usage.`);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printHelp();
    return;
  }
  if (opts.version) {
    console.log(PKG.version);
    return;
  }

  let awarenessIso;
  if (opts.detected) {
    const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(opts.detected.trim());
    awarenessIso = hasOffset
      ? normalizeAwarenessIso(opts.detected)
      : zonedLocalDateTimeToIso(opts.detected, opts.timezone);
    if (Number.isNaN(new Date(awarenessIso).getTime())) {
      throw new Error(`Invalid --detected timestamp: ${opts.detected}`);
    }
  } else {
    awarenessIso = new Date().toISOString();
  }

  const input = {
    awarenessIso,
    jurisdictions: opts.jurisdictions,
    dataSensitivity: opts.sensitive ? "sensitive" : "general",
    role: opts.role,
    sgAssessmentDays: opts.sgAssessmentDays,
  };

  if (opts.affected !== undefined) {
    if (AFFECTED_COUNT_BANDS.includes(opts.affected)) {
      input.affectedCountBand = opts.affected;
    } else {
      const count = Number(opts.affected.replace(/,/g, ""));
      if (!Number.isFinite(count) || count < 0 || !Number.isInteger(count)) {
        throw new Error(
          `Invalid --affected value: ${opts.affected}. Provide a non-negative integer or one of: ${AFFECTED_COUNT_BANDS.join(", ")}.`,
        );
      }
      input.affectedCount = count;
    }
  } else {
    input.affectedCountBand = "500_plus";
  }

  const output = computeDataBreachDeadlines(input);

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          tool: PKG.name,
          version: PKG.version,
          input,
          ...output,
          disclaimer:
            "Operational planning reference only. Orbid Legal (operated by Galaxias Inc., United States) is not a law firm and does not give legal advice.",
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log(buildDataBreachBriefText(input, output));
}

try {
  main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
