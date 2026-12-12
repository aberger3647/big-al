import assert from "node:assert/strict";
import test from "node:test";
import { inquiryValidators, type InquiryField } from "../src/utils/validateInquiry.ts";

// Reference the edge handler's field checks without importing its live runtime.
// A non-whitespace email needs a nonempty prefix, middle and suffix around @ and .
function serverAccepts(field: InquiryField, value: string) {
  const limits = { fname: 100, lname: 100, email: 254, phone: 40, message: 3_000 };
  if (value.length > limits[field]) return false;
  if (field === "fname" || field === "lname") return value.length > 0;
  if (field !== "email") return true;
  const at = value.indexOf("@", 1);
  const dot = value.indexOf(".", at + 2);
  return !/\s/u.test(value) && at > 0 && dot > at && dot < value.length - 1;
}

function check(field: InquiryField, value: string) {
  const shortName = (field === "fname" || field === "lname") && value.length === 1;
  const expected = serverAccepts(field, value) && !shortName;
  for (const pad of ["", "\t\u00a0\u3000\ufeff"]) {
    const result = inquiryValidators[field](pad + value + pad);
    const trace = JSON.stringify([field, value.slice(0, 12), value.length, pad]);
    assert.equal(result === true, expected, trace);
    if (!expected) assert.ok(typeof result === "string" && result.length > 0, trace);
  }
}

test("trimmed UTF-16 limits, including the waitlist's stricter name minimum", () => {
  for (const field of ["fname", "lname", "phone", "message"] as const) {
    const limit = { fname: 100, lname: 100, phone: 40, message: 3_000 }[field];
    for (const length of [0, 1, 2, limit - 1, limit, limit + 1]) {
      check(field, "x".repeat(length));
      check(field, "𠮷".repeat(Math.floor(length / 2)) + "李".repeat(length % 2));
    }
    for (const sample of ["e\u0301", "O’Neil", "李 雷", "(123) 456-7890 ext. 3"]) {
      check(field, sample);
    }
  }
});

test("whole email shape, whitespace and boundary lengths match the handler", () => {
  // All five-symbol strings over these three symbols, the shortest possible matches.
  for (let i = 0; i < 3 ** 5; i++) {
    const word = i.toString(3).padStart(5, "0").replace(/\d/g, n => "a@."[Number(n)]);
    check("email", word);
  }
  for (const sample of ["", "x@y", "x@y.z z", "z x@y.z", "x@a\u00a0b.c", "é@例.子", "x@@a.b"]) {
    check("email", sample);
  }
  for (const length of [253, 254, 255]) {
    check("email", "x".repeat(length - 4) + "@a.b");
  }
});

test("a required value, bad format and excessive length give different guidance", () => {
  assert.match(String(inquiryValidators.email("  ")), /required/);
  assert.match(String(inquiryValidators.email("a@b")), /name@example\.com/);
  assert.match(String(inquiryValidators.email("x".repeat(251) + "@a.b")), /254/);
  assert.match(String(inquiryValidators.phone("x".repeat(41))), /40/);
  assert.match(String(inquiryValidators.message("x".repeat(3_001))), /3,000/);
});
