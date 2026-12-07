import { isValidImageObject, MAX_IMAGES_PER_LISTING } from '@/lib/listings/image-validation';

export const VALID_VEHICLE_STATUSES = ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'HIDDEN'] as const;
export type VehicleStatus = (typeof VALID_VEHICLE_STATUSES)[number];

export const VEHICLE_LIMITS = {
    BRAND_MAX: 100,
    MODEL_MAX: 100,
    SHORT_FIELD_MAX: 50,
    COLOR_MAX: 50,
    DESCRIPTION_MAX: 2000,
    PRICE_NOTES_MAX: 500,
    MAX_IMAGES: MAX_IMAGES_PER_LISTING,
    MIN_YEAR: 1990,
    SEASON_PRICING_MAX_BYTES: 4096,
} as const;

export type ValidationResult<T> =
    | { ok: true; value: T }
    | { ok: false; error: string };

export function parseStrictFiniteNumber(value: unknown): number | null {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

export function parseStrictInteger(value: unknown): number | null {
    const num = parseStrictFiniteNumber(value);
    if (num === null || !Number.isSafeInteger(num)) return null;
    return num;
}

export function validateVehicleStatus(value: unknown): ValidationResult<VehicleStatus> {
    if (typeof value !== 'string' || !VALID_VEHICLE_STATUSES.includes(value as VehicleStatus)) {
        return {
            ok: false,
            error: `Invalid status. Must be one of: ${VALID_VEHICLE_STATUSES.join(', ')}`,
        };
    }
    return { ok: true, value: value as VehicleStatus };
}

export function validateVehicleImages(value: unknown): ValidationResult<Array<{ url: string; publicId?: string }>> {
    if (!Array.isArray(value)) {
        return { ok: false, error: 'Images must be an array.' };
    }
    if (value.length > VEHICLE_LIMITS.MAX_IMAGES) {
        return { ok: false, error: `Maximum ${VEHICLE_LIMITS.MAX_IMAGES} images allowed.` };
    }
    if (!value.every(isValidImageObject)) {
        return { ok: false, error: 'Invalid image format or non-permitted storage domain.' };
    }
    return { ok: true, value };
}

export function validateRequiredVehicleText(
    value: unknown,
    fieldName: string,
    maxLength: number
): ValidationResult<string> {
    if (typeof value !== 'string') {
        return { ok: false, error: `${fieldName} must be a non-empty string.` };
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: false, error: `${fieldName} is required.` };
    }
    if (trimmed.length > maxLength) {
        return { ok: false, error: `${fieldName} must be at most ${maxLength} characters.` };
    }
    return { ok: true, value: trimmed };
}

export function validateOptionalVehicleText(
    value: unknown,
    fieldName: string,
    maxLength: number
): ValidationResult<string | null> {
    if (value === null || value === '') {
        return { ok: true, value: null };
    }
    if (typeof value !== 'string') {
        return { ok: false, error: `${fieldName} must be a string.` };
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, value: null };
    }
    if (trimmed.length > maxLength) {
        return { ok: false, error: `${fieldName} must be at most ${maxLength} characters.` };
    }
    return { ok: true, value: trimmed };
}

export function validateVehicleYear(value: unknown): ValidationResult<number> {
    const parsed = parseStrictInteger(value);
    const maxYear = new Date().getFullYear() + 1;
    if (parsed === null || parsed < VEHICLE_LIMITS.MIN_YEAR || parsed > maxYear) {
        return { ok: false, error: `Invalid year. Must be an integer between ${VEHICLE_LIMITS.MIN_YEAR} and ${maxYear}.` };
    }
    return { ok: true, value: parsed };
}

export function validatePositivePrice(value: unknown, fieldName: string): ValidationResult<number> {
    const parsed = parseStrictFiniteNumber(value);
    if (parsed === null || parsed <= 0) {
        return { ok: false, error: `${fieldName} must be a positive finite number.` };
    }
    return { ok: true, value: parsed };
}

export function validateOptionalNonNegativeNumber(
    value: unknown,
    fieldName: string
): ValidationResult<number | null> {
    if (value === null || value === '') {
        return { ok: true, value: null };
    }
    const parsed = parseStrictFiniteNumber(value);
    if (parsed === null || parsed < 0) {
        return { ok: false, error: `${fieldName} must be a non-negative finite number.` };
    }
    return { ok: true, value: parsed };
}

export function validateBoundedInteger(
    value: unknown,
    fieldName: string,
    min: number,
    max: number
): ValidationResult<number> {
    const parsed = parseStrictInteger(value);
    if (parsed === null || parsed < min || parsed > max) {
        return { ok: false, error: `${fieldName} must be an integer between ${min} and ${max}.` };
    }
    return { ok: true, value: parsed };
}

export function validateOptionalBoundedInteger(
    value: unknown,
    fieldName: string,
    min: number,
    max: number
): ValidationResult<number | null> {
    if (value === null || value === '') {
        return { ok: true, value: null };
    }
    return validateBoundedInteger(value, fieldName, min, max);
}

export function validateSeasonPricing(value: unknown): ValidationResult<Record<string, number> | null> {
    if (value === null) {
        return { ok: true, value: null };
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
        return { ok: false, error: 'seasonPricing must be an object mapping season names to non-negative prices.' };
    }

    const normalized: Record<string, number> = {};
    for (const [key, rawPrice] of Object.entries(value as Record<string, unknown>)) {
        const trimmedKey = key.trim();
        if (!trimmedKey || trimmedKey.length > 50) {
            return { ok: false, error: 'seasonPricing keys must be 1 to 50 characters.' };
        }
        const parsedPrice = parseStrictFiniteNumber(rawPrice);
        if (parsedPrice === null || parsedPrice < 0) {
            return { ok: false, error: `seasonPricing["${trimmedKey}"] must be a non-negative finite number.` };
        }
        normalized[trimmedKey] = parsedPrice;
    }

    if (Buffer.byteLength(JSON.stringify(normalized), 'utf8') > VEHICLE_LIMITS.SEASON_PRICING_MAX_BYTES) {
        return { ok: false, error: `seasonPricing exceeds maximum size of ${VEHICLE_LIMITS.SEASON_PRICING_MAX_BYTES} bytes.` };
    }

    return { ok: true, value: normalized };
}
