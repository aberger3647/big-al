import assert from "node:assert/strict";
import test from "node:test";
import { validateInquiryName } from "../src/utils/validateInquiryName.ts";

test("blank names show the required error for the corresponding field", () => {
  assert.equal(validateInquiryName("", "First name"), "First name is required");
  assert.equal(validateInquiryName("  \u00a0 ", "Last name"), "Last name is required");
});

test("padding cannot satisfy the two-character minimum", () => {
  assert.equal(
    validateInquiryName(" A ", "First name"),
    "First name must be at least 2 characters",
  );
  assert.equal(validateInquiryName(" Ab ", "First name"), true);
});

test("the 100-character limit applies after trimming, as on the server", () => {
  const limit = "Z".repeat(100);
  assert.equal(validateInquiryName(` ${limit} `, "Last name"), true);
  assert.equal(
    validateInquiryName(limit + "Z", "Last name"),
    "Last name must be at most 100 characters",
  );
});
