import { NextResponse } from "next/server";
import {
  extractCookieValue,
  getCookieName,
  verifySessionToken,
} from "./auth";
import { isPatientConfigured, normalizeSlug } from "./config";
import type { PatientAnswers } from "./db";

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
  if (typeof ans.q1 !== "string" || ans.q1.length > MAX_ANSWER_LENGTH) {
    return { ok: false, error: "q1 must be a string <= 10000 chars" };
  }
  if (typeof ans.q2 !== "string" || ans.q2.length > MAX_ANSWER_LENGTH) {
    return { ok: false, error: "q2 must be a string <= 10000 chars" };
  }
  const ratingValid =
    ans.rating === null ||
    (typeof ans.rating === "number" &&
      Number.isInteger(ans.rating) &&
      ans.rating >= 1 &&
      ans.rating <= 7);
  if (!ratingValid) {
    return { ok: false, error: "rating must be null or integer 1..7" };
  }

  return {
    ok: true,
    expected_version: obj.expected_version,
    answers: {
      q1: ans.q1,
      q2: ans.q2,
      rating: ans.rating as number | null,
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
