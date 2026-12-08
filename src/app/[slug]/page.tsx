import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getCookieName, verifySessionToken } from "@/lib/auth";
import {
  COPING_OPTIONS,
  isPatientConfigured,
  normalizeSlug,
  PAGE_TITLE_HE,
  SUBSECTIONS,
} from "@/lib/config";
import { getState, type PatientAnswers } from "@/lib/db";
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
    answers: PatientAnswers;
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
      pageTitle={PAGE_TITLE_HE}
      subsections={SUBSECTIONS}
      copingOptions={COPING_OPTIONS}
      initialState={initialState}
    />
  );
}
