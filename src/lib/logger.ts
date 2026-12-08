export type LogLevel = "info" | "warn" | "error";

interface LogPayload {
  event: string;
  slug?: string;
  error?: unknown;
  meta?: Record<string, string | number | boolean | null>;
}

/**
 * Emit structured JSON logs for server runtime observability.
 * Never pass passcodes, session secrets, cookies, or patient answers here.
 */
export function logEvent(level: LogLevel, payload: LogPayload): void {
  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    event: payload.event,
  };

  if (payload.slug) {
    entry.slug = payload.slug;
  }

  if (payload.meta) {
    entry.meta = payload.meta;
  }

  if (payload.error instanceof Error) {
    entry.error_message = payload.error.message;
    entry.error_stack = payload.error.stack ?? null;
  } else if (payload.error !== undefined) {
    entry.error_message = String(payload.error);
  }

  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}
