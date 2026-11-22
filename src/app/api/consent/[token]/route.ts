import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { hashToken, generateSecureToken, verifyOtpForImport, computeConsentDataFingerprint } from '@/lib/import/consent-service';
import { PublicConsentPayload } from '@/lib/import/types';
import { isVehicleImportEnabled, VEHICLE_IMPORT_DISABLED_MESSAGE } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

export async function GET(
    request: NextRequest,
    { params }: { params: { token: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    try {
        const rawToken = params.token;
        if (!rawToken || rawToken.length < 16) {
            return NextResponse.json({ success: false, error: 'Invalid token format' }, { status: 400 });
        }

        const tokenHash = hashToken(rawToken);

        const item = await prisma.vehicleImport.findUnique({
            where: { consentTokenHash: tokenHash }
        });

        if (!item) {
            return NextResponse.json({ success: false, error: 'Consent link is invalid or has already been used' }, { status: 404 });
        }

        if (item.tokenInvalidatedAt) {
            return NextResponse.json({ success: false, error: 'This authorization link has been invalidated' }, { status: 410 });
        }

        if (item.consentExpiresAt && new Date() > new Date(item.consentExpiresAt)) {
            return NextResponse.json({ success: false, error: 'This authorization link has expired (7-day validity limit)' }, { status: 410 });
        }

        const phoneStr = item.verifiedPhone || item.sellerPhone || '';
        const maskedPhone = phoneStr.length >= 8
            ? `${phoneStr.slice(0, 2)}******${phoneStr.slice(-2)}`
            : (phoneStr ? 'Confidential' : 'Non spécifié');

        const whatsappStr = item.sellerWhatsapp || '';
        const maskedWhatsapp = whatsappStr.length >= 8
            ? `${whatsappStr.slice(0, 2)}******${whatsappStr.slice(-2)}`
            : (whatsappStr ? 'Confidential' : null);

        const payload: PublicConsentPayload = {
            importId: item.id,
            brand: item.extractedBrand,
            model: item.extractedModel,
            year: item.extractedYear,
            price: item.extractedPrice,
            city: item.extractedCityId,
            mileage: item.extractedMileage,
            fuelType: item.extractedFuelType,
            transmission: item.extractedTransmission,
            bodyType: item.extractedBodyType,
            condition: item.extractedCondition,
            description: item.extractedDescription,
            maskedPhone,
            maskedWhatsapp,
            hasPhone: Boolean(phoneStr),
            hasWhatsapp: Boolean(whatsappStr),
            images: (item.uploadedImages as any) || [],
            consentStatus: item.consentStatus,
            phoneVerified: !!item.phoneVerifiedAt,
            expiresAt: item.consentExpiresAt ? item.consentExpiresAt.toISOString() : null
        };

        return NextResponse.json({ success: true, data: payload });
    } catch (err: any) {
        console.error('[GET /api/consent/[token] error]:', err);
        return NextResponse.json({ success: false, error: 'Failed to retrieve authorization details' }, { status: 500 });
    }
}

export async function POST(
    request: NextRequest,
    { params }: { params: { token: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    try {
        const rawToken = params.token;
        if (!rawToken || rawToken.length < 16) {
            return NextResponse.json({ success: false, error: 'Invalid token' }, { status: 400 });
        }

        const tokenHash = hashToken(rawToken);

        const item = await prisma.vehicleImport.findUnique({
            where: { consentTokenHash: tokenHash }
        });

        if (!item) {
            return NextResponse.json({ success: false, error: 'Consent link is invalid or expired' }, { status: 404 });
        }

        if (item.tokenInvalidatedAt) {
            return NextResponse.json({ success: false, error: 'This authorization link has been invalidated' }, { status: 410 });
        }

        if (item.consentExpiresAt && new Date() > new Date(item.consentExpiresAt)) {
            return NextResponse.json({ success: false, error: 'This authorization link has expired' }, { status: 410 });
        }

        const body = await request.json();
        const { action } = body;

        // Action 1: Verify OTP
        if (action === 'verify_otp') {
            const { otp } = body;
            if (!otp || typeof otp !== 'string') {
                return NextResponse.json({ success: false, error: 'OTP code is required' }, { status: 400 });
            }

            const otpResult = await verifyOtpForImport(item.id, otp);
            if (!otpResult.success) {
                return NextResponse.json({ success: false, error: otpResult.error }, { status: 400 });
            }

            return NextResponse.json({ success: true, message: 'Phone ownership verified successfully' });
        }

        // Action 2: Grant Granular Consent
        if (action === 'grant_consent') {
            const {
                permittedListingUsage,
                permittedImageUsage,
                permittedPhoneDisplay,
                permittedWhatsappContact,
                otp
            } = body;

            // Strict boolean type validation: reject truthy strings like "false", "true", numbers, null, etc.
            if (
                typeof permittedListingUsage !== 'boolean' ||
                typeof permittedImageUsage !== 'boolean' ||
                typeof permittedPhoneDisplay !== 'boolean' ||
                typeof permittedWhatsappContact !== 'boolean'
            ) {
                return NextResponse.json({
                    success: false,
                    error: 'All permissions (permittedListingUsage, permittedImageUsage, permittedPhoneDisplay, permittedWhatsappContact) must be explicit boolean values.'
                }, { status: 400 });
            }

            if (!permittedListingUsage || !permittedImageUsage) {
                return NextResponse.json({
                    success: false,
                    error: 'Both vehicle listing publication and image publication permissions must be explicitly granted.'
                }, { status: 400 });
            }

            // If OTP provided in same request and not yet verified
            if (!item.phoneVerifiedAt) {
                if (!otp || typeof otp !== 'string') {
                    return NextResponse.json({
                        success: false,
                        error: 'Phone ownership verification (OTP) is required before granting consent'
                    }, { status: 400 });
                }

                const otpResult = await verifyOtpForImport(item.id, otp);
                if (!otpResult.success) {
                    return NextResponse.json({ success: false, error: otpResult.error }, { status: 400 });
                }
            }

            // Generate Permanent Revocation Key
            const { rawToken: revocationKey, tokenHash: revocationKeyHash } = generateSecureToken();
            const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.cayn.ma';
            const manageUrl = `${baseUrl}/ar/consent/manage/${revocationKey}`;

            // Compute data fingerprint of the exact vehicle details the seller is consenting to
            const uploadedImages = (item.uploadedImages as any[]) || [];
            const dataFingerprint = computeConsentDataFingerprint({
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
                images: uploadedImages,
                phone: item.verifiedPhone || item.sellerPhone,
                whatsapp: item.sellerWhatsapp
            });

            // Single transaction: atomic conditional update and audit log to prevent race conditions
            const grantTxResult = await prisma.$transaction(async (tx) => {
                try {
                    await tx.$executeRaw`SELECT id FROM "VehicleImport" WHERE id = ${item.id} FOR UPDATE`;
                } catch {
                    // Non-Postgres fallback
                }

                const updateRes = await tx.vehicleImport.updateMany({
                    where: {
                        id: item.id,
                        consentTokenHash: tokenHash, // Must match and not be already consumed!
                        tokenInvalidatedAt: null,
                    },
                    data: {
                        consentStatus: 'GRANTED',
                        consentMethod: 'SELLER_CONFIRMATION_LINK',
                        consentGrantedAt: new Date(),
                        consentDataHash: dataFingerprint,
                        revocationKeyHash,
                        permittedListingUsage: true,
                        permittedImageUsage: true,
                        permittedPhoneDisplay,
                        permittedWhatsappContact,
                        consentTokenHash: null, // Single-use invalidation!
                        status: item.status === 'AWAITING_CONSENT' ? 'PENDING_REVIEW' : item.status
                    }
                });

                if (updateRes.count === 0) {
                    return {
                        success: false,
                        error: 'Consent authorization link has already been used or invalidated.',
                        code: 'CONCURRENCY_CONFLICT'
                    };
                }

                await tx.auditLog.create({
                    data: {
                        actorId: 'seller',
                        action: 'seller_granted_consent',
                        targetType: 'vehicle_import',
                        targetId: item.id,
                        meta: {
                            phone: item.verifiedPhone || item.sellerPhone,
                            whatsapp: item.sellerWhatsapp,
                            permissions: {
                                listing: true,
                                images: true,
                                phoneDisplay: permittedPhoneDisplay,
                                whatsappContact: permittedWhatsappContact
                            }
                        }
                    }
                });

                return { success: true };
            });

            if (!grantTxResult.success) {
                return NextResponse.json(
                    { success: false, error: grantTxResult.error },
                    { status: 409 }
                );
            }

            return NextResponse.json({
                success: true,
                revocationKey,
                manageUrl,
                message: 'Consent successfully recorded.'
            });
        }

        return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
    } catch (err: any) {
        console.error('[POST /api/consent/[token] error]:', err);
        return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
    }
}
