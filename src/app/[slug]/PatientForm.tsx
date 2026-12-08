"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CopingOption, SubsectionDefinition } from "@/lib/config";
import type { MomentAnswers, PatientAnswers } from "@/lib/db";

type SaveStatus = "saved" | "saving" | "offline" | "conflict";

interface InitialState {
  version: number;
  answers: PatientAnswers;
}

interface PatientFormProps {
  slug: string;
  pageTitle: string;
  subsections: readonly SubsectionDefinition[];
  copingOptions: readonly CopingOption[];
  initialState: InitialState | null;
}

const STATUS_LABELS: Record<SaveStatus, string> = {
  saved: "נשמר",
  saving: "שומר...",
  offline: "לא מקוון — מנסה שוב",
  conflict: "נדרש רענון — התנגשות גרסאות",
};

const EMPTY_MOMENT: MomentAnswers = {
  whatHappened: "",
  firstThought: "",
  alternativeInterpretation: "",
  copingChoice: null,
};

const EMPTY_ANSWERS: PatientAnswers = {
  challenging: { ...EMPTY_MOMENT },
  successful: { ...EMPTY_MOMENT },
};

const DEBOUNCE_MS = 600;

export default function PatientForm({
  slug,
  pageTitle,
  subsections,
  copingOptions,
  initialState,
}: PatientFormProps) {
  const [unlocked, setUnlocked] = useState(initialState !== null);
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [answers, setAnswers] = useState<PatientAnswers>(
    initialState?.answers ?? EMPTY_ANSWERS
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const versionRef = useRef<number>(initialState?.version ?? 1);
  const latestAnswersRef = useRef<PatientAnswers>(
    initialState?.answers ?? EMPTY_ANSWERS
  );
  const dirtyRef = useRef(false);
  const inFlightRef = useRef(false);
  const conflictRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushSave = useCallback(
    async (keepalive: boolean = false) => {
      if (!dirtyRef.current || conflictRef.current) {
        return;
      }
      if (inFlightRef.current && !keepalive) {
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const payloadAnswers = latestAnswersRef.current;
      const expectedVersion = versionRef.current;
      dirtyRef.current = false;

      if (keepalive) {
        try {
          void fetch(`/api/patient/${slug}/state`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              expected_version: expectedVersion,
              answers: payloadAnswers,
            }),
            keepalive: true,
          });
        } catch {
          // Best-effort flush on page hide
        }
        return;
      }

      inFlightRef.current = true;
      setSaveStatus("saving");

      try {
        const res = await fetch(`/api/patient/${slug}/state`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expected_version: expectedVersion,
            answers: payloadAnswers,
          }),
        });

        if (res.status === 409) {
          conflictRef.current = true;
          setSaveStatus("conflict");
          return;
        }

        if (res.status === 401) {
          setUnlocked(false);
          setAuthError("פג תוקף החיבור. יש להזין סיסמה מחדש.");
          return;
        }

        if (!res.ok) {
          dirtyRef.current = true;
          setSaveStatus("offline");
          return;
        }

        const data = (await res.json()) as { version: number };
        versionRef.current = data.version;

        if (dirtyRef.current) {
          inFlightRef.current = false;
          void flushSave(false);
          return;
        }

        setSaveStatus("saved");
      } catch {
        dirtyRef.current = true;
        setSaveStatus("offline");
      } finally {
        inFlightRef.current = false;
      }
    },
    [slug]
  );

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushSave(true);
      }
    };

    const handlePageHide = () => {
      void flushSave(true);
    };

    const handleOnline = () => {
      if (dirtyRef.current && !conflictRef.current) {
        void flushSave(false);
      }
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current && !conflictRef.current) {
        event.preventDefault();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("online", handleOnline);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [flushSave]);

  const loadLatestState = async () => {
    const res = await fetch(`/api/patient/${slug}/state`, {
      cache: "no-store",
    });
    if (res.status === 401) {
      setUnlocked(false);
      return;
    }
    if (!res.ok) {
      throw new Error("Failed to load state");
    }
    const data = (await res.json()) as {
      version: number;
      answers: PatientAnswers;
    };
    versionRef.current = data.version;
    latestAnswersRef.current = data.answers;
    dirtyRef.current = false;
    conflictRef.current = false;
    setAnswers(data.answers);
    setSaveStatus("saved");
  };

  const handleUnlockSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!passcode.trim()) {
      setAuthError("יש להזין סיסמה");
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);

    try {
      const res = await fetch(`/api/patient/${slug}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });

      if (res.status === 429) {
        setAuthError("יותר מדי ניסיונות שגויים. נסה/י שוב בעוד 15 דקות.");
        return;
      }

      if (!res.ok) {
        setAuthError("סיסמה שגויה");
        return;
      }

      setPasscode("");
      await loadLatestState();
      setUnlocked(true);
    } catch {
      setAuthError("שגיאת תקשורת. נסה/י שוב.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const updateMoment = (
    sectionKey: keyof PatientAnswers,
    patch: Partial<MomentAnswers>
  ) => {
    const nextAnswers: PatientAnswers = {
      ...answers,
      [sectionKey]: {
        ...answers[sectionKey],
        ...patch,
      },
    };
    setAnswers(nextAnswers);
    latestAnswersRef.current = nextAnswers;

    if (conflictRef.current) {
      return;
    }

    dirtyRef.current = true;
    setSaveStatus("saving");

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      void flushSave(false);
    }, DEBOUNCE_MS);
  };

  const handleConfirmClear = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setClearing(true);
    try {
      const res = await fetch(`/api/patient/${slug}/clear`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expected_version: versionRef.current,
          confirm_clear: true,
        }),
      });

      if (res.status === 409) {
        conflictRef.current = true;
        setSaveStatus("conflict");
        setConfirmClearOpen(false);
        return;
      }

      if (res.status === 401) {
        setUnlocked(false);
        setConfirmClearOpen(false);
        return;
      }

      if (!res.ok) {
        setSaveStatus("offline");
        return;
      }

      const data = (await res.json()) as {
        version: number;
        answers: PatientAnswers;
      };
      versionRef.current = data.version;
      latestAnswersRef.current = data.answers;
      dirtyRef.current = false;
      conflictRef.current = false;
      setAnswers(data.answers);
      setSaveStatus("saved");
      setConfirmClearOpen(false);
    } catch {
      setSaveStatus("offline");
    } finally {
      setClearing(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="mockup-shell" data-bg="electric-dots">
        <main className="page-container">
          <section className="hero-card" aria-label="כניסה">
            <div className="hero-media">
              <Image
                src="/images/hero-banner.jpg"
                alt="גיבור על ומכונית מרוץ בסגנון קומיקס"
                width={1200}
                height={675}
                priority
                className="hero-img"
              />
            </div>
            <div className="hero-bar">
              <h1 className="page-title">כניסה לדף ({slug})</h1>
            </div>
          </section>

          <section className="moment-section">
            <div className="moment-body">
              <form onSubmit={handleUnlockSubmit}>
                <div className="field-group">
                  <label className="field-label" htmlFor="passcode-input">
                    סיסמה
                  </label>
                  <input
                    id="passcode-input"
                    className="text-input"
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    autoComplete="current-password"
                    disabled={authSubmitting}
                  />
                  {authError ? <p className="error-text">{authError}</p> : null}
                </div>
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={authSubmitting}
                >
                  {authSubmitting ? "בודק..." : "כניסה"}
                </button>
              </form>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="mockup-shell" data-bg="electric-dots">
      <main className="page-container">
        <section className="hero-card" aria-label="כותרת">
          <div className="hero-media">
            <Image
              src="/images/hero-banner.jpg"
              alt="גיבור על ומכונית מרוץ בסגנון קומיקס"
              width={1200}
              height={675}
              priority
              className="hero-img"
            />
          </div>
          <div className="hero-bar">
            <h1 className="page-title">{pageTitle}</h1>
          </div>
        </section>

        {saveStatus === "conflict" ? (
          <div className="conflict-banner" role="alert">
            <p>התוכן עודכן ממכשיר אחר. יש לרענן את הדף לפני שמירה נוספת.</p>
            <button
              type="button"
              className="btn"
              onClick={() => void loadLatestState()}
            >
              רענן דף
            </button>
          </div>
        ) : null}

        {subsections.map(({ key, title_he, image_src, image_alt }) => {
          const moment = answers[key];
          return (
            <section
              key={key}
              className={`moment-section moment-section--${key}`}
              aria-label={title_he}
            >
              <div className="moment-media">
                <Image
                  src={image_src}
                  alt={image_alt}
                  width={1200}
                  height={800}
                  className="moment-img"
                />
              </div>

              <div className="moment-body">
                <h2 className="moment-title">{title_he}</h2>

                <div className="field-group">
                  <label className="field-label" htmlFor={`${key}-happened`}>
                    מה קרה? (עובדות)
                  </label>
                  <textarea
                    id={`${key}-happened`}
                    className="textarea-3lines"
                    rows={3}
                    maxLength={10000}
                    disabled={saveStatus === "conflict"}
                    value={moment.whatHappened}
                    onChange={(e) =>
                      updateMoment(key, { whatHappened: e.target.value })
                    }
                    placeholder="כתוב/י כאן..."
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor={`${key}-thought`}>
                    מה המחשבה הראשונה שקפצה לי?
                  </label>
                  <textarea
                    id={`${key}-thought`}
                    className="textarea-3lines"
                    rows={3}
                    maxLength={10000}
                    disabled={saveStatus === "conflict"}
                    value={moment.firstThought}
                    onChange={(e) =>
                      updateMoment(key, { firstThought: e.target.value })
                    }
                    placeholder="כתוב/י כאן..."
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor={`${key}-alt`}>
                    איזה פירוש אחר אפשרי יכול להיות?
                  </label>
                  <textarea
                    id={`${key}-alt`}
                    className="textarea-3lines"
                    rows={3}
                    maxLength={10000}
                    disabled={saveStatus === "conflict"}
                    value={moment.alternativeInterpretation}
                    onChange={(e) =>
                      updateMoment(key, {
                        alternativeInterpretation: e.target.value,
                      })
                    }
                    placeholder="כתוב/י כאן..."
                  />
                </div>

                <div className="field-group">
                  <span className="field-label" id={`${key}-coping-label`}>
                    איך התמודדתי בארוע?
                  </span>
                  <div
                    className="checkbox-list"
                    role="group"
                    aria-labelledby={`${key}-coping-label`}
                  >
                    {copingOptions.map((option) => {
                      const checked = moment.copingChoice === option;
                      return (
                        <label
                          key={option}
                          className={`checkbox-option${checked ? " checkbox-option--checked" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={saveStatus === "conflict"}
                            onChange={() =>
                              updateMoment(key, {
                                copingChoice: checked ? null : option,
                              })
                            }
                          />
                          <span>{option}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          );
        })}

        {!confirmClearOpen ? (
          <div className="actions-row">
            <button
              type="button"
              className="btn btn-danger"
              disabled={clearing || saveStatus === "conflict"}
              onClick={() => setConfirmClearOpen(true)}
            >
              נקה דף
            </button>
          </div>
        ) : (
          <div
            className="confirm-box"
            role="alertdialog"
            aria-label="אישור מחיקה"
          >
            <p className="confirm-text">האם למחוק הכל?</p>
            <div className="actions-row">
              <button
                type="button"
                className="btn btn-danger-solid"
                disabled={clearing}
                onClick={() => void handleConfirmClear()}
              >
                {clearing ? "מוחק..." : "אישור מחיקה"}
              </button>
              <button
                type="button"
                className="btn"
                disabled={clearing}
                onClick={() => setConfirmClearOpen(false)}
              >
                ביטול
              </button>
            </div>
          </div>
        )}

        <div className="status-footer">
          <span className={`save-status save-status--${saveStatus}`}>
            {STATUS_LABELS[saveStatus]}
          </span>
        </div>
      </main>
    </div>
  );
}
