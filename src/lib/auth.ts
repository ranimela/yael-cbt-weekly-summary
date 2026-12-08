import crypto from "crypto";
import { getPatientPasscode } from "./config";

const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

interface SessionPayload {
  slug: string;
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "SESSION_SECRET environment variable must be set (min 16 characters)"
    );
  }
  return secret;
}

export function getCookieName(slug: string): string {
  return `cbt_sess_${slug}`;
}

/** Constant-time passcode comparison using SHA-256 digests. */
export function verifyPasscode(slug: string, candidate: string): boolean {
  const expected = getPatientPasscode(slug);
  if (!expected || !candidate) {
    return false;
  }
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  const candidateDigest = crypto
    .createHash("sha256")
    .update(candidate)
    .digest();
  return crypto.timingSafeEqual(expectedDigest, candidateDigest);
}

export function createSessionToken(
  slug: string,
  nowMs: number = Date.now()
): string {
  const payload: SessionPayload = {
    slug,
    exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  slug: string,
  token: string | undefined | null,
  nowMs: number = Date.now()
): boolean {
  if (!token) {
    return false;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return false;
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<SessionPayload>;
    if (
      typeof parsed.slug !== "string" ||
      parsed.slug !== slug ||
      typeof parsed.exp !== "number"
    ) {
      return false;
    }
    return parsed.exp > Math.floor(nowMs / 1000);
  } catch {
    return false;
  }
}

export function extractCookieValue(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) {
    return null;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) {
      continue;
    }
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildSetCookieHeader(slug: string, token: string): string {
  const parts = [
    `${getCookieName(slug)}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

/**
 * Extract client IP for rate limiting using Vercel's trusted x-real-ip header.
 * Never trusts client-spoofable leftmost x-forwarded-for.
 */
export function getClientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "unknown";
}

/**
 * Validate Content-Type: application/json and Origin/Host match for state-changing routes.
 */
export function validateMutationRequest(request: Request): {
  ok: boolean;
  reason?: string;
} {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, reason: "Content-Type must be application/json" };
  }

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return { ok: false, reason: "Origin mismatch" };
      }
    } catch {
      return { ok: false, reason: "Invalid Origin header" };
    }
  }

  return { ok: true };
}
