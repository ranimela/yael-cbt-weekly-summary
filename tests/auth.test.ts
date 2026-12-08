import assert from "node:assert/strict";
import test from "node:test";
import {
  createSessionToken,
  getClientIp,
  validateMutationRequest,
  verifyPasscode,
  verifySessionToken,
} from "../src/lib/auth";
import { normalizeSlug } from "../src/lib/config";

test("normalizeSlug strips .html and rejects unsafe slugs", () => {
  assert.equal(normalizeSlug("patient1.html"), "patient1");
  assert.equal(normalizeSlug("patient1"), "patient1");
  assert.equal(normalizeSlug("patient-a_2.html"), "patient-a_2");
  assert.equal(normalizeSlug("../secret"), null);
  assert.equal(normalizeSlug(""), null);
  assert.equal(normalizeSlug("bad!slug"), null);
});

test("verifyPasscode validates configured patient and rejects wrong/unknown", () => {
  process.env.PATIENTS_CONFIG_JSON = JSON.stringify({
    patient1: "fixture-pass-one",
  });

  assert.equal(verifyPasscode("patient1", "fixture-pass-one"), true);
  assert.equal(verifyPasscode("patient1", "wrong-pass"), false);
  assert.equal(verifyPasscode("patient1", ""), false);
  assert.equal(verifyPasscode("patient2", "fixture-pass-one"), false);
});

test("session tokens are strictly scoped to slug and expire", () => {
  process.env.SESSION_SECRET = "fixture-session-secret-min-16-chars";
  const now = 1_700_000_000_000;
  const token = createSessionToken("patient1", now);

  assert.equal(verifySessionToken("patient1", token, now + 1000), true);
  assert.equal(verifySessionToken("patient2", token, now + 1000), false);
  assert.equal(
    verifySessionToken("patient1", token, now + 8 * 24 * 60 * 60 * 1000),
    false
  );
  assert.equal(verifySessionToken("patient1", `${token}tamper`, now), false);
});

test("getClientIp uses x-real-ip and ignores spoofable x-forwarded-for", () => {
  const headers = new Headers({
    "x-forwarded-for": "1.2.3.4",
    "x-real-ip": "203.0.113.10",
  });
  assert.equal(getClientIp(headers), "203.0.113.10");

  const spoofOnly = new Headers({ "x-forwarded-for": "1.2.3.4" });
  assert.equal(getClientIp(spoofOnly), "unknown");
});

test("validateMutationRequest enforces JSON Content-Type and Origin/Host match", () => {
  const badContentType = new Request("https://example.com/api/test", {
    method: "POST",
    headers: { "content-type": "text/plain" },
  });
  assert.equal(validateMutationRequest(badContentType).ok, false);

  const badOrigin = new Request("https://example.com/api/test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://evil.example",
      host: "example.com",
    },
  });
  assert.equal(validateMutationRequest(badOrigin).ok, false);

  const valid = new Request("https://example.com/api/test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://example.com",
      host: "example.com",
    },
  });
  assert.equal(validateMutationRequest(valid).ok, true);
});
