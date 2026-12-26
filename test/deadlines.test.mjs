import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  BREACH_JURISDICTIONS,
  DEADLINE_RULESET,
  affectedCountToBand,
  buildDataBreachBriefText,
  computeDataBreachDeadlines,
  getJurisdictionRule,
  normalizeAwarenessIso,
  zonedLocalDateTimeToIso,
} from "../src/index.mjs";

const CLI_PATH = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));

function runCli(args) {
  return execFileSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("Tool 1: Data Breach Notification Deadline Calculator", () => {
  it("converts wall-clock timestamps accurately across IANA timezones including DST", () => {
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T17:00", "Asia/Shanghai"),
      "2026-11-26T09:00:00.000Z",
    );
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T17:00", "Asia/Taipei"),
      "2026-11-26T09:00:00.000Z",
    );
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T16:00", "Asia/Bangkok"),
      "2026-11-26T09:00:00.000Z",
    );
    // Europe/Berlin winter CET (UTC+1) vs summer CEST (UTC+2)
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T10:00", "Europe/Berlin"),
      "2026-11-26T09:00:00.000Z",
    );
    assert.equal(
      zonedLocalDateTimeToIso("2026-07-15T11:00", "Europe/Berlin"),
      "2026-07-15T09:00:00.000Z",
    );
    // America/Los_Angeles winter PST (UTC-8)
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T01:00", "America/Los_Angeles"),
      "2026-11-26T09:00:00.000Z",
    );
    assert.equal(
      zonedLocalDateTimeToIso("2026-11-26T09:00", "UTC"),
      "2026-11-26T09:00:00.000Z",
    );
  });

  it("computes exact 72h clocks for EU GDPR, Thailand PDPA, Indonesia UU PDP, Malaysia PDPA, and 3-day post-determination for Singapore PDPA", () => {
    const out = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T09:00:00Z",
      jurisdictions: ["eu_gdpr", "sg_pdpa", "th_pdpa", "id_uupdp", "my_pdpa"],
      affectedCountBand: "500_plus",
      dataSensitivity: "sensitive",
      role: "controller",
      sgAssessmentDays: 5,
    });

    assert.equal(out.items.length, 5);
    assert.equal(out.notifiableCount, 5);

    const eu = out.items.find((i) => i.jurisdiction === "eu_gdpr");
    const th = out.items.find((i) => i.jurisdiction === "th_pdpa");
    const id = out.items.find((i) => i.jurisdiction === "id_uupdp");
    const my = out.items.find((i) => i.jurisdiction === "my_pdpa");
    const sg = out.items.find((i) => i.jurisdiction === "sg_pdpa");

    assert.equal(eu.deadlineIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(th.deadlineIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(id.deadlineIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(id.notifyIndividualsLikely, true);
    assert.equal(id.individualNoticePlanningIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(my.deadlineIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(my.notifyIndividualsLikely, true);
    // Malaysia DBN Guidelines: data subject notice within 7 days after notifying Commissioner
    assert.equal(my.individualNoticePlanningIsoUtc, "2026-12-06T09:00:00.000Z");

    // A determination on Dec 1 in Singapore is due by the end of Dec 4 there.
    assert.equal(sg.deadlineIsoUtc, "2026-12-04T15:59:59.999Z");
    assert.equal(sg.hoursFromAwareness, 199);
    assert.equal(sg.assessmentCapIsoUtc, "2026-12-26T09:00:00.000Z");
    assert.equal(sg.isNotifiableLikely, true);
  });

  it("uses different significant-scale thresholds for Singapore and Malaysia", () => {
    for (const [affectedCountBand, sg, my] of [
      ["under_500", false, false],
      ["500_to_1000", true, false],
      ["over_1000", true, true],
      ["500_plus", true, false],
    ]) {
      const { items } = computeDataBreachDeadlines({
        awarenessIso: "2026-11-26T17:00:00Z",
        jurisdictions: ["sg_pdpa", "my_pdpa"],
        affectedCountBand,
        dataSensitivity: "general",
        role: "controller",
      });
      const singapore = items.find((item) => item.jurisdiction === "sg_pdpa");
      const malaysia = items.find((item) => item.jurisdiction === "my_pdpa");
      assert.equal(singapore.isNotifiableLikely, sg, affectedCountBand);
      assert.equal(malaysia.isNotifiableLikely, my, affectedCountBand);
      assert.equal(singapore.deadlineIsoUtc, "2026-11-30T15:59:59.999Z");
    }
  });

  it("handles Singapore PDPA <500 general-data threshold and processor duties", () => {
    const out = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T10:00:00Z",
      jurisdictions: ["sg_pdpa", "id_uupdp"],
      affectedCountBand: "under_500",
      dataSensitivity: "general",
      role: "processor",
      sgAssessmentDays: 0,
    });

    const sg = out.items.find((i) => i.jurisdiction === "sg_pdpa");
    assert.equal(sg.isNotifiableLikely, false);
    assert.equal(sg.processorDutyApplies, true);

    const id = out.items.find((i) => i.jurisdiction === "id_uupdp");
    assert.equal(id.notifyIndividualsLikely, true);

    const brief = buildDataBreachBriefText(
      {
        awarenessIso: "2026-11-26T10:00:00Z",
        jurisdictions: ["sg_pdpa", "id_uupdp"],
        affectedCountBand: "under_500",
        dataSensitivity: "general",
        role: "processor",
      },
      out,
    );
    assert.ok(brief.includes("https://orbidlegal.com/tools/data-breach-deadline"));
    assert.ok(brief.includes("https://orbidlegal.com/fixed-fee-cross-border-contract-review"));
    assert.ok(brief.includes("PDPC Singapore"));
    assert.ok(brief.includes("not a law firm"));
  });

  it("normalizes browser datetime-local inputs with or without seconds and timezone offsets", () => {
    assert.equal(normalizeAwarenessIso("2026-11-26T09:00"), "2026-11-26T09:00:00Z");
    assert.equal(normalizeAwarenessIso("2026-11-26T09:00:30"), "2026-11-26T09:00:30Z");
    assert.equal(normalizeAwarenessIso("2026-11-26T09:00:30.250"), "2026-11-26T09:00:30.250Z");
    assert.equal(normalizeAwarenessIso("2026-11-26T09:00:00+08:00"), "2026-11-26T09:00:00+08:00");
    assert.equal(normalizeAwarenessIso("2026-11-26T09:00:00Z"), "2026-11-26T09:00:00Z");

    const withSeconds = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T09:00:30",
      jurisdictions: ["eu_gdpr"],
      affectedCountBand: "500_plus",
      dataSensitivity: "sensitive",
      role: "controller",
    });
    assert.equal(withSeconds.items[0].deadlineIsoUtc, "2026-11-29T09:00:30.000Z");
  });
});

