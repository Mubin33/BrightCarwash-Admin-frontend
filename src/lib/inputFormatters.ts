/**
 * Formats a raw digit string into US phone format: (XXX) XXX-XXXX
 * Always assumes +1 country code (not stored in the visible input).
 */
export function formatUSPhoneNumber(value: string): string {
    const digits = value.replace(/\D/g, "").slice(0, 10);

    const len = digits.length;

    if (len === 0) return "";
    if (len < 4) return `(${digits}`;
    if (len < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
}

/**
 * Strips formatting and returns raw 10-digit string (no +1, no symbols).
 */
export function getRawPhoneDigits(formatted: string): string {
    return formatted.replace(/\D/g, "").slice(0, 10);
}

/**
 * Returns the full format to send to backend: +1XXXXXXXXXX
 */
export function toBackendPhoneFormat(formatted: string): string {
    const digits = getRawPhoneDigits(formatted);
    return digits ? `+1${digits}` : "";
}

/** Shown when a lead form's phone number is not valid (A-25). */
export const LEAD_PHONE_HINT =
    "Enter a valid phone number: 10 digits for a US number, or + and the country code for another country.";

/**
 * Normalizes a phone number typed into a lead form to the format the backend stores (A-25).
 * - Without "+" it is a US number, the business's country: 10 digits, or 11 starting with the
 *   country code 1, in any punctuation. "3125550100" and "(312) 555-0100" become "+13125550100",
 *   the format website leads are saved in.
 * - With "+" it keeps its own country code: spaces, dots, dashes and brackets are dropped and it
 *   must be a valid E.164 number (a country code not starting with 0, 7 to 15 digits in all).
 *   "+44 20 7946 0958" becomes "+442079460958".
 * A +1 number needs 10 digits after the 1 and an area code starting with 2 to 9.
 * Returns null when the input is not a valid number.
 */
export function toLeadPhoneFormat(input: string): string | null {
    const trimmed = input.trim();
    const international = trimmed.startsWith("+");
    const body = international ? trimmed.slice(1) : trimmed;
    if (!/^[\d\s().-]+$/.test(body)) return null;

    let digits = body.replace(/\D/g, "");
    if (international && !digits.startsWith("1")) {
        return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
    }
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    return /^[2-9]\d{9}$/.test(digits) ? toBackendPhoneFormat(digits) : null;
}

/**
 * For pre-filling the input from a backend value like "+1XXXXXXXXXX" or "XXXXXXXXXX".
 */
export function fromBackendPhoneFormat(backendValue: string): string {
    if (!backendValue) return "";
    const digits = backendValue.replace(/\D/g, "").replace(/^1/, "").slice(0, 10);
    return formatUSPhoneNumber(digits);
}

/**
 * Allows only letters, spaces, hyphens, and apostrophes (for names like O'Brien, Anne-Marie).
 */
export function sanitizeNameInput(value: string): string {
    return value.replace(/[^a-zA-Z\s'-]/g, "");
}