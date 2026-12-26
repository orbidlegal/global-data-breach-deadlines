export type BreachJurisdictionId =
  | "eu_gdpr"
  | "sg_pdpa"
  | "th_pdpa"
  | "id_uupdp"
  | "my_pdpa";

export type BreachInputTimeZone =
  | "Asia/Shanghai"
  | "Asia/Taipei"
  | "Asia/Hong_Kong"
  | "Asia/Singapore"
  | "Asia/Bangkok"
  | "Asia/Jakarta"
  | "Asia/Kuala_Lumpur"
  | "Asia/Manila"
  | "Asia/Tokyo"
  | "Europe/Berlin"
  | "Europe/Paris"
  | "Europe/London"
  | "America/New_York"
  | "America/Los_Angeles"
  | "UTC";

export type AffectedCountBand =
  | "under_500"
  | "500_to_1000"
  | "over_1000"
  | "500_plus";

export type DataSensitivity = "general" | "sensitive";
export type OrganizationRole = "controller" | "processor";

export interface BreachThresholdRule {
  type: "risk_based" | "headcount_or_harm" | "any_failure_to_protect";
  minAffectedIndividuals: number | null;
  operator: "gte" | "gt" | null;
  description: string;
}

export interface BreachJurisdictionRule {
  id: BreachJurisdictionId;
  name: string;
  region: "EU" | "APAC";
  timeZone: string;
  authorityCode: string;
  authority: string;
  statute: string;
  statuteCitation: string;
  windowType: "hours_72" | "calendar_days_3_post_determination";
  deadlineHours: number | null;
  deadlineCalendarDays?: number;
  assessmentBenchmarkDays?: number;
  individualNoticeDaysAfterAuthority?: number;
  deadlineRule: string;
  individualNoticeRule: string;
  processorRule: string;
  threshold: BreachThresholdRule;
  exceptionsNotModeled?: string[];
  effectiveFrom: string;
  verifiedAt: string;
  sourceUrl: string;
  additionalSources: Array<{ title: string; url: string }>;
}

export interface DeadlineRuleset {
  schemaVersion: string;
  datasetVersion: string;
  updatedAt: string;
  scope: string;
  disclaimer: string;
  liveCalculatorUrl: string;
  jurisdictions: BreachJurisdictionRule[];
}

export interface DataBreachInput {
  /** ISO-8601 UTC or offset-qualified timestamp of awareness (defaults to now) */
  awarenessIso?: string;
  /** Target jurisdictions (defaults to all 5 verified jurisdictions) */
  jurisdictions?: BreachJurisdictionId[];
  /** Explicit affected-individuals band */
  affectedCountBand?: AffectedCountBand;
  /** Exact affected-individuals count (used when affectedCountBand is omitted) */
  affectedCount?: number;
  /** Data sensitivity classification (defaults to "general") */
  dataSensitivity?: DataSensitivity;
  /** Organization role (defaults to "controller") */
  role?: OrganizationRole;
  /** Optional Singapore PDPA assessment period in calendar days (0 to 30) */
  sgAssessmentDays?: number;
}

export interface BreachDeadlineItem {
  jurisdiction: BreachJurisdictionId;
  timeZone: string;
  authorityCode: string;
  authority: string;
  statuteCitation: string;
  windowType: "hours_72" | "calendar_days_3_post_determination";
  deadlineIsoUtc: string;
  deadlineLocalFormatted: string;
  deadlineUtcFormatted: string;
  /** PDPC's 30-calendar-day assessment benchmark (Singapore only) */
  assessmentCapIsoUtc?: string;
  assessmentCapLocalFormatted?: string;
  /** Planning timestamp for data subject notice where a statutory cap exists */
  individualNoticePlanningIsoUtc?: string;
  individualNoticePlanningLocalFormatted?: string;
  hoursFromAwareness: number;
  isNotifiableLikely: boolean;
  notifyIndividualsLikely: boolean;
  processorDutyApplies: boolean;
  urgencyLevel: "critical" | "high" | "conditional";
  deadlineRule: string;
  individualNoticeRule: string;
  threshold: BreachThresholdRule;
  sourceUrl: string;
}

export interface DataBreachOutput {
  awarenessIsoUtc: string;
  awarenessUtcFormatted: string;
  affectedCountBand: AffectedCountBand;
  dataSensitivity: DataSensitivity;
  role: OrganizationRole;
  items: BreachDeadlineItem[];
  earliestDeadlineIsoUtc: string | null;
  earliestJurisdiction: BreachJurisdictionId | null;
  notifiableCount: number;
}

export declare const DEADLINE_RULESET: DeadlineRuleset;
export declare const BREACH_JURISDICTIONS: readonly BreachJurisdictionId[];
export declare const BREACH_INPUT_TIMEZONES: readonly BreachInputTimeZone[];
export declare const AFFECTED_COUNT_BANDS: readonly AffectedCountBand[];

export declare function isBreachInputTimeZone(raw: string): raw is BreachInputTimeZone;
export declare function getJurisdictionRule(jurisdiction: BreachJurisdictionId): BreachJurisdictionRule | null;
export declare function affectedCountToBand(count: number): Exclude<AffectedCountBand, "500_plus">;
export declare function formatDateInTimeZone(date: Date, timeZone: string): string;
export declare function zonedLocalDateTimeToIso(raw: string, timeZone: string): string;
export declare function normalizeAwarenessIso(raw: string): string;
export declare function computeDataBreachDeadlines(input?: DataBreachInput): DataBreachOutput;
export declare function buildDataBreachBriefText(input: DataBreachInput, output: DataBreachOutput): string;
