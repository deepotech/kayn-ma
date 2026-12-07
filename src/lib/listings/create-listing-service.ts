import { Prisma, PrismaClient, Listing } from '@prisma/client';
import prisma from '@/lib/db';
import { normalizeField, slugify } from '@/lib/normalization';
import { revalidatePath } from 'next/cache';
import {
    MAX_IMAGES_PER_LISTING,
    ALLOWED_IMAGE_DOMAINS,
    isAllowedImageHostname,
    isValidImageObject
} from '@/lib/listings/image-validation';

export type DbClient = Prisma.TransactionClient | PrismaClient;

const rateLimitMap = new Map<string, { count: number; timestamp: number }>();
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_CLEANUP_SIZE_THRESHOLD = 1000;
let lastRateLimitCleanupAt = 0;

function pruneExpiredRateLimits(now: number): void {
    if (
        now - lastRateLimitCleanupAt < RATE_LIMIT_WINDOW &&
        rateLimitMap.size < RATE_LIMIT_CLEANUP_SIZE_THRESHOLD
    ) {
        return;
    }
    lastRateLimitCleanupAt = now;
    rateLimitMap.forEach((entry, key) => {
        if (now - entry.timestamp > RATE_LIMIT_WINDOW) {
            rateLimitMap.delete(key);
        }
    });
}

export function getRateLimitCacheSize(): number {
    return rateLimitMap.size;
}

export function checkRateLimit(ip: string): boolean {
    // Skip rate limiting in test environment to allow integration test suites to run freely
    if (process.env.NODE_ENV === 'test' || process.env.ALLOW_TEST_AUTH === '1') return true;
    const now = Date.now();
    pruneExpiredRateLimits(now);
    const record = rateLimitMap.get(ip);
    if (!record || now - record.timestamp > RATE_LIMIT_WINDOW) {
        rateLimitMap.set(ip, { count: 1, timestamp: now });
        return true;
    }
    if (record.count >= RATE_LIMIT_MAX) return false;
    record.count++;
    return true;
}

export interface CreateListingInput {
    title?: string;
    description?: string | null;
    price: number;
    currency?: string;
    brand: string;
    carModel?: string;
    model?: string;
    brandCustom?: string;
    modelCustom?: string;
    year: number;
    mileage?: number | null;
    fuelType: string;
    transmission: string;
    bodyType: string;
    condition?: string;
    purpose?: string;
    adType?: string;
    sellerType?: string;
    agencyName?: string | null;
    city: string;
    cityCustom?: string;
    cityId?: string;
    phone?: string | null;
    whatsapp?: string | null;
    images: Array<{ url: string; publicId?: string }>;
    pricePeriod?: string | null;
    fiscalPower?: number | string;
    doors?: number | string;
    seats?: number | string;
    features?: string[];
    userId?: string | null;
    isFeatured?: boolean;
}

export interface CreateListingResult {
    success: boolean;
    listing?: Listing;
    error?: string;
}

/**
 * Domain validation specifications:
 * Allowed domains: res.cloudinary.com, firebasestorage.googleapis.com
 * Subdomain check: hostname === domain || hostname.endsWith('.' + domain)
 */
export { ALLOWED_IMAGE_DOMAINS, isAllowedImageHostname, isValidImageObject };

