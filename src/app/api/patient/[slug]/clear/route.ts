import { validateMutationRequest } from "@/lib/auth";
import { clearState } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import {
  jsonNoStore,
  resolveAuthorizedPatient,
  validateClearPayload,
} from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const mutationCheck = validateMutationRequest(request);
  if (!mutationCheck.ok) {
    return jsonNoStore({ error: mutationCheck.reason }, 400);
  }

  const { slug: rawSlug } = await context.params;
  const authResult = resolveAuthorizedPatient(request, rawSlug);
  if (!authResult.ok) {
    return authResult.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "INVALID_JSON" }, 400);
  }

  const parsed = validateClearPayload(body);
  if (!parsed.ok) {
    return jsonNoStore({ error: parsed.error }, 400);
  }

  try {
    const outcome = await clearState(authResult.slug, parsed.expected_version);
    if (!outcome.ok) {
      logEvent("warn", {
        event: "state_clear_conflict",
        slug: authResult.slug,
        meta: {
          expected_version: parsed.expected_version,
          current_version: outcome.current_version,
        },
      });
      return jsonNoStore(
        { error: "CONFLICT", current_version: outcome.current_version },
        409
      );
    }

    logEvent("info", { event: "state_cleared", slug: authResult.slug });
    return jsonNoStore(
      {
        version: outcome.version,
        answers: outcome.answers,
        updated_at: outcome.updated_at,
      },
      200
    );
  } catch (err) {
    logEvent("error", {
      event: "state_clear_error",
      slug: authResult.slug,
      error: err,
    });
    return jsonNoStore({ error: "INTERNAL_ERROR" }, 500);
  }
}
