import { readFileSync } from "node:fs";

/**
 * Loaded once at module initialization from the packaged JSON ruleset so the
 * engine stays zero-dependency across Node 18, 20, and 22 without import assertions.
 */
export const DEADLINE_RULESET = JSON.parse(
  readFileSync(new URL("../data/deadlines.json", import.meta.url), "utf8"),
);

const RULES_BY_ID = new Map(
  DEADLINE_RULESET.jurisdictions.map((entry) => [entry.id, entry]),
);

export const BREACH_JURISDICTIONS = Object.freeze([
  "eu_gdpr",
  "sg_pdpa",
  "th_pdpa",
  "id_uupdp",
  "my_pdpa",
]);

export const BREACH_INPUT_TIMEZONES = Object.freeze([
  "Asia/Shanghai",
  "Asia/Taipei",
  "Asia/Hong_Kong",
  "Asia/Singapore",
  "Asia/Bangkok",
  "Asia/Jakarta",
  "Asia/Kuala_Lumpur",
  "Asia/Manila",
  "Asia/Tokyo",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
]);

export const AFFECTED_COUNT_BANDS = Object.freeze([
  "under_500",
  "500_to_1000",
  "over_1000",
  "500_plus",
]);

const AFFECTED_COUNT_RANGES = {
  under_500: "< 500",
  "500_to_1000": "500-1,000",
  over_1000: "> 1,000",
  "500_plus": ">= 500 (upper bound unknown)",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_FALLBACK_ISO = "2026-11-26T09:00:00Z";

export function isBreachInputTimeZone(raw) {
  return BREACH_INPUT_TIMEZONES.includes(raw);
}

export function getJurisdictionRule(jurisdiction) {
  return RULES_BY_ID.get(jurisdiction) ?? null;
}

/**
 * Maps a numeric count of affected individuals into the canonical statutory
 * threshold band.
 * - < 500        -> "under_500"   (below SG >= 500 and MY > 1,000)
 * - 500..1000    -> "500_to_1000" (meets SG >= 500, does NOT exceed MY 1,000)
 * - > 1000       -> "over_1000"   (meets both SG >= 500 and MY > 1,000)
 */
export function affectedCountToBand(count) {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
    throw new RangeError(
      `affectedCount must be a non-negative finite number, received: ${String(count)}`,
    );
  }
  const normalized = Math.floor(count);
  if (normalized < 500) return "under_500";
  if (normalized <= 1000) return "500_to_1000";
  return "over_1000";
}

export function formatDateInTimeZone(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "short",
  });
  const parts = formatter.formatToParts(date);
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")} ${pick("timeZoneName")}`.trim();
}

function getTimeZoneOffsetMs(utcMs, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const num = (type) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const zonedAsUtc = Date.UTC(
    num("year"),
    num("month") - 1,
    num("day"),
    num("hour"),
    num("minute"),
    num("second"),
  );
  return zonedAsUtc - utcMs;
}

/**
 * Converts a wall-clock `YYYY-MM-DDTHH:mm` timestamp in any IANA timezone into
 * a DST-accurate UTC ISO-8601 string using a two-pass Intl offset resolution.
 */
export function zonedLocalDateTimeToIso(raw, timeZone) {
  const clean = String(raw ?? "").trim();
  if (!clean) return "2026-11-26T09:00:00.000Z";
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(clean)) return clean;

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(clean);
  if (!match) return normalizeAwarenessIso(clean);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);

  if (!timeZone || timeZone === "UTC") {
    return new Date(guessUtcMs).toISOString();
  }

  try {
    const firstOffset = getTimeZoneOffsetMs(guessUtcMs, timeZone);
    const firstPassMs = guessUtcMs - firstOffset;
    const secondOffset = getTimeZoneOffsetMs(firstPassMs, timeZone);
    return new Date(guessUtcMs - secondOffset).toISOString();
  } catch {
    return normalizeAwarenessIso(clean);
  }
}

export function normalizeAwarenessIso(raw) {
  const clean = String(raw ?? "").trim();
  if (!clean) return DEFAULT_FALLBACK_ISO;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(clean)) return clean;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) return `${clean}:00Z`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(clean)) {
    return `${clean}Z`;
  }
  return clean;
}

/**
 * Resolves affectedCountBand from explicit band or numeric affectedCount.
 */
function resolveAffectedBand(input) {
  if (input.affectedCountBand && AFFECTED_COUNT_BANDS.includes(input.affectedCountBand)) {
    return input.affectedCountBand;
  }
  if (input.affectedCount !== undefined && input.affectedCount !== null) {
    return affectedCountToBand(input.affectedCount);
  }
  return "500_plus";
}

