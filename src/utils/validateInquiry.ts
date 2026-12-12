import { validateInquiryName } from "./validateInquiryName.ts";

// The edge function trims strings and counts UTF-16 code units. Keep the
// waitlist's additional two-character minimum for both names.
export const inquiryValidators = {
  fname: (value: string) => validateInquiryName(value, "First name"),
  lname: (value: string) => validateInquiryName(value, "Last name"),
  email(value: string) {
    const email = value.trim();
    if (!email) return "Email is required";
    if (email.length > 254) return "Email must be at most 254 characters";
    return /^\S+@\S+\.\S+$/.test(email) || "Enter an email address like name@example.com";
  },
  phone: (value: string) =>
    value.trim().length <= 40 || "Phone number must be at most 40 characters",
  message: (value: string) =>
    value.trim().length <= 3_000 || "Message must be at most 3,000 characters",
};

export type InquiryField = keyof typeof inquiryValidators;
