/**
 * Listing Description Sanitizer
 * 
 * Ensures public listing descriptions NEVER leak personal information,
 * phone numbers, WhatsApp numbers, email addresses, or contact instructions.
 * Preserves all genuine vehicle specifications and attributes.
 */

// Moroccan phone regexes: 0[5-7] followed by 8 digits (with optional spaces, dots, dashes)
// or +212 / 00212 prefixes
const MOROCCAN_PHONE_REGEX = /(?:(?:\+|00)212[\s.-]*|0)[5-7](?:[\s.-]*\d){8}\b/gi;

// Generic international phone numbers (e.g. +33, +1, or sequences of 8-12 digits separated by spaces/dashes)
const GENERIC_PHONE_REGEX = /(?:\+\d{1,3}[\s.-]*)?(?:\(?\d{2,4}\)?[\s.-]*){2,5}\d{2,4}\b/g;

// WhatsApp direct links or URL schemes
const WHATSAPP_URL_REGEX = /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send\?phone=|chat\.whatsapp\.com)\/[a-zA-Z0-9_\-?=&]+/gi;

// Email addresses
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;

// Any standard web URLs
const GENERIC_URL_REGEX = /https?:\/\/[^\s]+/gi;

// Contact prompt keywords in French, Arabic, Darija and English
const CONTACT_PHRASES: RegExp[] = [
    // French
    /(?:pour\s+(?:plus\s+d['’]?(?:info(?:rmation)?s?|détails?)|toute\s+info)|veuillez\s+contacter|contactez[- ]moi|appelez[- ]moi|joignable|disponible\s+sur|numéro(?:\s+de\s+téléphone)?|tél|tel|gsm|fixe|whatsapp|inbox|curieux\s+s['’]abstenir|intermédiaire\s+s['’]abstenir|samsar\s+(?:non|s['’]abstenir)|samssar)\b[^\n.,;]*/gi,
    // Arabic & Darija
    /(?:للمزيد\s+من\s+(?:المعلومات|التفاصيل)|المرجو\s+الاتصال|تواصلوا?\s+معي|اتصلوا?|اتصل\s+على|رقم\s+(?:الهاتف|الواتساب|النمرة)|نمرة\s+التلفون|التلفون|الهاتف|واتساب|واتس|خاص|انبوكس|السمسار\s+(?:لا|بلاش)|سمسار\s+لا)[^\n.,;]*/gi,
];

/**
 * Sanitizes raw text intended for public listing descriptions.
 * Removes phone numbers, WhatsApp links, emails, and contact prompts.
 */
export function sanitizeListingDescription(rawText: string | null | undefined): string {
    if (!rawText || typeof rawText !== 'string') {
        return '';
    }

    let text = rawText;

    // 1. Remove URLs & WhatsApp links
    text = text.replace(WHATSAPP_URL_REGEX, ' ');
    text = text.replace(GENERIC_URL_REGEX, ' ');

    // 2. Remove Emails
    text = text.replace(EMAIL_REGEX, ' ');

    // 3. Remove Contact Call-to-Actions (phrases like "contactez-moi au...", "اتصل على...")
    for (const phraseRegex of CONTACT_PHRASES) {
        text = text.replace(phraseRegex, ' ');
    }

    // 4. Remove Moroccan Phone Numbers
    text = text.replace(MOROCCAN_PHONE_REGEX, ' ');

    // 5. Remove any remaining generic phone-like digit clusters (e.g. "06 12 34 56 78" or "+212612345678")
    // Only strip digit clusters if they contain at least 8 digits
    text = text.replace(/(?:(?:\+|00)\d{1,3}[\s.-]*)?(?:\d[\s.-]*){8,14}\d/g, (match) => {
        const digitCount = match.replace(/\D/g, '').length;
        return digitCount >= 8 ? ' ' : match;
    });

    // 6. Clean up trailing punctuation, duplicate spaces, empty lines
    const cleanedLines = text
        .split('\n')
        .map(line => {
            let l = line.trim();
            // Remove lingering leading/trailing punctuation left over from stripped tokens (e.g. ":", "-", "/")
            l = l.replace(/^[:\-–—/|•,;\s]+/, '').replace(/[:\-–—/|•,;\s]+$/, '');
            // Collapse multiple spaces
            return l.replace(/\s{2,}/g, ' ').trim();
        })
        .filter(line => line.length > 0);

    return cleanedLines.join('\n');
}
