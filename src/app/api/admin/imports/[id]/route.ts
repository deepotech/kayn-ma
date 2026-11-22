import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireStrictAdmin } from '@/lib/auth';
import { computeConsentDataFingerprint } from '@/lib/import/consent-service';
import { sanitizeListingDescription } from '@/lib/import/sanitize-description';
import { revalidatePath } from 'next/cache';
import { isVehicleImportEnabled, VEHICLE_IMPORT_DISABLED_MESSAGE } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

const revalidateListingPaths = (listingId: string) => {
    try {
        ['ar', 'fr'].forEach(locale => {
            revalidatePath(`/${locale}`);
            revalidatePath(`/${locale}/cars`);
            revalidatePath(`/${locale}/cars/${listingId}`);
        });
    } catch {
        // Safe to ignore in test or non-standard environment
    }
};

// Material fields: changing any of these after consent requires re-consent
const MATERIAL_FIELDS = [
    'extractedBrand',
    'extractedModel',
    'extractedYear',
    'extractedPrice',
    'extractedMileage',
    'extractedFuelType',
    'extractedTransmission',
    'extractedBodyType',
    'extractedCondition',
    'extractedCityId',
    'extractedDescription',
    'uploadedImages',
    'sellerPhone',
    'sellerWhatsapp',
] as const;