describe("Numeric threshold boundaries and ruleset integrity", () => {
  it("maps exact boundary counts for SG (>= 500) and MY (> 1,000)", () => {
    assert.equal(affectedCountToBand(0), "under_500");
    assert.equal(affectedCountToBand(499), "under_500");
    assert.equal(affectedCountToBand(500), "500_to_1000");
    assert.equal(affectedCountToBand(1000), "500_to_1000");
    assert.equal(affectedCountToBand(1001), "over_1000");

    assert.throws(() => affectedCountToBand(-1), RangeError);
    assert.throws(() => affectedCountToBand(Number.NaN), RangeError);

    const at500 = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T09:00:00Z",
      jurisdictions: ["sg_pdpa", "my_pdpa"],
      affectedCount: 500,
      dataSensitivity: "general",
    });
    assert.equal(at500.items.find((i) => i.jurisdiction === "sg_pdpa").isNotifiableLikely, true);
    assert.equal(at500.items.find((i) => i.jurisdiction === "my_pdpa").isNotifiableLikely, false);

    const at1000 = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T09:00:00Z",
      jurisdictions: ["sg_pdpa", "my_pdpa"],
      affectedCount: 1000,
      dataSensitivity: "general",
    });
    assert.equal(at1000.items.find((i) => i.jurisdiction === "sg_pdpa").isNotifiableLikely, true);
    assert.equal(at1000.items.find((i) => i.jurisdiction === "my_pdpa").isNotifiableLikely, false);

    const at1001 = computeDataBreachDeadlines({
      awarenessIso: "2026-11-26T09:00:00Z",
      jurisdictions: ["sg_pdpa", "my_pdpa"],
      affectedCount: 1001,
      dataSensitivity: "general",
    });
    assert.equal(at1001.items.find((i) => i.jurisdiction === "sg_pdpa").isNotifiableLikely, true);
    assert.equal(at1001.items.find((i) => i.jurisdiction === "my_pdpa").isNotifiableLikely, true);
  });

  it("exposes complete machine-readable rules for all 5 verified EU/APAC jurisdictions", () => {
    assert.equal(DEADLINE_RULESET.jurisdictions.length, 5);
    assert.deepEqual(
      DEADLINE_RULESET.jurisdictions.map((j) => j.id),
      [...BREACH_JURISDICTIONS],
    );
    for (const id of BREACH_JURISDICTIONS) {
      const rule = getJurisdictionRule(id);
      assert.ok(rule, `missing rule for ${id}`);
      assert.ok(rule.statute.length > 0);
      assert.ok(rule.authority.length > 0);
      assert.ok(rule.deadlineRule.length > 0);
      assert.ok(rule.individualNoticeRule.length > 0);
      assert.ok(rule.sourceUrl.startsWith("https://"));
    }
    assert.equal(getJurisdictionRule("unknown_xx"), null);
  });
});

