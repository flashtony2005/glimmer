import type { Volunteer } from './types';

/**
 * Strip whitespace, hyphens, and +86 prefix to normalize Chinese mobile numbers.
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('86')) {
    return digits.slice(2);
  }
  return digits;
}

/**
 * Validate standard 11-digit mainland China mobile phone number.
 */
export function isValidPhone(raw: string): boolean {
  const phone = normalizePhone(raw);
  return /^1[3-9]\d{9}$/.test(phone);
}

/**
 * Mask middle 4 digits for PII protection on public / kiosk displays.
 */
export function maskPhone(phone: string): string {
  const normalized = normalizePhone(phone);
  if (normalized.length !== 11) {
    return phone;
  }
  return `${normalized.slice(0, 3)}****${normalized.slice(7)}`;
}

/**
 * Generate next sequential volunteer short code (e.g. V-001, V-002).
 */
export function generateNextVolunteerCode(volunteers: Volunteer[]): string {
  let maxNum = 0;
  for (const v of volunteers) {
    const match = /^V-(\d+)$/i.exec(v.code);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `V-${String(next).padStart(3, '0')}`;
}

/**
 * Generate a 6-digit numeric check-in code.
 */
export function generateSixDigitCode(randomFn: () => number = Math.random): string {
  const num = Math.floor(100000 + randomFn() * 900000);
  return String(num);
}

/**
 * Find exact volunteer by normalized phone number.
 */
export function findVolunteerByPhone(
  volunteers: Volunteer[],
  rawPhone: string,
): Volunteer | undefined {
  const normalized = normalizePhone(rawPhone);
  if (!normalized) return undefined;
  return volunteers.find((v) => v.phone === normalized);
}

/**
 * Three-layer lightweight identity search for Kiosk / self check-in:
 * matches by full phone, last-4 phone digits, volunteer short code (V-001), or name substring.
 */
export function matchVolunteersByQuery(
  volunteers: Volunteer[],
  rawQuery: string,
): Volunteer[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const lower = query.toLowerCase();
  const digits = query.replace(/\D/g, '');

  return volunteers.filter((v) => {
    if (v.code.toLowerCase() === lower || v.code.toLowerCase().includes(lower)) {
      return true;
    }
    if (v.name.toLowerCase().includes(lower)) {
      return true;
    }
    if (digits.length >= 4 && v.phone.endsWith(digits)) {
      return true;
    }
    if (digits.length >= 4 && v.phone.includes(digits)) {
      return true;
    }
    return false;
  });
}
