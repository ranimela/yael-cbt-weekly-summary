import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { COPING_OPTIONS, type CopingOption } from "./config";
import { logEvent } from "./logger";

export interface MomentAnswers {
  whatHappened: string;
  firstThought: string;
  alternativeInterpretation: string;
  copingChoice: CopingOption | null;
}

export interface PatientAnswers {
  challenging: MomentAnswers;
  successful: MomentAnswers;
}

export interface PatientState {
  slug: string;
  version: number;
  answers: PatientAnswers;
  updated_at: string | null;
}

export type SaveOutcome =
  | { ok: true; version: number; updated_at: string }
  | { ok: false; current_version: number };

export type ClearOutcome =
  | { ok: true; version: number; answers: PatientAnswers; updated_at: string }
  | { ok: false; current_version: number };

const EMPTY_MOMENT: MomentAnswers = {
  whatHappened: "",
  firstThought: "",
  alternativeInterpretation: "",
  copingChoice: null,
};

export const EMPTY_ANSWERS: PatientAnswers = {
  challenging: { ...EMPTY_MOMENT },
  successful: { ...EMPTY_MOMENT },
};

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 15 * 60 * 1000;

let schemaReadyPromise: Promise<void> | null = null;

function getSql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL environment variable is not configured");
  }
  return neon(url);
}

/** Ensure required Postgres tables exist (runs once per cold start). */
export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS patient_responses (
          patient_slug TEXT PRIMARY KEY,
          version INTEGER NOT NULL DEFAULT 1,
          answers JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS auth_rate_limits (
          rate_key TEXT PRIMARY KEY,
          attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      logEvent("error", { event: "db_schema_init_failed", error: err });
      throw err;
    });
  }
  return schemaReadyPromise;
}

function normalizeMoment(raw: unknown): MomentAnswers {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...EMPTY_MOMENT };
  }
  const obj = raw as Record<string, unknown>;
  const copingChoice =
    typeof obj.copingChoice === "string" &&
    (COPING_OPTIONS as readonly string[]).includes(obj.copingChoice)
      ? (obj.copingChoice as CopingOption)
      : null;

  return {
    whatHappened: typeof obj.whatHappened === "string" ? obj.whatHappened : "",
    firstThought: typeof obj.firstThought === "string" ? obj.firstThought : "",
    alternativeInterpretation:
      typeof obj.alternativeInterpretation === "string"
        ? obj.alternativeInterpretation
        : "",
    copingChoice,
  };
}

function normalizeAnswers(raw: unknown): PatientAnswers {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      challenging: { ...EMPTY_MOMENT },
      successful: { ...EMPTY_MOMENT },
    };
  }
  const obj = raw as Record<string, unknown>;
  return {
    challenging: normalizeMoment(obj.challenging),
    successful: normalizeMoment(obj.successful),
  };
}

/**
 * Fetch patient state, idempotently initializing version = 1 if no row exists yet.
 */
export async function getState(slug: string): Promise<PatientState> {
  await ensureSchema();
  const sql = getSql();

  await sql`
    INSERT INTO patient_responses (patient_slug, version, answers)
    VALUES (${slug}, 1, ${JSON.stringify(EMPTY_ANSWERS)}::jsonb)
    ON CONFLICT (patient_slug) DO NOTHING
  `;

  const rows = await sql`
    SELECT patient_slug, version, answers, updated_at
    FROM patient_responses
    WHERE patient_slug = ${slug}
    LIMIT 1
  `;

  if (rows.length === 0) {
    throw new Error(`Failed to initialize patient_responses row for ${slug}`);
  }

  const row = rows[0] as {
    patient_slug: string;
    version: number;
    answers: unknown;
    updated_at: Date | string | null;
  };

  return {
    slug: row.patient_slug,
    version: Number(row.version),
    answers: normalizeAnswers(row.answers),
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

/**
 * Atomically update answers only if stored version matches expectedVersion.
 */
export async function saveState(
  slug: string,
  expectedVersion: number,
  answers: PatientAnswers
): Promise<SaveOutcome> {
  await ensureSchema();
  const sql = getSql();

  const updated = await sql`
    UPDATE patient_responses
    SET answers = ${JSON.stringify(answers)}::jsonb,
        version = version + 1,
        updated_at = NOW()
    WHERE patient_slug = ${slug} AND version = ${expectedVersion}
    RETURNING version, updated_at
  `;

  if (updated.length > 0) {
    const row = updated[0] as { version: number; updated_at: Date | string };
    return {
      ok: true,
      version: Number(row.version),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  }

  const current = await sql`
    SELECT version FROM patient_responses WHERE patient_slug = ${slug} LIMIT 1
  `;
  const currentVersion =
    current.length > 0 ? Number((current[0] as { version: number }).version) : 1;
  return { ok: false, current_version: currentVersion };
}

/**
 * Atomically destroy answers and increment version if stored version matches expectedVersion.
 */
export async function clearState(
  slug: string,
  expectedVersion: number
): Promise<ClearOutcome> {
  await ensureSchema();
  const sql = getSql();

  const updated = await sql`
    UPDATE patient_responses
    SET answers = ${JSON.stringify(EMPTY_ANSWERS)}::jsonb,
        version = version + 1,
        updated_at = NOW()
    WHERE patient_slug = ${slug} AND version = ${expectedVersion}
    RETURNING version, answers, updated_at
  `;

  if (updated.length > 0) {
    const row = updated[0] as {
      version: number;
      answers: unknown;
      updated_at: Date | string;
    };
    return {
      ok: true,
      version: Number(row.version),
      answers: normalizeAnswers(row.answers),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  }

  const current = await sql`
    SELECT version FROM patient_responses WHERE patient_slug = ${slug} LIMIT 1
  `;
  const currentVersion =
    current.length > 0 ? Number((current[0] as { version: number }).version) : 1;
  return { ok: false, current_version: currentVersion };
}

/**
 * Check if rateKey is currently locked out; prunes expired rows on lookup.
 */
export async function isRateLimited(rateKey: string): Promise<boolean> {
  await ensureSchema();
  const sql = getSql();

  await sql`
    DELETE FROM auth_rate_limits
    WHERE (locked_until IS NOT NULL AND locked_until < NOW())
       OR (locked_until IS NULL AND updated_at < NOW() - INTERVAL '15 minutes')
  `;

  const rows = await sql`
    SELECT locked_until
    FROM auth_rate_limits
    WHERE rate_key = ${rateKey}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return false;
  }

  const lockedUntil = (rows[0] as { locked_until: Date | string | null })
    .locked_until;
  return lockedUntil !== null && new Date(lockedUntil).getTime() > Date.now();
}

/**
 * Record a failed passcode attempt; locks for 15 minutes at 5 failures.
 */
export async function recordFailedAttempt(rateKey: string): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  const lockedUntilIso = new Date(Date.now() + COOLDOWN_MS).toISOString();

  await sql`
    INSERT INTO auth_rate_limits (rate_key, attempts, locked_until, updated_at)
    VALUES (${rateKey}, 1, NULL, NOW())
    ON CONFLICT (rate_key) DO UPDATE SET
      attempts = auth_rate_limits.attempts + 1,
      locked_until = CASE
        WHEN auth_rate_limits.attempts + 1 >= ${MAX_FAILED_ATTEMPTS}
        THEN ${lockedUntilIso}::timestamptz
        ELSE NULL
      END,
      updated_at = NOW()
  `;
}

/** Reset rate limit counter on successful authentication. */
export async function clearRateLimit(rateKey: string): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql`DELETE FROM auth_rate_limits WHERE rate_key = ${rateKey}`;
}