export function validateListingInput(
    body: CreateListingInput,
    options?: { allowEmptyPhone?: boolean }
): { isValid: boolean; error?: string } {
    if (!body) {
        return { isValid: false, error: 'No data provided' };
    }

    const numPrice = Number(body.price);
    const numYear = Number(body.year);

    // Validate images
    if (!Array.isArray(body.images) || body.images.length === 0) {
        return { isValid: false, error: 'At least one photo is required to publish a car ad' };
    }

    if (body.images.length > MAX_IMAGES_PER_LISTING) {
        return { isValid: false, error: `Maximum ${MAX_IMAGES_PER_LISTING} images allowed` };
    }

    if (!body.images.every(isValidImageObject)) {
        return { isValid: false, error: 'Invalid image format or non-permitted storage domain' };
    }

    // Validate description minimum length
    const userRawDescription = (body.description || '').trim();
    if (!userRawDescription || userRawDescription.length < 20) {
        return { isValid: false, error: 'Description must be at least 20 characters long' };
    }

    const requiredFields = ['price', 'brand', 'year', 'fuelType', 'transmission', 'bodyType'];
    for (const field of requiredFields) {
        const val = (body as any)[field];
        if (val === undefined || val === null || val === '') {
            return { isValid: false, error: `Missing required field: ${field}` };
        }
    }

    // Validate phone: mandatory for regular users, optional for admin imports if phone display was not permitted
    const rawPhone = (body.phone || '').toString().trim();
    if (rawPhone) {
        const cleanPhone = rawPhone.replace(/[\s\-\+\(\)]/g, '');
        const phoneRegex = /^0[567]\d{8}$/;
        if (!phoneRegex.test(cleanPhone)) {
            return { isValid: false, error: 'Invalid phone number format' };
        }
    } else if (!options?.allowEmptyPhone) {
        return { isValid: false, error: 'Missing required field: phone' };
    }

    if (!body.carModel && !body.model) {
        return { isValid: false, error: 'Missing required field: carModel' };
    }

    if (!body.city && !body.cityId) {
        return { isValid: false, error: 'Missing required field: city' };
    }

    // Validate Enums
    if (body.purpose && !['sale', 'rent'].includes(body.purpose)) {
        return { isValid: false, error: 'Invalid purpose value' };
    }

    if (body.sellerType && !['individual', 'agency'].includes(body.sellerType)) {
        return { isValid: false, error: 'Invalid seller type' };
    }

    if (body.condition && !['new', 'used'].includes(body.condition)) {
        return { isValid: false, error: 'Invalid condition value' };
    }

    const validFuelTypes = ['Diesel', 'Petrol', 'Hybrid', 'Electric'];
    if (body.fuelType && !validFuelTypes.includes(body.fuelType)) {
        return { isValid: false, error: 'Invalid fuel type' };
    }

    const validTransmissions = ['Manual', 'Automatic'];
    if (body.transmission && !validTransmissions.includes(body.transmission)) {
        return { isValid: false, error: 'Invalid transmission type' };
    }

    if (body.purpose === 'rent' && body.pricePeriod && !['day', 'week', 'month'].includes(body.pricePeriod)) {
        return { isValid: false, error: 'Invalid rental price period' };
    }

    const minPrice = body.purpose === 'rent' ? 100 : 1000;
    if (isNaN(numPrice) || numPrice < minPrice || numPrice > 500000000) {
        return { isValid: false, error: `Price must be between ${minPrice} and 500,000,000 DH` };
    }

    const currentYear = new Date().getFullYear();
    if (isNaN(numYear) || numYear < 1950 || numYear > currentYear + 1) {
        return { isValid: false, error: `Year must be between 1950 and ${currentYear + 1}` };
    }

    if (body.mileage !== undefined && body.mileage !== null && (body.mileage as unknown) !== '') {
        const parsedMileage = Number(body.mileage);
        if (!Number.isFinite(parsedMileage) || parsedMileage < 0 || parsedMileage > 2000000) {
            return { isValid: false, error: 'Mileage must be a valid number between 0 and 2,000,000 km' };
        }
    }

    if (body.sellerType === 'agency' && !body.agencyName) {
        return { isValid: false, error: 'Agency name is required for agency sellers' };
    }

    return { isValid: true };
}

