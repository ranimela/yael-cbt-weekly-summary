import { logEvent } from "./logger";

export interface QuestionDefinition {
  question_id: "q1" | "q2";
  prompt_he: string;
  max_length: number;
}

export interface RatingDefinition {
  min: 1;
  max: 7;
  label_he: string;
}

const SLUG_PATTERN = /^[a-z0-9_-]{1,64}$/;

export const QUESTIONS: readonly QuestionDefinition[] = [
  {
    question_id: "q1",
    prompt_he: "שאלה 1 (טקסט זמני)",
    max_length: 10000,
  },
  {
    question_id: "q2",
    prompt_he: "שאלה 2 (טקסט זמני)",
    max_length: 10000,
  },
];

export const RATING_CONFIG: RatingDefinition = {
  min: 1,
  max: 7,
  label_he: "דירוג שבועי 1–7 (טקסט זמני)",
};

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
 * Format: {"patient1":"<passcode>"}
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