/**
 * Computes concurrent statutory data breach notification deadlines across the
 * 5 verified EU and APAC jurisdictions.
 */
export function computeDataBreachDeadlines(input = {}) {
  const awarenessIso = input.awarenessIso ?? new Date().toISOString();
  const parsed = new Date(normalizeAwarenessIso(awarenessIso));
  const baseDate = Number.isNaN(parsed.getTime())
    ? new Date(DEFAULT_FALLBACK_ISO)
    : parsed;
  const baseMs = baseDate.getTime();
  const sgAssessDays = Math.min(30, Math.max(0, Math.round(input.sgAssessmentDays ?? 0)));
  const affectedCountBand = resolveAffectedBand(input);
  const dataSensitivity = input.dataSensitivity === "sensitive" ? "sensitive" : "general";
  const role = input.role === "processor" ? "processor" : "controller";
  const requested = Array.isArray(input.jurisdictions) ? input.jurisdictions : BREACH_JURISDICTIONS;

  const uniqueJurisdictions = Array.from(
    new Set(requested.filter((j) => BREACH_JURISDICTIONS.includes(j))),
  );

  const items = uniqueJurisdictions.map((jurisdiction) => {
    const rule = RULES_BY_ID.get(jurisdiction);
    const isSensitive = dataSensitivity === "sensitive";
    const isProcessor = role === "processor";

    if (jurisdiction === "sg_pdpa") {
      // PDPA s.26D counts 3 calendar days starting the day after determination, in Singapore time.
      const determinationMs = baseMs + sgAssessDays * DAY_MS;
      const offsetMs = getTimeZoneOffsetMs(Math.floor(determinationMs / 1000) * 1000, rule.timeZone);
      const determinationDay = Math.floor((determinationMs + offsetMs) / DAY_MS);
      const deadlineDate = new Date((determinationDay + 4) * DAY_MS - offsetMs - 1);
      const assessmentCapDate = new Date(baseMs + 30 * DAY_MS);
      const isNotifiableLikely = affectedCountBand !== "under_500" || isSensitive;
      const notifyIndividualsLikely = isSensitive;
      const hoursFromAwareness = Math.round((deadlineDate.getTime() - baseMs) / HOUR_MS);

      return {
        jurisdiction,
        timeZone: rule.timeZone,
        authorityCode: rule.authorityCode,
        authority: rule.authority,
        statuteCitation: rule.statuteCitation,
        windowType: rule.windowType,
        deadlineIsoUtc: deadlineDate.toISOString(),
        deadlineLocalFormatted: formatDateInTimeZone(deadlineDate, rule.timeZone),
        deadlineUtcFormatted: formatDateInTimeZone(deadlineDate, "UTC"),
        assessmentCapIsoUtc: assessmentCapDate.toISOString(),
        assessmentCapLocalFormatted: formatDateInTimeZone(assessmentCapDate, rule.timeZone),
        hoursFromAwareness,
        isNotifiableLikely,
        notifyIndividualsLikely,
        processorDutyApplies: isProcessor,
        urgencyLevel: isNotifiableLikely ? (sgAssessDays === 0 ? "critical" : "high") : "conditional",
        deadlineRule: rule.deadlineRule,
        individualNoticeRule: rule.individualNoticeRule,
        threshold: rule.threshold,
        sourceUrl: rule.sourceUrl,
      };
    }

    // 72-hour clocks: EU GDPR Art. 33, Thailand PDPA s.37(4), Indonesia UU PDP Art. 46(1), Malaysia PDPA s.12B & DBN Guidelines.
    const deadlineDate = new Date(baseMs + 72 * HOUR_MS);
    let isNotifiableLikely = true;
    let notifyIndividualsLikely = isSensitive;
    let individualNoticePlanningIsoUtc;
    let individualNoticePlanningLocalFormatted;

    if (jurisdiction === "id_uupdp") {
      // UU PDP Art. 46(1) mandates written notice to BOTH authority and data subjects within 3x24 hours.
      isNotifiableLikely = true;
      notifyIndividualsLikely = true;
      individualNoticePlanningIsoUtc = deadlineDate.toISOString();
      individualNoticePlanningLocalFormatted = formatDateInTimeZone(deadlineDate, rule.timeZone);
    } else if (jurisdiction === "my_pdpa") {
      // Malaysia DBN Guidelines: significant scale strictly exceeds 1,000 affected individuals.
      isNotifiableLikely = isSensitive || affectedCountBand === "over_1000";
      notifyIndividualsLikely = isSensitive;
      if (notifyIndividualsLikely) {
        const subjectDate = new Date(deadlineDate.getTime() + 7 * DAY_MS);
        individualNoticePlanningIsoUtc = subjectDate.toISOString();
        individualNoticePlanningLocalFormatted = formatDateInTimeZone(subjectDate, rule.timeZone);
      }
    } else {
      // EU GDPR & Thailand PDPA: notifiable unless unlikely to result in risk; individuals notified if high risk.
      isNotifiableLikely = true;
      notifyIndividualsLikely = isSensitive;
    }

    const result = {
      jurisdiction,
      timeZone: rule.timeZone,
      authorityCode: rule.authorityCode,
      authority: rule.authority,
      statuteCitation: rule.statuteCitation,
      windowType: rule.windowType,
      deadlineIsoUtc: deadlineDate.toISOString(),
      deadlineLocalFormatted: formatDateInTimeZone(deadlineDate, rule.timeZone),
      deadlineUtcFormatted: formatDateInTimeZone(deadlineDate, "UTC"),
      hoursFromAwareness: 72,
      isNotifiableLikely,
      notifyIndividualsLikely,
      processorDutyApplies: isProcessor,
      urgencyLevel: isNotifiableLikely ? "critical" : "conditional",
      deadlineRule: rule.deadlineRule,
      individualNoticeRule: rule.individualNoticeRule,
      threshold: rule.threshold,
      sourceUrl: rule.sourceUrl,
    };

    if (individualNoticePlanningIsoUtc) {
      result.individualNoticePlanningIsoUtc = individualNoticePlanningIsoUtc;
      result.individualNoticePlanningLocalFormatted = individualNoticePlanningLocalFormatted;
    }

    return result;
  });

  items.sort((a, b) => a.hoursFromAwareness - b.hoursFromAwareness);

  const notifiableItems = items.filter((item) => item.isNotifiableLikely);
  const earliest = notifiableItems[0] ?? items[0] ?? null;

  return {
    awarenessIsoUtc: baseDate.toISOString(),
    awarenessUtcFormatted: formatDateInTimeZone(baseDate, "UTC"),
    affectedCountBand,
    dataSensitivity,
    role,
    items,
    earliestDeadlineIsoUtc: earliest ? earliest.deadlineIsoUtc : null,
    earliestJurisdiction: earliest ? earliest.jurisdiction : null,
    notifiableCount: notifiableItems.length,
  };
}

