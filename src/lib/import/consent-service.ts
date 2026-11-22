import crypto from 'crypto';
import prisma from '@/lib/db';
import { sanitizeListingDescription } from './sanitize-description';

export function getOtpServerSecret(): string {
    const secret = process.env.OTP_SERVER_SECRET;
    if (!secret || typeof secret !== 'string' || secret.trim().length < 32) {
        throw new Error('SECURITY_ERROR: OTP_SERVER_SECRET must be configured and at least 32 characters long.');
    }
    return secret.trim();
}

export function computeOtpHmac(otp: string, importId: string, salt: string): string {
    const secret = getOtpServerSecret();
    return crypto
        .createHmac('sha256', secret)
        .update(`${otp}:${importId}:${salt}`)
        .digest('hex');
}

export function generateSecureToken(): { rawToken: string; tokenHash: string } {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    return { rawToken, tokenHash };
}

export function hashToken(token: string): string {
    return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

export interface VehicleConsentData {
    brand?: string | null;
    model?: string | null;
    year?: number | null;
    price?: number | null;
    mileage?: number | null;
    fuelType?: string | null;
    transmission?: string | null;
    bodyType?: string | null;
    condition?: string | null;
    cityId?: string | null;
    description?: string | null;
    images?: Array<{ url: string; selected?: boolean }> | null;
    phone?: string | null;
    whatsapp?: string | null;
}

export function computeConsentDataFingerprint(data: VehicleConsentData): string {
    const rawImages = Array.isArray(data.images) ? data.images : [];
    const canonicalImages = rawImages
        .filter(img => img && typeof img === 'object' && typeof img.url === 'string' && img.selected !== false)
        .map(img => img.url.trim())
        .sort();

    const canonicalPayload = {
        brand: (data.brand || '').trim().toLowerCase(),
        model: (data.model || '').trim().toLowerCase(),
        year: data.year ? Number(data.year) : null,
        // Exact price: never round so any minor price alteration changes the fingerprint
        price: data.price !== null && data.price !== undefined ? Number(data.price) : null,
        mileage: data.mileage !== null && data.mileage !== undefined ? Number(data.mileage) : null,
        fuelType: (data.fuelType || '').trim().toLowerCase(),
        transmission: (data.transmission || '').trim().toLowerCase(),
        bodyType: (data.bodyType || '').trim().toLowerCase(),
        condition: (data.condition || '').trim().toLowerCase(),
        cityId: (data.cityId || '').trim(),
        description: sanitizeListingDescription(data.description || '').trim(),
        images: canonicalImages,
        phone: (data.phone || '').toString().replace(/[\s\-\+\(\)]/g, ''),
        whatsapp: (data.whatsapp || '').toString().replace(/[\s\-\+\(\)]/g, '')
    };

    return crypto.createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
}

export interface OtpGenerationResult {
    rawOtp: string;
    expiresAt: Date;
}

export async function generateOtpForImport(importId: string): Promise<OtpGenerationResult> {
    const rawOtp = crypto.randomInt(100000, 999999).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = computeOtpHmac(rawOtp, importId, salt);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

    await prisma.vehicleImport.update({
        where: { id: importId },
        data: {
            otpHash,
            otpSalt: salt,
            otpExpiresAt: expiresAt,
            otpAttempts: 0
        }
    });

    return { rawOtp, expiresAt };
}

export async function verifyOtpForImport(importId: string, submittedOtp: string): Promise<{ success: boolean; error?: string }> {
    return await prisma.$transaction(async (tx) => {
        // Concurrency-safe row locking in PostgreSQL
        try {
            await tx.$executeRaw`SELECT id FROM "VehicleImport" WHERE id = ${importId} FOR UPDATE`;
        } catch {
            // Graceful non-Postgres/test fallback
        }

        const item = await tx.vehicleImport.findUnique({
            where: { id: importId },
            select: {
                id: true,
                otpHash: true,
                otpSalt: true,
                otpExpiresAt: true,
                otpAttempts: true,
                sellerPhone: true
            }
        });

        if (!item || !item.otpHash || !item.otpSalt || !item.otpExpiresAt) {
            return { success: false, error: 'No active OTP verification session found' };
        }

        if (item.otpAttempts >= 3) {
            return { success: false, error: 'Maximum verification attempts exceeded. Session locked. Please request a new code.' };
        }

        if (new Date() > new Date(item.otpExpiresAt)) {
            await tx.vehicleImport.update({
                where: { id: importId },
                data: { otpHash: null, otpSalt: null, otpExpiresAt: null }
            });
            return { success: false, error: 'Verification code has expired. Please request a new code.' };
        }

        const cleanInput = submittedOtp.trim();
        const computed = computeOtpHmac(cleanInput, item.id, item.otpSalt);

        const match = crypto.timingSafeEqual(
            Buffer.from(computed, 'hex'),
            Buffer.from(item.otpHash, 'hex')
        );

        if (!match) {
            // Atomic conditional increment: only increment if still strictly under 3
            const incResult = await tx.vehicleImport.updateMany({
                where: {
                    id: importId,
                    otpAttempts: { lt: 3 }
                },
                data: {
                    otpAttempts: { increment: 1 }
                }
            });

            if (incResult.count === 0) {
                return { success: false, error: 'Maximum verification attempts exceeded. Session locked.' };
            }

            const newAttempts = item.otpAttempts + 1;
            const remaining = Math.max(0, 3 - newAttempts);
            return {
                success: false,
                error: remaining === 0
                    ? 'Maximum verification attempts exceeded. Session locked.'
                    : `Invalid code. ${remaining} attempt(s) remaining.`
            };
        }

        // Code is VALID: Atomic single-use consumption.
        // Requires otpHash to still match and attempts < 3.
        const consumeResult = await tx.vehicleImport.updateMany({
            where: {
                id: importId,
                otpHash: item.otpHash,
                otpAttempts: { lt: 3 }
            },
            data: {
                verifiedPhone: item.sellerPhone,
                phoneVerifiedAt: new Date(),
                phoneVerificationMethod: 'DIRECT_WHATSAPP_HANDSHAKE',
                otpHash: null,
                otpSalt: null,
                otpExpiresAt: null,
                otpAttempts: 0
            }
        });

        if (consumeResult.count === 0) {
            return {
                success: false,
                error: 'Verification session was already completed or locked by another request.'
            };
        }

        return { success: true };
    });
}
