import { logEvent } from "./logger";

export const COPING_OPTIONS = [
  "אני גאה בעצמי",
  "פחות טוב ממה שאני יכול",
  "אתאמן על זה שוב בשבוע הבא",
] as const;

export type CopingOption = (typeof COPING_OPTIONS)[number];

export interface SubsectionDefinition {
  key: "challenging" | "successful";
  title_he: string;
  image_src: string;
  image_alt: string;
}

export const PAGE_TITLE_HE = "תאר שני רגעים שקרו השבוע";

export const SUBSECTIONS: readonly SubsectionDefinition[] = [
  {
    key: "challenging",
    title_he: "רגע מבלבל או מאתגר",
    image_src: "/images/moment-challenge.jpg",
    image_alt: "מכונית מרוץ קומיקס בסיבוב מאתגר",
  },
  {
    key: "successful",
    title_he: "רגע שבו הצלחת או נהנית",
    image_src: "/images/moment-victory.jpg",
    image_alt: "מכונית מרוץ קומיקס חוצה את קו הסיום",
  },
];

const SLUG_PATTERN = /^[a-z0-9_-]{1,64}$/;

/**
 * Normalize a route slug by stripping any trailing `.html` suffix.
 * Returns null if the resulting slug is not URL-safe.
 */
export function normalizeSlug(rawSlug: string): string | null {
  const cleaned = rawSlug.endsWith(".html") ? rawSlug.slice(0, -5) : rawSlug;
  if (!SLUG_PATTERN.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Load per-patient passcodes from server-only PATIENTS_CONFIG_JSON env var.
 * Format: {"p1":"<passcode>"}
 */
export function getConfiguredPatients(): Record<string, string> {
  const raw = process.env.PATIENTS_CONFIG_JSON;
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const normalized = normalizeSlug(key);
      if (normalized && typeof value === "string" && value.length > 0) {
        result[normalized] = value;
      }
    }
    return result;
  } catch (err) {
    logEvent("error", { event: "patients_config_parse_failed", error: err });
    return {};
  }
}

export function isPatientConfigured(slug: string): boolean {
  const patients = getConfiguredPatients();
  return Object.prototype.hasOwnProperty.call(patients, slug);
}

export function getPatientPasscode(slug: string): string | null {
  const patients = getConfiguredPatients();
  return Object.prototype.hasOwnProperty.call(patients, slug)
    ? patients[slug]
    : null;
}
