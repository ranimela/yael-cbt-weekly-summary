import { validateMutationRequest } from "@/lib/auth";
import { getState, saveState } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import {
  jsonNoStore,
  resolveAuthorizedPatient,
  validateSavePayload,
} from "@/lib/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
  const authResult = resolveAuthorizedPatient(request, rawSlug);
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const state = await getState(authResult.slug);
    return jsonNoStore(state, 200);
  } catch (err) {
    logEvent("error", {
      event: "state_get_error",
      slug: authResult.slug,
      error: err,
    });
    return jsonNoStore({ error: "INTERNAL_ERROR" }, 500);
  }
}

export async function PUT(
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

  const parsed = validateSavePayload(body);
  if (!parsed.ok) {
    return jsonNoStore({ error: parsed.error }, 400);
  }

  try {
    const outcome = await saveState(
      authResult.slug,
      parsed.expected_version,
      parsed.answers
    );
    if (!outcome.ok) {
      logEvent("warn", {
        event: "state_save_conflict",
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

    return jsonNoStore(
      { version: outcome.version, updated_at: outcome.updated_at },
      200
    );
  } catch (err) {
    logEvent("error", {
      event: "state_put_error",
      slug: authResult.slug,
      error: err,
    });
    return jsonNoStore({ error: "INTERNAL_ERROR" }, 500);
  }
}
