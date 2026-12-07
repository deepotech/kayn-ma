import { isValidHttpsImageUrl } from '@/lib/listings/image-validation';

export const AGENCY_LIMITS = {
    NAME_MIN: 2,
    NAME_MAX: 120,
    CITY_MAX: 100,
    ADDRESS_MIN: 3,
    ADDRESS_MAX: 250,
    PHONE_MIN: 5,
    PHONE_MAX: 30,
    EMAIL_MAX: 254,
    WEBSITE_MAX: 500,
    DESCRIPTION_MAX: 2000,
    APPROX_VEHICLES_MAX: 50,
} as const;

export type FieldResult<T> =
    | { ok: true; provided: boolean; value: T }
    | { ok: false; error: string };

export function validateStringField(
    value: unknown,
    fieldName: string,
    opts: { required?: boolean; minLength?: number; maxLength: number }
): FieldResult<string | null | undefined> {
    if (value === undefined) {
        if (opts.required) {
            return { ok: false, error: `${fieldName} is required.` };
        }
        return { ok: true, provided: false, value: undefined };
    }

    if (value === null) {
        if (opts.required) {
            return { ok: false, error: `${fieldName} is required.` };
        }
        return { ok: true, provided: true, value: null };
    }

    if (typeof value !== 'string') {
        return { ok: false, error: `${fieldName} must be a string.` };
    }

    const trimmed = value.trim();
    if (!trimmed) {
        if (opts.required) {
            return { ok: false, error: `${fieldName} is required.` };
        }
        return { ok: true, provided: true, value: null };
    }

    if (opts.minLength !== undefined && trimmed.length < opts.minLength) {
        return { ok: false, error: `${fieldName} must be at least ${opts.minLength} characters.` };
    }

    if (trimmed.length > opts.maxLength) {
        return { ok: false, error: `${fieldName} must be at most ${opts.maxLength} characters.` };
    }

    return { ok: true, provided: true, value: trimmed };
}

export function validateOptionalWebsite(value: unknown): FieldResult<string | null | undefined> {
    const strRes = validateStringField(value, 'Website', { maxLength: AGENCY_LIMITS.WEBSITE_MAX });
    if (!strRes.ok) return strRes;
    if (!strRes.provided || !strRes.value) return strRes;

    try {
        const parsed = new URL(strRes.value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return { ok: false, error: 'Website must be a valid HTTP or HTTPS URL.' };
        }
        if (parsed.username || parsed.password || !parsed.hostname) {
            return { ok: false, error: 'Website must be a valid HTTP or HTTPS URL.' };
        }
        return { ok: true, provided: true, value: strRes.value };
    } catch {
        return { ok: false, error: 'Website must be a valid HTTP or HTTPS URL.' };
    }
}

export function validateOptionalImageUrl(value: unknown, fieldName: string): FieldResult<string | null | undefined> {
    if (value === undefined) {
        return { ok: true, provided: false, value: undefined };
    }
    if (value === null) {
        return { ok: true, provided: true, value: null };
    }
    if (typeof value !== 'string') {
        return { ok: false, error: `${fieldName} must be a string URL.` };
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, provided: true, value: null };
    }
    if (!isValidHttpsImageUrl(trimmed)) {
        return { ok: false, error: `${fieldName} must be a valid HTTPS image URL.` };
    }
    return { ok: true, provided: true, value: trimmed };
}
