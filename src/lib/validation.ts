import { NextResponse } from "next/server";
import {
  extractCookieValue,
  getCookieName,
  verifySessionToken,
} from "./auth";
import {
  COPING_OPTIONS,
  isPatientConfigured,
  normalizeSlug,
  type CopingOption,
} from "./config";
import type { MomentAnswers, PatientAnswers } from "./db";

const MAX_ANSWER_LENGTH = 10000;

export function jsonNoStore(
  body: unknown,
  status: number = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers: Record<string, string> = {
    "Cache-Control": "private, no-store",
    ...extraHeaders,
  };
  return NextResponse.json(body, { status, headers });
}

export function resolveConfiguredSlug(
  rawSlug: string
): { ok: true; slug: string } | { ok: false; response: NextResponse } {
  const slug = normalizeSlug(rawSlug);
  if (!slug || !isPatientConfigured(slug)) {
    return {
      ok: false,
      response: jsonNoStore({ error: "NOT_FOUND" }, 404),
    };
  }
  return { ok: true, slug };
}

export function resolveAuthorizedPatient(
  request: Request,
  rawSlug: string
): { ok: true; slug: string } | { ok: false; response: NextResponse } {
  const slugResult = resolveConfiguredSlug(rawSlug);
  if (!slugResult.ok) {
    return slugResult;
  }
  const { slug } = slugResult;
  const cookieHeader = request.headers.get("cookie");
  const token = extractCookieValue(cookieHeader, getCookieName(slug));
  if (!verifySessionToken(slug, token)) {
    return {
      ok: false,
      response: jsonNoStore({ error: "UNAUTHORIZED" }, 401),
    };
  }
  return { ok: true, slug };
}

function validateMoment(
  raw: unknown,
  label: string
): { ok: true; moment: MomentAnswers } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `${label} must be an object` };
  }
  const m = raw as Record<string, unknown>;
  if (typeof m.whatHappened !== "string" || m.whatHappened.length > MAX_ANSWER_LENGTH) {
    return { ok: false, error: `${label}.whatHappened must be a string <= 10000 chars` };
  }
  if (typeof m.firstThought !== "string" || m.firstThought.length > MAX_ANSWER_LENGTH) {
    return { ok: false, error: `${label}.firstThought must be a string <= 10000 chars` };
  }
  if (
    typeof m.alternativeInterpretation !== "string" ||
    m.alternativeInterpretation.length > MAX_ANSWER_LENGTH
  ) {
    return {
      ok: false,
      error: `${label}.alternativeInterpretation must be a string <= 10000 chars`,
    };
  }
  const copingValid =
    m.copingChoice === null ||
    (typeof m.copingChoice === "string" &&
      (COPING_OPTIONS as readonly string[]).includes(m.copingChoice));
  if (!copingValid) {
    return { ok: false, error: `${label}.copingChoice is invalid` };
  }

  return {
    ok: true,
    moment: {
      whatHappened: m.whatHappened,
      firstThought: m.firstThought,
      alternativeInterpretation: m.alternativeInterpretation,
      copingChoice: m.copingChoice as CopingOption | null,
    },
  };
}

export function validateSavePayload(
  body: unknown
):
  | { ok: true; expected_version: number; answers: PatientAnswers }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body" };
  }
  const obj = body as Record<string, unknown>;
  if (
    typeof obj.expected_version !== "number" ||
    !Number.isInteger(obj.expected_version) ||
    obj.expected_version < 1
  ) {
    return { ok: false, error: "expected_version must be a positive integer" };
  }
  if (!obj.answers || typeof obj.answers !== "object" || Array.isArray(obj.answers)) {
    return { ok: false, error: "answers must be an object" };
  }

  const ans = obj.answers as Record<string, unknown>;
  const challenging = validateMoment(ans.challenging, "challenging");
  if (!challenging.ok) {
    return challenging;
  }
  const successful = validateMoment(ans.successful, "successful");
  if (!successful.ok) {
    return successful;
  }

  return {
    ok: true,
    expected_version: obj.expected_version,
    answers: {
      challenging: challenging.moment,
      successful: successful.moment,
    },
  };
}

export function validateClearPayload(
  body: unknown
): { ok: true; expected_version: number } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body" };
  }
  const obj = body as Record<string, unknown>;
  if (
    typeof obj.expected_version !== "number" ||
    !Number.isInteger(obj.expected_version) ||
    obj.expected_version < 1
  ) {
    return { ok: false, error: "expected_version must be a positive integer" };
  }
  if (obj.confirm_clear !== true) {
    return { ok: false, error: "confirm_clear must be true" };
  }
  return { ok: true, expected_version: obj.expected_version };
}
