/**
 * Bangladesh mobile numbers. Stored as 8801XXXXXXXXX (13 digits, no plus),
 * the format Supabase Auth uses for phone users.
 * Valid operator prefixes: 013–019.
 */
const BD_MOBILE = /^8801[3-9]\d{8}$/;

export function normalizeBdPhone(input: string): string | null {
  const bnDigits = "০১২৩৪৫৬৭৮৯";
  let digits = input.replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d))).replace(/\D/g, "");
  if (digits.startsWith("01") && digits.length === 11) digits = "88" + digits;
  else if (digits.startsWith("1") && digits.length === 10) digits = "880" + digits;
  return BD_MOBILE.test(digits) ? digits : null;
}

/** 8801712345678 -> 01712-345678 for display. */
export function formatBdPhone(normalized: string): string {
  const local = normalized.startsWith("88") ? normalized.slice(2) : normalized;
  return `${local.slice(0, 5)}-${local.slice(5)}`;
}

export const OTP_LENGTH = 6;
export function isOtpShape(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}

/** Login name: a Bangladesh mobile number or an email address. */
export type LoginId = { kind: "phone"; value: string } | { kind: "email"; value: string };

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

export function parseLoginId(input: string): LoginId | null {
  const raw = input.trim();
  if (raw.includes("@")) {
    const email = raw.toLowerCase();
    return EMAIL.test(email) && email.length <= 200 ? { kind: "email", value: email } : null;
  }
  const phone = normalizeBdPhone(raw);
  return phone ? { kind: "phone", value: phone } : null;
}

export const PASSWORD_MIN = 8;

/** At least 8 characters with a letter and a digit. Returns an error code or null. */
export function passwordProblem(password: string, confirm?: string): "short" | "weak" | "mismatch" | null {
  if (password.length < PASSWORD_MIN || password.length > 72) return "short";
  if (!/\p{L}/u.test(password) || !/[0-9০-৯]/.test(password)) return "weak";
  if (confirm !== undefined && password !== confirm) return "mismatch";
  return null;
}

/** A short device name from the browser's user agent, e.g. "Android · Chrome". */
export function deviceLabel(userAgent: string): string {
  const ua = userAgent || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${os} · ${browser}` : os;
}
