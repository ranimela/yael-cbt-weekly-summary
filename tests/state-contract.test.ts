import assert from "node:assert/strict";
import test from "node:test";
import { createSessionToken, getCookieName } from "../src/lib/auth";
import {
  resolveAuthorizedPatient,
  validateClearPayload,
  validateSavePayload,
} from "../src/lib/validation";

const VALID_MOMENT = {
  whatHappened: "שיחקתי בהפסקה",
  firstThought: "לא ירצו לשחק איתי",
  alternativeInterpretation: "אולי הם פשוט לא שמו לב",
  copingChoice: "אני גאה בעצמי",
};

test("validateSavePayload enforces version, string lengths, and valid copingChoice", () => {
  const valid = validateSavePayload({
    expected_version: 1,
    answers: {
      challenging: VALID_MOMENT,
      successful: {
        whatHappened: "",
        firstThought: "",
        alternativeInterpretation: "",
        copingChoice: null,
      },
    },
  });
  assert.equal(valid.ok, true);

  assert.equal(
    validateSavePayload({
      expected_version: 0,
      answers: { challenging: VALID_MOMENT, successful: VALID_MOMENT },
    }).ok,
    false
  );
  assert.equal(
    validateSavePayload({
      expected_version: 1,
      answers: {
        challenging: { ...VALID_MOMENT, copingChoice: "אפשרות לא תקינה" },
        successful: VALID_MOMENT,
      },
    }).ok,
    false
  );
  assert.equal(
    validateSavePayload({
      expected_version: 1,
      answers: {
        challenging: { ...VALID_MOMENT, whatHappened: "a".repeat(10001) },
        successful: VALID_MOMENT,
      },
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
    p1: "fixture-pass-1",
    p2: "fixture-pass-2",
  });
  process.env.SESSION_SECRET = "fixture-session-secret-min-16-chars";

  const unknownReq = new Request("https://example.com/api/patient/unknown/state");
  const unknownRes = resolveAuthorizedPatient(unknownReq, "unknown");
  assert.equal(unknownRes.ok, false);
  if (!unknownRes.ok) {
    assert.equal(unknownRes.response.status, 404);
  }

  const p1Token = createSessionToken("p1");
  const crossReq = new Request("https://example.com/api/patient/p2/state", {
    headers: {
      cookie: `${getCookieName("p1")}=${encodeURIComponent(p1Token)}`,
    },
  });
  const crossRes = resolveAuthorizedPatient(crossReq, "p2");
  assert.equal(crossRes.ok, false);
  if (!crossRes.ok) {
    assert.equal(crossRes.response.status, 401);
  }

  const validReq = new Request("https://example.com/api/patient/p1.html/state", {
    headers: {
      cookie: `${getCookieName("p1")}=${encodeURIComponent(p1Token)}`,
    },
  });
  const validRes = resolveAuthorizedPatient(validReq, "p1.html");
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.slug, "p1");
  }
});