export async function validateAndCreateListing(
    body: CreateListingInput,
    actor: { userId?: string | null; isAdmin?: boolean },
    db: DbClient = prisma
): Promise<CreateListingResult> {
    try {
        const validation = validateListingInput(body, { allowEmptyPhone: !!actor.isAdmin });
        if (!validation.isValid) {
            return { success: false, error: validation.error };
        }

        const modelValue = body.carModel || body.model || '';
        const brandStr = body.brand === 'other' ? (body.brandCustom || 'Other') : (body.brand || '');
        const modelStr = modelValue === 'other' ? (body.modelCustom || 'Other') : modelValue;
        const yearStr = body.year ? String(body.year) : '';
        
        let autoTitle = body.title?.trim();
        if (!autoTitle) {
            autoTitle = `${brandStr} ${modelStr} ${yearStr}`.trim() || 'Véhicule à vendre';
        }

        const numPrice = Number(body.price);
        const numYear = Number(body.year);
        // Schema-compatible mileage: normalize to finite non-negative integer, fallback to 0
        const rawMileage = (body.mileage !== undefined && body.mileage !== null && (body.mileage as unknown) !== '')
            ? Number(body.mileage)
            : 0;
        const numMileage = (Number.isFinite(rawMileage) && rawMileage >= 0)
            ? Math.min(2_000_000, Math.round(rawMileage))
            : 0;
        // Schema-compatible phone: clean formatting, fallback to empty string instead of null to prevent NOT NULL constraint errors
        const cleanPhone = body.phone ? (body.phone || '').toString().replace(/[\s\-\+\(\)]/g, '').trim() : '';
        const cleanWhatsapp = body.whatsapp ? body.whatsapp.toString().replace(/[\s\-\+\(\)]/g, '') : null;

        // Normalize fields
        const brandObj = normalizeField(body.brand === 'other' ? body.brandCustom : body.brand);
        const modelObj = normalizeField(modelValue === 'other' ? body.modelCustom : modelValue);
        const bodyTypeObj = normalizeField(body.bodyType);

        // Resolve or verify city
        let resolvedCityId = body.cityId;
        if (!resolvedCityId) {
            const cityObj = normalizeField(body.city === 'other' ? body.cityCustom : body.city);
            const citySlug = cityObj.slug || slugify(cityObj.label || '') || `city-${Date.now()}`;
            const cityRecord = await db.city.upsert({
                where: { slug: citySlug },
                update: {},
                create: { name: cityObj.label || citySlug, slug: citySlug }
            });
            resolvedCityId = cityRecord.id;
        }

        // Format extra features into description
        let finalDescription = (body.description || '').trim();
        const extraSpecs: string[] = [];
        if (body.fiscalPower) extraSpecs.push(`الخيل الجبائي (Puissance Fiscale): ${body.fiscalPower}`);
        if (body.doors) extraSpecs.push(`عدد الأبواب: ${body.doors}`);
        if (body.seats) extraSpecs.push(`عدد المقاعد: ${body.seats}`);
        if (Array.isArray(body.features) && body.features.length > 0) {
            extraSpecs.push(`التجهيزات والخيارات: ${body.features.join(' • ')}`);
        }
        if (extraSpecs.length > 0 && !finalDescription.includes('التجهيزات والمواصفات الإضافية')) {
            finalDescription = `${finalDescription}\n\n---\n📋 التجهيزات والمواصفات الإضافية:\n• ${extraSpecs.join('\n• ')}`;
        }

        const effectiveUserId = actor.userId || null;

        const listing = await db.listing.create({
            data: {
                purpose: body.purpose || 'sale',
                adType: body.purpose === 'rent' ? 'rental' : 'sale',
                condition: body.condition || 'used',
                sellerType: body.sellerType || 'individual',
                agencyName: body.sellerType === 'agency' ? body.agencyName : null,
                title: autoTitle,
                description: finalDescription || null,
                price: numPrice,
                pricePeriod: body.purpose === 'rent' ? (body.pricePeriod || 'day') : null,
                currency: body.currency || 'MAD',
                brandLabel: brandObj.label || body.brand || '',
                brandSlug: brandObj.slug || slugify(body.brand || '') || 'other-brand',
                carModelLabel: modelObj.label || modelValue || '',
                carModelSlug: modelObj.slug || slugify(modelValue || '') || 'other-model',
                bodyTypeLabel: bodyTypeObj.label || body.bodyType || '',
                bodyTypeSlug: bodyTypeObj.slug || slugify(body.bodyType || '') || 'other-bodytype',
                cityId: resolvedCityId,
                year: numYear,
                mileage: numMileage,
                fuelType: body.fuelType,
                transmission: body.transmission,
                images: body.images || [],
                phone: cleanPhone,
                whatsapp: cleanWhatsapp,
                userId: effectiveUserId,
                status: 'approved',
                visibility: 'public',
                isReported: false,
                reportsCount: 0,
                publishedAt: new Date(),
                isFeatured: actor.isAdmin === true ? Boolean(body.isFeatured) : false,
            }
        });

        try {
            revalidatePath('/fr');
            revalidatePath('/ar');
            revalidatePath('/fr/cars');
            revalidatePath('/ar/cars');
        } catch {
            // Ignore in non-request contexts like tests
        }

        return { success: true, listing };
    } catch (err: any) {
        console.error('[create-listing-service error]:', err);
        return { success: false, error: err?.message || 'Failed to create listing' };
    }
}
