import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getCookieName, verifySessionToken } from "@/lib/auth";
import {
  isPatientConfigured,
  normalizeSlug,
  QUESTIONS,
  RATING_CONFIG,
} from "@/lib/config";
import { getState } from "@/lib/db";
import PatientForm from "./PatientForm";

export const dynamic = "force-dynamic";

export default async function PatientPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const slug = normalizeSlug(rawSlug);

  if (!slug || !isPatientConfigured(slug)) {
    notFound();
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(getCookieName(slug))?.value;
  const isAuthenticated = verifySessionToken(slug, token);

  let initialState: {
    version: number;
    answers: { q1: string; q2: string; rating: number | null };
  } | null = null;

  if (isAuthenticated) {
    const state = await getState(slug);
    initialState = {
      version: state.version,
      answers: state.answers,
    };
  }

  return (
    <PatientForm
      slug={slug}
      questions={QUESTIONS}
      ratingConfig={RATING_CONFIG}
      initialState={initialState}
    />
  );
}
