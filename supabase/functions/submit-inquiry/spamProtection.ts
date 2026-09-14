export interface InquiryContent {
  goals: string;
  interests: string;
  message: string;
}

export interface SpamAssessment {
  blocked: boolean;
  reasons: string[];
  score: number;
}

const encoder = new TextEncoder();

const URL_PATTERN = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co)\b)/i;

const SOLICITATION_PATTERNS = [
  {
    id: "automated-outreach",
    score: 5,
    pattern:
      /\b(?:automat(?:e[sd]?|ion|ed)|mass)\b.{0,45}\b(?:form submissions?|outreach|marketing)\b/i,
  },
  {
    id: "seo-pitch",
    score: 4,
    pattern:
      /\b(?:seo|backlinks?|search (?:engine|results?|rankings?)|rank(?:ed|ing)? (?:on|in) google|top of (?:google|search))\b/i,
  },
  {
    id: "marketing-service",
    score: 3,
    pattern:
      /\b(?:freelance (?:writer|designer|developer)|content (?:writer|writing)|press releases?|guest posts?|website traffic|marketing services?)\b/i,
  },
  {
    id: "sales-language",
    score: 2,
    pattern:
      /\b(?:we specialize in|business(?:es)? like yours|i can help with|new opportunities|marketing channel|only pay for successful)\b/i,
  },
  {
    id: "booking-pitch",
    score: 2,
    pattern: /\b(?:book (?:a )?(?:time|call|meeting)|calendly)\b/i,
  },
] as const;

const countSelections = (value: string) =>
  value === "" ? 0 : value.split(",").filter((item) => item.trim() !== "").length;

export function assessInquirySpam(content: InquiryContent): SpamAssessment {
  const text = content.message.trim();
  const reasons: string[] = [];
  let score = 0;

  if (URL_PATTERN.test(text)) {
    score += 2;
    reasons.push("link");
  }

  for (const signal of SOLICITATION_PATTERNS) {
    if (signal.pattern.test(text)) {
      score += signal.score;
      reasons.push(signal.id);
    }
  }

  const selectionCount = countSelections(content.goals) +
    countSelections(content.interests);
  if (selectionCount === 0) {
    score += 1;
    reasons.push("no-selections");
  } else if (selectionCount >= 9) {
    score += 2;
    reasons.push("all-selections");
  }

  return { blocked: score >= 5, reasons, score };
}

const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (value: string) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const importSigningKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign", "verify"],
  );

const signedMessage = (payload: string, clientId: string) =>
  encoder.encode(`big-al-inquiry:v1:${payload}:${clientId}`);

export async function createChallenge(
  secret: string,
  clientId: string,
  issuedAt = Date.now(),
) {
  const nonce = crypto.getRandomValues(new Uint8Array(16));
  const payload = `${issuedAt}.${toBase64Url(nonce)}`;
  const key = await importSigningKey(secret);
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, signedMessage(payload, clientId)),
  );

  return `${payload}.${toBase64Url(signature)}`;
}

export async function verifyChallenge(
  token: string,
  secret: string,
  clientId: string,
  now = Date.now(),
) {
  const [issuedAtValue, nonce, signatureValue, ...extra] = token.split(".");
  if (!issuedAtValue || !nonce || !signatureValue || extra.length > 0) return false;

  const issuedAt = Number(issuedAtValue);
  if (!Number.isSafeInteger(issuedAt)) return false;

  const age = now - issuedAt;
  if (age < 2_000 || age > 2 * 60 * 60 * 1_000) return false;

  try {
    const key = await importSigningKey(secret);
    return await crypto.subtle.verify(
      "HMAC",
      key,
      fromBase64Url(signatureValue),
      signedMessage(`${issuedAtValue}.${nonce}`, clientId),
    );
  } catch {
    return false;
  }
}
