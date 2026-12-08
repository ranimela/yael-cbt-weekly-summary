import assert from "node:assert/strict";
import test from "node:test";
import { createSessionToken, getCookieName } from "../src/lib/auth";
import {
  resolveAuthorizedPatient,
  validateClearPayload,
  validateSavePayload,
} from "../src/lib/validation";

test("validateSavePayload enforces version, string lengths, and 1..7 rating", () => {
  const valid = validateSavePayload({
    expected_version: 1,
    answers: { q1: "שלום", q2: "טוב", rating: 5 },
  });
  assert.equal(valid.ok, true);

  const validNullRating = validateSavePayload({
    expected_version: 2,
    answers: { q1: "", q2: "", rating: null },
  });
  assert.equal(validNullRating.ok, true);

  assert.equal(
    validateSavePayload({
      expected_version: 0,
      answers: { q1: "", q2: "", rating: null },
    }).ok,
    false
  );
  assert.equal(
    validateSavePayload({
      expected_version: 1,
      answers: { q1: "", q2: "", rating: 8 },
    }).ok,
    false
  );
  assert.equal(
    validateSavePayload({
      expected_version: 1,
      answers: { q1: "", q2: "", rating: 3.5 },
    }).ok,
    false
  );
  assert.equal(
    validateSavePayload({
      expected_version: 1,
      answers: { q1: "a".repeat(10001), q2: "", rating: null },
    }).ok,
    false
  );
});

test("validateClearPayload requires positive expected_version and confirm_clear: true", () => {
  assert.equal(
    validateClearPayload({ expected_version: 1, confirm_clear: true }).ok,
    true
  );
  assert.equal(
    validateClearPayload({ expected_version: 1, confirm_clear: false }).ok,
    false
  );
  assert.equal(validateClearPayload({ expected_version: 1 }).ok, false);
  assert.equal(
    validateClearPayload({ expected_version: 0, confirm_clear: true }).ok,
    false
  );
});

test("resolveAuthorizedPatient enforces 404 on unknown slug and 401 on cross-slug cookie", () => {
  process.env.PATIENTS_CONFIG_JSON = JSON.stringify({
    patient1: "fixture-pass-1",
    patient2: "fixture-pass-2",
  });
  process.env.SESSION_SECRET = "fixture-session-secret-min-16-chars";

  const unknownReq = new Request("https://example.com/api/patient/unknown/state");
  const unknownRes = resolveAuthorizedPatient(unknownReq, "unknown");
  assert.equal(unknownRes.ok, false);
  if (!unknownRes.ok) {
    assert.equal(unknownRes.response.status, 404);
  }

  const p1Token = createSessionToken("patient1");
  const crossReq = new Request("https://example.com/api/patient/patient2/state", {
    headers: {
      cookie: `${getCookieName("patient1")}=${encodeURIComponent(p1Token)}`,
    },
  });
  const crossRes = resolveAuthorizedPatient(crossReq, "patient2");
  assert.equal(crossRes.ok, false);
  if (!crossRes.ok) {
    assert.equal(crossRes.response.status, 401);
  }

  const validReq = new Request("https://example.com/api/patient/patient1.html/state", {
    headers: {
      cookie: `${getCookieName("patient1")}=${encodeURIComponent(p1Token)}`,
    },
  });
  const validRes = resolveAuthorizedPatient(validReq, "patient1.html");
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.slug, "patient1");
  }
});