export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    const authResult = await requireStrictAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const item = await prisma.vehicleImport.findUnique({
            where: { id: params.id },
            include: {
                publishedListing: true
            }
        });

        if (!item) {
            return NextResponse.json({ success: false, error: 'Import not found' }, { status: 404 });
        }

        return NextResponse.json({ success: true, data: item });
    } catch (err: any) {
        return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    const authResult = await requireStrictAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const body = await request.json();
        const {
            extractedBrand,
            extractedModel,
            extractedYear,
            extractedPrice,
            extractedMileage,
            extractedFuelType,
            extractedTransmission,
            extractedBodyType,
            extractedCondition,
            extractedCityId,
            extractedDescription,
            uploadedImages,
            sellerPhone,
            sellerWhatsapp,
            status,
            adminNotes,
            rejectionReason
        } = body;

        const updateData: any = {};
        if (extractedBrand !== undefined) updateData.extractedBrand = extractedBrand;
        if (extractedModel !== undefined) updateData.extractedModel = extractedModel;
        if (extractedYear !== undefined) updateData.extractedYear = extractedYear ? Number(extractedYear) : null;
        if (extractedPrice !== undefined) updateData.extractedPrice = extractedPrice ? Number(extractedPrice) : null;
        if (extractedMileage !== undefined) updateData.extractedMileage = extractedMileage !== null ? Number(extractedMileage) : null;
        if (extractedFuelType !== undefined) updateData.extractedFuelType = extractedFuelType;
        if (extractedTransmission !== undefined) updateData.extractedTransmission = extractedTransmission;
        if (extractedBodyType !== undefined) updateData.extractedBodyType = extractedBodyType;
        if (extractedCondition !== undefined) updateData.extractedCondition = extractedCondition;
        if (extractedCityId !== undefined) updateData.extractedCityId = extractedCityId;
        if (extractedDescription !== undefined) updateData.extractedDescription = sanitizeListingDescription(extractedDescription);
        if (uploadedImages !== undefined) updateData.uploadedImages = uploadedImages;
        if (sellerPhone !== undefined) updateData.sellerPhone = sellerPhone;
        if (sellerWhatsapp !== undefined) updateData.sellerWhatsapp = sellerWhatsapp;
        if (adminNotes !== undefined) updateData.adminNotes = adminNotes;
        if (rejectionReason !== undefined) updateData.rejectionReason = rejectionReason;

        if (status && ['RECEIVED', 'PROCESSING', 'AWAITING_CONSENT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED'].includes(status)) {
            updateData.status = status;
        }

        const current = await prisma.vehicleImport.findUnique({
            where: { id: params.id },
            select: {
                status: true,
                publishedListingId: true,
                consentStatus: true,
                consentDataHash: true,
                extractedBrand: true,
                extractedModel: true,
                extractedYear: true,
                extractedPrice: true,
                extractedMileage: true,
                extractedFuelType: true,
                extractedTransmission: true,
                extractedBodyType: true,
                extractedCondition: true,
                extractedCityId: true,
                extractedDescription: true,
                uploadedImages: true,
                sellerPhone: true,
                sellerWhatsapp: true,
                verifiedPhone: true,
            }
        });

        if (!current) {
            return NextResponse.json({ success: false, error: 'Import not found' }, { status: 404 });
        }

        // --- PHONE NUMBER CHANGE: INVALIDATE PREVIOUS VERIFICATION ---
        if (updateData.sellerPhone !== undefined && updateData.sellerPhone !== current.sellerPhone) {
            updateData.verifiedPhone = null;
            updateData.phoneVerifiedAt = null;
            updateData.phoneVerificationMethod = null;
            updateData.otpHash = null;
            updateData.otpSalt = null;
            updateData.otpExpiresAt = null;
            updateData.otpAttempts = 0;
        }

        // --- CONSENT INTEGRITY GUARD ---
        // If any material field is being changed, check if consent has already been granted OR listing is published.
        const materialFieldsBeingChanged = MATERIAL_FIELDS.filter(f => updateData[f] !== undefined);
        let consentInvalidated = false;

        if (materialFieldsBeingChanged.length > 0) {
            const hasExistingConsentOrPublication = current.consentStatus === 'GRANTED' || current.publishedListingId !== null || current.status === 'PUBLISHED';

            if (hasExistingConsentOrPublication) {
                // Compute fingerprint of data the seller actually agreed to
                const originalFingerprint = current.consentDataHash || computeConsentDataFingerprint({
                    brand: current.extractedBrand,
                    model: current.extractedModel,
                    year: current.extractedYear,
                    price: current.extractedPrice,
                    mileage: current.extractedMileage,
                    fuelType: current.extractedFuelType,
                    transmission: current.extractedTransmission,
                    bodyType: current.extractedBodyType,
                    condition: current.extractedCondition,
                    cityId: current.extractedCityId,
                    description: current.extractedDescription,
                    images: (current.uploadedImages as any[]) || [],
                    phone: current.verifiedPhone || current.sellerPhone,
                    whatsapp: current.sellerWhatsapp,
                });

                // Compute fingerprint of proposed new data
                const proposedData = {
                    brand: updateData.extractedBrand ?? current.extractedBrand,
                    model: updateData.extractedModel ?? current.extractedModel,
                    year: updateData.extractedYear ?? current.extractedYear,
                    price: updateData.extractedPrice ?? current.extractedPrice,
                    mileage: updateData.extractedMileage !== undefined ? updateData.extractedMileage : current.extractedMileage,
                    fuelType: updateData.extractedFuelType ?? current.extractedFuelType,
                    transmission: updateData.extractedTransmission ?? current.extractedTransmission,
                    bodyType: updateData.extractedBodyType ?? current.extractedBodyType,
                    condition: updateData.extractedCondition ?? current.extractedCondition,
                    cityId: updateData.extractedCityId ?? current.extractedCityId,
                    description: updateData.extractedDescription ?? current.extractedDescription,
                    images: updateData.uploadedImages ?? (current.uploadedImages as any[]) ?? [],
                    phone: updateData.sellerPhone ?? current.verifiedPhone ?? current.sellerPhone,
                    whatsapp: updateData.sellerWhatsapp ?? current.sellerWhatsapp,
                };
                const newFingerprint = computeConsentDataFingerprint(proposedData);

                if (originalFingerprint !== newFingerprint) {
                    // Data has materially changed: invalidate consent
                    consentInvalidated = true;
                    updateData.consentStatus = 'PENDING';
                    updateData.consentDataHash = null;
                    updateData.consentGrantedAt = null;
                    updateData.revocationKeyHash = null;
                    updateData.permittedListingUsage = false;
                    updateData.permittedImageUsage = false;
                    updateData.permittedPhoneDisplay = false;
                    updateData.permittedWhatsappContact = false;
                    updateData.status = 'RECEIVED';

                    // If an active listing was already published, immediately hide it and wipe public contact/image references
                    if (current.publishedListingId) {
                        await prisma.listing.update({
                            where: { id: current.publishedListingId },
                            data: {
                                status: 'paused',
                                visibility: 'hidden',
                                phone: '', // Schema-compatible: fallback to empty string instead of null
                                whatsapp: null,
                                images: []
                            }
                        });
                        revalidateListingPaths(current.publishedListingId);
                    }
                }
            }
        }

        const updated = await prisma.vehicleImport.update({
            where: { id: params.id },
            data: updateData
        });

        // Audit log
        await prisma.auditLog.create({
            data: {
                actorId: authResult.user.uid,
                actorEmail: authResult.user.email,
                action: consentInvalidated ? 'import_updated_consent_invalidated' : 'import_updated',
                targetType: 'vehicle_import',
                targetId: updated.id,
                meta: {
                    updatedFields: Object.keys(updateData),
                    ...(consentInvalidated ? { reason: 'Material vehicle data changed after consent was granted / published' } : {})
                }
            }
        });

        return NextResponse.json({
            success: true,
            data: updated,
            ...(consentInvalidated ? {
                warning: 'Seller consent has been invalidated because material vehicle data was changed. The published listing (if any) was hidden and a new consent link must be issued before publication.'
            } : {})
        });
    } catch (err: any) {
        return NextResponse.json({ success: false, error: err?.message || 'Failed to update import' }, { status: 500 });
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    const authResult = await requireStrictAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const item = await prisma.vehicleImport.findUnique({
            where: { id: params.id },
            include: { publishedListing: true }
        });

        if (!item) {
            return NextResponse.json({ success: false, error: 'Vehicle import not found' }, { status: 404 });
        }

        // Prevent deletion of published import records from orphaning public listings
        if (item.publishedListingId && item.publishedListing) {
            if (item.publishedListing.status === 'approved' || item.publishedListing.visibility === 'public') {
                return NextResponse.json({
                    success: false,
                    error: 'Cannot delete vehicle import linked to an active or public listing. Revoke and unpublish the listing before deleting the import record.',
                    code: 'ACTIVE_LISTING_ORPHAN_PREVENTION'
                }, { status: 400 });
            }
        }

        await prisma.vehicleImport.delete({
            where: { id: params.id }
        });

        await prisma.auditLog.create({
            data: {
                actorId: authResult.user.uid,
                actorEmail: authResult.user.email,
                action: 'import_deleted',
                targetType: 'vehicle_import',
                targetId: params.id,
                meta: {
                    hadPublishedListing: Boolean(item.publishedListingId)
                }
            }
        });

        return NextResponse.json({ success: true });
    } catch (err: any) {
        return NextResponse.json({ success: false, error: err?.message || 'Failed to delete import' }, { status: 500 });
    }
}