describe("DevSecOps CLI (bin/cli.mjs)", () => {
  it("emits valid JSON output with --all, --detected, --affected, and --json", () => {
    const raw = runCli([
      "--all",
      "--detected",
      "2026-11-26T09:00:00Z",
      "--affected",
      "750",
      "--json",
    ]);
    const parsed = JSON.parse(raw);
    assert.equal(parsed.tool, "@orbidlegal/data-breach-deadlines");
    assert.equal(parsed.version, "1.0.0");
    assert.equal(parsed.items.length, 5);
    assert.equal(parsed.affectedCountBand, "500_to_1000");
    assert.equal(parsed.notifiableCount, 4); // MY > 1,000 not met for general data at 750
    assert.equal(parsed.items.find((i) => i.jurisdiction === "eu_gdpr").deadlineIsoUtc, "2026-11-29T09:00:00.000Z");
    assert.equal(parsed.items.find((i) => i.jurisdiction === "my_pdpa").isNotifiableLikely, false);
    assert.equal(parsed.items.find((i) => i.jurisdiction === "sg_pdpa").isNotifiableLikely, true);
  });

  it("supports --jurisdictions, --timezone, --sensitive, --role, and --sg-assessment-days", () => {
    const raw = runCli([
      "--jurisdictions",
      "eu_gdpr,sg_pdpa,my_pdpa",
      "--detected",
      "2026-11-26T17:00",
      "--timezone",
      "Asia/Singapore",
      "--affected",
      "1200",
      "--sensitive",
      "--role",
      "processor",
      "--sg-assessment-days",
      "5",
      "--json",
    ]);
    const parsed = JSON.parse(raw);
    assert.equal(parsed.awarenessIsoUtc, "2026-11-26T09:00:00.000Z");
    assert.equal(parsed.items.length, 3);
    assert.equal(parsed.notifiableCount, 3);
    assert.equal(parsed.role, "processor");
    assert.equal(parsed.items.find((i) => i.jurisdiction === "sg_pdpa").deadlineIsoUtc, "2026-12-04T15:59:59.999Z");
    assert.equal(parsed.items.find((i) => i.jurisdiction === "my_pdpa").individualNoticePlanningIsoUtc, "2026-12-06T09:00:00.000Z");
  });

  it("prints readable operational brief, version, and help text", () => {
    const text = runCli([
      "-j",
      "eu_gdpr,id_uupdp",
      "-d",
      "2026-11-26T09:00:00Z",
      "-a",
      "300",
    ]);
    assert.ok(text.includes("ORBID OPERATIONAL INCIDENT DEADLINE BRIEF"));
    assert.ok(text.includes("EU DPA / BfDI"));
    assert.ok(text.includes("Indonesia filing body/channel: confirm with local counsel"));
    assert.equal(runCli(["--version"]).trim(), "1.0.0");
    assert.ok(runCli(["--help"]).includes("USAGE:"));
  });

  it("exits non-zero on invalid jurisdiction or negative count", () => {
    assert.throws(() => runCli(["--jurisdictions", "mars_pdpa"]));
    assert.throws(() => runCli(["--affected", "-10"]));
    assert.throws(() => runCli(["--sg-assessment-days", "45"]));
    assert.throws(() => runCli(["--role", "admin"]));
  });
});
