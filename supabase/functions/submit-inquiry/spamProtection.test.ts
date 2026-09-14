import assert from "node:assert/strict";
import test from "node:test";

import {
  assessInquirySpam,
  createChallenge,
  verifyChallenge,
} from "./spamProtection.ts";

test("blocks the automated form-submission pitch", () => {
  const result = assessInquirySpam({
    goals: "",
    interests: "",
    message:
      "A new platform automates website form submissions across millions of websites. It is the most effective marketing channel. Try it at https://example.com/register",
  });

  assert.equal(result.blocked, true);
  assert.ok(result.reasons.includes("automated-outreach"));
});

test("blocks the freelance writer booking pitch", () => {
  const result = assessInquirySpam({
    goals: "",
    interests: "",
    message:
      "Do you need a freelance writer? I can help with blog posts, case studies, and press releases. Book a time at https://calendly.com/example/30min",
  });

  assert.equal(result.blocked, true);
  assert.ok(result.score >= 5);
});

test("blocks the search-ranking pitch even when every checkbox is selected", () => {
  const result = assessInquirySpam({
    goals:
      "Get Stronger, Health & Longevity, Build Muscle, Athletic Performance, Lose Weight",
    interests:
      "Learn to Lift, Compete in Powerlifting, Work on Calisthenics Skills, Learn Handstands",
    message:
      "We specialize in putting businesses like yours at the top of search results. Is this something you would like to explore?",
  });

  assert.equal(result.blocked, true);
  assert.ok(result.reasons.includes("seo-pitch"));
});

test("allows a normal coaching inquiry", () => {
  const result = assessInquirySpam({
    goals: "Get Stronger",
    interests: "Learn to Lift",
    message:
      "I have been lifting for six months and would like help improving my squat technique and building a consistent program.",
  });

  assert.deepEqual(result, { blocked: false, reasons: [], score: 0 });
});

test("allows a prospective client to share a link", () => {
  const result = assessInquirySpam({
    goals: "",
    interests: "",
    message:
      "Here is a video of my current deadlift form: https://example.com/my-lift. I would love some coaching.",
  });

  assert.equal(result.blocked, false);
});

test("accepts a valid challenge only for the same client after two seconds", async () => {
  const secret = "test-secret";
  const issuedAt = 1_000_000;
  const challenge = await createChallenge(secret, "client-a", issuedAt);

  assert.equal(
    await verifyChallenge(challenge, secret, "client-a", issuedAt + 2_000),
    true,
  );
  assert.equal(
    await verifyChallenge(challenge, secret, "client-b", issuedAt + 2_000),
    false,
  );
  assert.equal(
    await verifyChallenge(challenge, secret, "client-a", issuedAt + 1_999),
    false,
  );
});

test("rejects expired or tampered challenges", async () => {
  const secret = "test-secret";
  const issuedAt = 1_000_000;
  const challenge = await createChallenge(secret, "client-a", issuedAt);

  assert.equal(
    await verifyChallenge(
      challenge,
      secret,
      "client-a",
      issuedAt + 2 * 60 * 60 * 1_000 + 1,
    ),
    false,
  );
  assert.equal(
    await verifyChallenge(`${challenge}x`, secret, "client-a", issuedAt + 2_000),
    false,
  );
});
