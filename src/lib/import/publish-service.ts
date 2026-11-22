import prisma from '@/lib/db';
import { validateAndCreateListing } from '@/lib/listings/create-listing-service';
import { computeConsentDataFingerprint } from '@/lib/import/consent-service';
import { sanitizeListingDescription } from '@/lib/import/sanitize-description';
import { carCatalog } from '@/constants/car-brands-models';
import { revalidatePath } from 'next/cache';
import { isVehicleImportEnabled } from '@/lib/import/feature-guard';

export interface PublishResult {
    success: boolean;
    listingId?: string;
    error?: string;
    code?: string;
}

const revalidateListingPaths = (listingId: string) => {
    try {
        ['ar', 'fr'].forEach(locale => {
            revalidatePath(`/${locale}`);
            revalidatePath(`/${locale}/cars`);
            revalidatePath(`/${locale}/cars/${listingId}`);
        });
    } catch {
        // Safe to ignore in non-web/test contexts
    }
};

export async function publishVehicleImport(importId: string, adminFirebaseUid: string): Promise<PublishResult> {
    if (!isVehicleImportEnabled()) {
        return {
            success: false,
            error: 'Vehicle import is temporarily disabled pending database migration.',
            code: 'FEATURE_DISABLED'
        };
    }

    try {
        const result = await prisma.$transaction(async (tx) => {
            // 1. Concurrency-Safe PostgreSQL Row-Level Lock
            try {
                await tx.$executeRaw`SELECT id FROM "VehicleImport" WHERE id = ${importId} FOR UPDATE`;
            } catch {
                // Non-Postgres fallback
            }

            // 2. Fetch fresh import record inside locked transaction
            const item = await tx.vehicleImport.findUnique({
                where: { id: importId },
                include: { publishedListing: true }
            });

            if (!item) {
                return { success: false, error: 'Vehicle import record not found', code: 'NOT_FOUND' };
            }

            // 3. Strict Consent & Verification Checks
            if (item.consentStatus !== 'GRANTED') {
                return { success: false, error: 'Explicit seller consent must be GRANTED before publication', code: 'CONSENT_REQUIRED' };
            }

            if (!item.verifiedPhone) {
                return { success: false, error: 'Seller phone ownership must be verified before publication', code: 'PHONE_NOT_VERIFIED' };
            }

            if (!item.permittedListingUsage || !item.permittedImageUsage) {
                return { success: false, error: 'Both listing publication and image publication permissions must be explicitly granted before publication', code: 'GRANULAR_CONSENT_MISSING' };
            }

            // 4. Consent Fingerprint Validation (Mandatory & Non-Bypassable)
            if (!item.consentDataHash) {
                return {
                    success: false,
                    error: 'Consent data fingerprint is missing. Consent must be granted on the full vehicle dataset before publication.',
                    code: 'MISSING_CONSENT_FINGERPRINT'
                };
            }

            const uploadedImagesForCheck = (item.uploadedImages as any[]) || [];
            const currentFingerprint = computeConsentDataFingerprint({
                brand: item.extractedBrand,
                model: item.extractedModel,
                year: item.extractedYear,
                price: item.extractedPrice,
                mileage: item.extractedMileage,
                fuelType: item.extractedFuelType,
                transmission: item.extractedTransmission,
                bodyType: item.extractedBodyType,
                condition: item.extractedCondition,
                cityId: item.extractedCityId,
                description: item.extractedDescription,
                images: uploadedImagesForCheck,
                phone: item.verifiedPhone || item.sellerPhone,
                whatsapp: item.sellerWhatsapp,
            });

            if (currentFingerprint !== item.consentDataHash) {
                return {
                    success: false,
                    error: 'Vehicle data has been modified since the seller granted consent. Fresh consent is required before publication.',
                    code: 'CONSENT_DATA_MISMATCH'
                };
            }

            // 5. Strict Zero-Invention Mandatory Field Validation
            const extractedBrand = item.extractedBrand;
            const extractedModel = item.extractedModel;
            const extractedYear = item.extractedYear;
            const extractedPrice = item.extractedPrice;
            const extractedFuelType = item.extractedFuelType;
            const extractedTransmission = item.extractedTransmission;
            const extractedBodyType = item.extractedBodyType;
            const extractedCondition = item.extractedCondition;
            const extractedCityId = item.extractedCityId;

            const missingFields: string[] = [];
            if (!extractedBrand) missingFields.push('brand');
            if (!extractedModel) missingFields.push('model');
            if (!extractedYear) missingFields.push('year');
            if (!extractedPrice) missingFields.push('price');
            if (!extractedFuelType) missingFields.push('fuelType');
            if (!extractedTransmission) missingFields.push('transmission');
            if (!extractedBodyType) missingFields.push('bodyType');
            if (!extractedCondition) missingFields.push('condition');
            if (!extractedCityId) missingFields.push('city');

            const images = (item.uploadedImages as any[]) || [];
            const approvedImages = images.filter(img => img && img.selected !== false);
            if (approvedImages.length === 0) {
                missingFields.push('images');
            }

            // Sanitized description guarantee: never leak phone numbers or contact phrases
            const cleanDescription = sanitizeListingDescription(item.extractedDescription || '').trim();
            if (!cleanDescription || cleanDescription.length < 20) {
                missingFields.push('description (min 20 chars of sanitized seller vehicle details)');
            }

            if (missingFields.length > 0 || !extractedBrand || !extractedModel || !extractedYear || !extractedPrice || !extractedFuelType || !extractedTransmission || !extractedBodyType || !extractedCondition || !extractedCityId) {
                return {
                    success: false,
                    error: `Missing mandatory vehicle fields: ${missingFields.join(', ')}. Manual admin completion is required.`,
                    code: 'MISSING_MANDATORY_FIELDS'
                };
            }

            // 6. Concurrency-Safe State Lock
            // If already published and republishing with new consent, status may be RECEIVED or APPROVED
            const allowedStatuses = ['APPROVED', 'RECEIVED', 'PENDING_REVIEW'];
            const lockResult = await tx.vehicleImport.updateMany({
                where: {
                    id: importId,
                    status: { in: allowedStatuses as any }
                },
                data: {
                    status: 'PROCESSING'
                }
            });

            if (lockResult.count === 0 && item.status !== 'PROCESSING') {
                return {
                    success: false,
                    error: 'Concurrent publication in progress or record is not in an eligible state for publishing.',
                    code: 'CONCURRENCY_CONFLICT'
                };
            }

            // 7. Duplicate Detection Without Depending on Public Phone Display
            // Check both Listing.phone AND linked VehicleImport.verifiedPhone
            const brandSlug = extractedBrand.toLowerCase();
            const modelSlug = extractedModel.toLowerCase();
            const existingDuplicate = await tx.listing.findFirst({
                where: {
                    brandSlug: { equals: brandSlug, mode: 'insensitive' },
                    carModelSlug: { equals: modelSlug, mode: 'insensitive' },
                    year: extractedYear,
                    status: 'approved',
                    visibility: 'public',
                    ...(item.publishedListingId ? { id: { not: item.publishedListingId } } : {}),
                    OR: [
                        { phone: item.verifiedPhone },
                        {
                            vehicleImport: {
                                verifiedPhone: item.verifiedPhone
                            }
                        }
                    ]
                }
            });

            if (existingDuplicate) {
                await tx.vehicleImport.update({
                    where: { id: importId },
                    data: { status: 'APPROVED' }
                });
                return {
                    success: false,
                    error: `Duplicate listing detected: an active vehicle with this phone, model, and year already exists (#${existingDuplicate.id})`,
                    code: 'DUPLICATE_LISTING'
                };
            }

            // 8. Resolve brand, model, and city
            const brandDef = carCatalog.find(b => b.slug.toLowerCase() === brandSlug || b.fr.toLowerCase() === brandSlug);
            const brandLabel = brandDef ? brandDef.fr : extractedBrand;

            const modelDef = brandDef?.models.find(m => m.slug.toLowerCase() === modelSlug || m.fr.toLowerCase() === modelSlug);
            const modelLabel = modelDef ? modelDef.fr : extractedModel;

            const cityRecord = await tx.city.findFirst({
                where: {
                    OR: [
                        { slug: extractedCityId.toLowerCase() },
                        { id: extractedCityId }
                    ]
                }
            });

            if (!cityRecord) {
                await tx.vehicleImport.update({
                    where: { id: importId },
                    data: { status: 'APPROVED' }
                });
                return {
                    success: false,
                    error: `Selected city (${extractedCityId}) does not exist in database`,
                    code: 'INVALID_CITY'
                };
            }

            // Contact Channels: Never substitute sellerPhone for missing WhatsApp without permission
            const publicPhone = item.permittedPhoneDisplay ? item.verifiedPhone : null;
            const publicWhatsapp = item.permittedWhatsappContact ? (item.sellerWhatsapp || null) : null;

            const rawExtractedMileage = (item.extractedMileage !== null && item.extractedMileage !== undefined && (item.extractedMileage as unknown) !== '')
                ? Number(item.extractedMileage)
                : 0;
            const safeMileage = (Number.isFinite(rawExtractedMileage) && rawExtractedMileage >= 0)
                ? Math.min(2_000_000, Math.round(rawExtractedMileage))
                : 0;

            let finalListingId = item.publishedListingId;

            if (finalListingId) {
                // 9A. Republish: Safely update existing listing with new consented data
                await tx.listing.update({
                    where: { id: finalListingId },
                    data: {
                        title: `${brandLabel} ${modelLabel} ${extractedYear}`,
                        description: cleanDescription,
                        price: Number(extractedPrice),
                        brandLabel,
                        brandSlug: brandDef ? brandDef.slug : brandSlug,
                        carModelLabel: modelLabel,
                        carModelSlug: modelDef ? modelDef.slug : modelSlug,
                        bodyTypeLabel: extractedBodyType,
                        bodyTypeSlug: extractedBodyType.toLowerCase(),
                        cityId: cityRecord.id,
                        year: Number(extractedYear),
                        mileage: safeMileage,
                        fuelType: extractedFuelType,
                        transmission: extractedTransmission,
                        condition: extractedCondition,
                        phone: publicPhone || '', // Schema-compatible: fallback to empty string instead of null
                        whatsapp: publicWhatsapp,
                        images: approvedImages.map(img => ({ url: img.url, publicId: img.publicId || '' })),
                        status: 'approved',
                        visibility: 'public',
                        publishedAt: new Date()
                    }
                });
            } else {
                // 9B. First Publication: Create new listing atomically
                const createRes = await validateAndCreateListing({
                    title: `${brandLabel} ${modelLabel} ${extractedYear}`,
                    description: cleanDescription,
                    price: Number(extractedPrice),
                    brand: brandDef ? brandDef.slug : brandSlug,
                    carModel: modelDef ? modelDef.slug : modelSlug,
                    bodyType: extractedBodyType,
                    city: cityRecord.name,
                    cityId: cityRecord.id,
                    year: Number(extractedYear),
                    mileage: safeMileage,
                    fuelType: extractedFuelType,
                    transmission: extractedTransmission,
                    condition: extractedCondition,
                    phone: publicPhone || '', // Schema-compatible: fallback to empty string instead of null
                    whatsapp: publicWhatsapp,
                    images: approvedImages.map(img => ({ url: img.url, publicId: img.publicId || '' })),
                    userId: adminFirebaseUid
                }, { userId: adminFirebaseUid, isAdmin: true }, tx);

                if (!createRes.success || !createRes.listing) {
                    await tx.vehicleImport.update({
                        where: { id: importId },
                        data: { status: 'APPROVED' }
                    });
                    return {
                        success: false,
                        error: createRes.error || 'Failed to create listing record',
                        code: 'LISTING_CREATION_FAILED'
                    };
                }

                finalListingId = createRes.listing.id;
            }

            // 10. Link listing to import record and finalize status
            await tx.vehicleImport.update({
                where: { id: importId },
                data: {
                    publishedListingId: finalListingId,
                    status: 'PUBLISHED',
                    publishedAt: new Date()
                }
            });

            // 11. Immutable audit trail
            await tx.auditLog.create({
                data: {
                    actorId: adminFirebaseUid,
                    action: item.publishedListingId ? 'import_republished' : 'import_published',
                    targetType: 'listing',
                    targetId: finalListingId,
                    meta: {
                        importId: item.id,
                        verifiedPhone: item.verifiedPhone,
                        phoneDisplayPermitted: item.permittedPhoneDisplay,
                        whatsappPermitted: item.permittedWhatsappContact
                    }
                }
            });

            revalidateListingPaths(finalListingId);
            return { success: true, listingId: finalListingId };
        });

        return result;
    } catch (err: any) {
        console.error('[publishVehicleImport error]:', err);
        return { success: false, error: err?.message || 'Failed to publish vehicle import' };
    }
}
