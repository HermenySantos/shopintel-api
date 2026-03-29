export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export function requireString(value: unknown, name: string, maxLen = 2048): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ValidationError(`${name} is required and must be a non-empty string`);
  }
  if (value.length > maxLen) {
    throw new ValidationError(`${name} exceeds maximum length of ${maxLen}`);
  }
  return value;
}

export function optionalInt(
  value: unknown,
  name: string,
  min: number,
  max: number,
  fallback: number,
): number {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`${name} must be an integer between ${min} and ${max}`);
  }
  return n;
}

export function requireStoreUrl(value: unknown, name: string): string {
  const s = requireString(value, name, 500);
  const cleaned = s.replace(/\/+$/, "");
  try {
    const u = new URL(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error("bad protocol");
    }
    return u.origin;
  } catch {
    throw new ValidationError(`${name} must be a valid store URL (e.g., store.myshopify.com or custom-domain.com)`);
  }
}