export function buildDataBreachBriefText(input, output) {
  const band = output.affectedCountBand ?? resolveAffectedBand(input);
  const countDetail =
    typeof input.affectedCount === "number" && Number.isFinite(input.affectedCount)
      ? `${input.affectedCount} (${AFFECTED_COUNT_RANGES[band]})`
      : AFFECTED_COUNT_RANGES[band];
  const lines = [
    "ORBID OPERATIONAL INCIDENT DEADLINE BRIEF",
    `Incident Awareness (UTC): ${output.awarenessUtcFormatted}`,
    `Role: ${output.role ?? input.role ?? "controller"}`,
    `Estimated Affected Individuals: ${countDetail}`,
    `Data Sensitivity: ${output.dataSensitivity ?? input.dataSensitivity ?? "general"}`,
    "",
    "STATUTORY DEADLINE MATRIX:",
    ...output.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.authorityCode} | ${item.statuteCitation}\n` +
        `   Regulator Deadline (Local): ${item.deadlineLocalFormatted}\n` +
        `   Regulator Deadline (UTC):   ${item.deadlineUtcFormatted}\n` +
        (item.assessmentCapLocalFormatted
          ? `   Assessment benchmark (30 calendar days): ${item.assessmentCapLocalFormatted}\n`
          : "") +
        (item.individualNoticePlanningLocalFormatted
          ? `   Data Subject Notice (Planning, Local): ${item.individualNoticePlanningLocalFormatted}\n`
          : "") +
        `   Likely Notifiable: ${item.isNotifiableLikely ? "Yes" : "Assess threshold"} | Data Subject Notice: ${item.notifyIndividualsLikely ? "Likely required" : "Risk-dependent"}\n` +
        `   Source: ${item.sourceUrl}`,
    ),
    "",
    "SCOPE NOTICE:",
    "Operational planning reference only. Orbid Legal (operated by Galaxias Inc., United States) is not a law firm and does not give legal advice.",
    "Confirm statutory filing deadlines, exemptions, and filing channels with independent licensed local counsel.",
    "Web calculator: https://orbidlegal.com/tools/data-breach-deadline",
    "Cross-border review: https://orbidlegal.com/fixed-fee-cross-border-contract-review",
  ];
  return lines.join("\n");
}
