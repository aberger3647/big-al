export function validateInquiryName(value: string, label: "First name" | "Last name") {
  const name = value.trim();
  if (!name) return `${label} is required`;
  if (name.length < 2) return `${label} must be at least 2 characters`;
  if (name.length > 100) return `${label} must be at most 100 characters`;
  return true;
}
