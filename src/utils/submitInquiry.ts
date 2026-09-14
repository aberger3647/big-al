// Posts a contact-form submission to the self-hosted Supabase `submit-inquiry`
// edge function. Mirrors moongazing's src/utils/emailService.ts: a plain fetch,
// no @supabase/supabase-js dependency (the form is the app's only backend call).
// Config comes from build-time VITE_* env vars.
export interface InquiryPayload {
  fname: string;
  lname: string;
  email: string;
  phone: string;
  goals: string;
  interests: string;
  message: string;
  "bot-field": string;
  challenge: string;
}

interface InquiryChallengeResult {
  challenge?: string;
  error?: string;
}

const getFunctionConfig = () => {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  return {
    anonKey,
    endpoint: baseUrl
      ? `${baseUrl.replace(/\/$/, "")}/functions/v1/submit-inquiry`
      : undefined,
  };
};

const authHeaders = (anonKey: string | undefined): Record<string, string> =>
  anonKey ? { apikey: anonKey, Authorization: `Bearer ${anonKey}` } : {};

export async function getInquiryChallenge(): Promise<InquiryChallengeResult> {
  const { anonKey, endpoint } = getFunctionConfig();
  if (!endpoint) {
    console.error("getInquiryChallenge: VITE_SUPABASE_URL is not set");
    return { error: "Form is not configured" };
  }

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: authHeaders(anonKey),
      cache: "no-store",
    });
    const data = await response.json().catch(() => null);

    if (response.ok && typeof data?.challenge === "string") {
      return { challenge: data.challenge };
    }

    return { error: data?.error ?? "Could not prepare form" };
  } catch (err) {
    console.error("getInquiryChallenge error:", err);
    return { error: "Network error" };
  }
}

export async function submitInquiry(
  payload: InquiryPayload,
): Promise<{ success: boolean; error?: string }> {
  const { anonKey, endpoint } = getFunctionConfig();
  if (!endpoint) {
    console.error("submitInquiry: VITE_SUPABASE_URL is not set");
    return { success: false, error: "Form is not configured" };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Sent when available so the request also satisfies an API gateway that
        // requires an apikey; harmless when the function is fully public.
        ...authHeaders(anonKey),
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      return { success: true };
    }

    const data = await response.json().catch(() => null);
    return { success: false, error: data?.error ?? "Submission failed" };
  } catch (err) {
    console.error("submitInquiry error:", err);
    return { success: false, error: "Network error" };
  }
}
