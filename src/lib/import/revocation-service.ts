import prisma from '@/lib/db';
import { hashToken } from './consent-service';
import { deriveSellerFacingStatus, SellerFacingStatus } from './types';
import { revalidatePath } from 'next/cache';
import { isVehicleImportEnabled } from './feature-guard';

export interface SellerManagedView {
    importId: string;
    brand: string | null;
    model: string | null;
    year: number | null;
    price: number | null;
    city: string | null;
    maskedPhone: string;
    images: Array<{ url: string; publicId?: string }>;
    sellerFacingStatus: SellerFacingStatus;
    publishedListingId: string | null;
    isPublished: boolean;
    canRevoke: boolean;
    publishedAt: string | null;
    revokedAt: string | null;
}

export async function getSellerManagedListing(rawRevocationKey: string): Promise<SellerManagedView | null> {
    if (!isVehicleImportEnabled()) return null;
    if (!rawRevocationKey || typeof rawRevocationKey !== 'string') return null;

    const revocationKeyHash = hashToken(rawRevocationKey);

    const item = await prisma.vehicleImport.findUnique({
        where: { revocationKeyHash },
        include: {
            publishedListing: {
                select: {
                    id: true,
                    status: true,
                    visibility: true,
                    publishedAt: true
                }
            }
        }
    });

    if (!item) return null;

    const sellerStatus = deriveSellerFacingStatus(
        item.consentStatus,
        item.status,
        item.publishedListing
    );

    const phoneStr = item.verifiedPhone || item.sellerPhone || '';
    const maskedPhone = phoneStr.length >= 8
        ? `${phoneStr.slice(0, 2)}******${phoneStr.slice(-2)}`
        : 'Confidential';

    return {
        importId: item.id,
        brand: item.extractedBrand,
        model: item.extractedModel,
        year: item.extractedYear,
        price: item.extractedPrice,
        city: item.extractedCityId,
        maskedPhone,
        images: (item.uploadedImages as any) || [],
        sellerFacingStatus: sellerStatus,
        publishedListingId: item.publishedListingId,
        isPublished: item.status === 'PUBLISHED' && item.publishedListing?.visibility === 'public',
        canRevoke: item.consentStatus === 'GRANTED',
        publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
        revokedAt: item.consentRevokedAt ? item.consentRevokedAt.toISOString() : null
    };
}

export async function revokeConsentAndUnpublish(
    rawRevocationKey: string,
    reason?: string
): Promise<{ success: boolean; error?: string }> {
    if (!isVehicleImportEnabled()) {
        return { success: false, error: 'Vehicle import is temporarily disabled pending database migration.' };
    }

    if (!rawRevocationKey || typeof rawRevocationKey !== 'string') {
        return { success: false, error: 'Invalid revocation key provided' };
    }

    const revocationKeyHash = hashToken(rawRevocationKey);

    // Initial lookup to identify target import ID
    const initialRecord = await prisma.vehicleImport.findUnique({
        where: { revocationKeyHash },
        select: { id: true }
    });

    if (!initialRecord) {
        return { success: false, error: 'Management session not found' };
    }

    return await prisma.$transaction(async (tx) => {
        // Concurrency row-level lock on the target VehicleImport
        try {
            await tx.$executeRaw`SELECT id FROM "VehicleImport" WHERE id = ${initialRecord.id} FOR UPDATE`;
        } catch {
            // Non-Postgres fallback
        }

        // Re-read authoritative state within transaction lock
        const item = await tx.vehicleImport.findUnique({
            where: { id: initialRecord.id },
            select: {
                id: true,
                consentStatus: true,
                publishedListingId: true,
                verifiedPhone: true
            }
        });

        if (!item) {
            return { success: false, error: 'Management session not found' };
        }

        if (item.consentStatus === 'REVOKED') {
            return { success: true }; // Idempotent
        }

        const now = new Date();

        // 1. Update VehicleImport status
        await tx.vehicleImport.update({
            where: { id: item.id },
            data: {
                consentStatus: 'REVOKED',
                status: 'EXPIRED',
                permittedListingUsage: false,
                permittedImageUsage: false,
                permittedPhoneDisplay: false,
                permittedWhatsappContact: false,
                consentRevokedAt: now,
                consentRevocationReason: reason?.trim() || 'Revoked by seller via permanent management link'
            }
        });

        // 2. Immediately unpublish and hide the public listing, wiping public contact details and image references
        if (item.publishedListingId) {
            await tx.listing.update({
                where: { id: item.publishedListingId },
                data: {
                    visibility: 'hidden',
                    status: 'paused',
                    phone: '', // Schema-compatible: fallback to empty string instead of null
                    whatsapp: null,
                    images: [] // Wipe image references on public listing record
                }
            });

            // 3. Immutable audit record
            await tx.auditLog.create({
                data: {
                    actorId: 'seller',
                    action: 'seller_revoked_consent',
                    targetType: 'listing',
                    targetId: item.publishedListingId,
                    meta: {
                        importId: item.id,
                        phone: item.verifiedPhone,
                        reason: reason || 'Self-service revocation'
                    }
                }
            });
        }

        try {
            revalidatePath('/fr');
            revalidatePath('/ar');
            revalidatePath('/fr/cars');
            revalidatePath('/ar/cars');
            if (item.publishedListingId) {
                revalidatePath(`/fr/cars/${item.publishedListingId}`);
                revalidatePath(`/ar/cars/${item.publishedListingId}`);
            }
        } catch {
            // Ignore in test/non-HTTP context
        }

        return { success: true };
    });
}
