import {
  buildSetCookieHeader,
  getClientIp,
  validateMutationRequest,
  verifyPasscode,
} from "@/lib/auth";
import {
  clearRateLimit,
  isRateLimited,
  recordFailedAttempt,
} from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { jsonNoStore, resolveConfiguredSlug } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const mutationCheck = validateMutationRequest(request);
  if (!mutationCheck.ok) {
    return jsonNoStore({ error: mutationCheck.reason }, 400);
  }

  const { slug: rawSlug } = await context.params;
  const slugResult = resolveConfiguredSlug(rawSlug);
  if (!slugResult.ok) {
    return slugResult.response;
  }
  const { slug } = slugResult;

  try {
    const ip = getClientIp(request.headers);
    const rateKey = `${ip}:${slug}`;

    if (await isRateLimited(rateKey)) {
      logEvent("warn", { event: "auth_rate_limited", slug });
      return jsonNoStore({ error: "TOO_MANY_ATTEMPTS" }, 429);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonNoStore({ error: "INVALID_JSON" }, 400);
    }

    const passcode =
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      typeof (body as Record<string, unknown>).passcode === "string"
        ? ((body as Record<string, unknown>).passcode as string)
        : "";

    if (!verifyPasscode(slug, passcode)) {
      await recordFailedAttempt(rateKey);
      logEvent("warn", { event: "auth_failed", slug });
      return jsonNoStore({ error: "INVALID_PASSCODE" }, 401);
    }

    await clearRateLimit(rateKey);
    const { createSessionToken } = await import("@/lib/auth");
    const token = createSessionToken(slug);
    logEvent("info", { event: "auth_succeeded", slug });

    return jsonNoStore({ ok: true }, 200, {
      "Set-Cookie": buildSetCookieHeader(slug, token),
    });
  } catch (err) {
    logEvent("error", { event: "auth_route_error", slug, error: err });
    return jsonNoStore({ error: "INTERNAL_ERROR" }, 500);
  }
}
