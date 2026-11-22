import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireStrictAdmin } from '@/lib/auth';
import { generateSecureToken, generateOtpForImport } from '@/lib/import/consent-service';
import { isVehicleImportEnabled, VEHICLE_IMPORT_DISABLED_MESSAGE } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

export async function POST(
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
        const { action, reason } = body;

        const item = await prisma.vehicleImport.findUnique({
            where: { id: params.id }
        });

        if (!item) {
            return NextResponse.json({ success: false, error: 'Import record not found' }, { status: 404 });
        }

        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.cayn.ma';

        if (action === 'generate_otp') {
            const { rawOtp, expiresAt } = await generateOtpForImport(params.id);
            await prisma.auditLog.create({
                data: {
                    actorId: authResult.user.uid,
                    actorEmail: authResult.user.email,
                    action: 'otp_generated_by_admin',
                    targetType: 'vehicle_import',
                    targetId: params.id
                }
            });

            return NextResponse.json({
                success: true,
                rawOtp,
                expiresAt: expiresAt.toISOString(),
                instructions: 'Send this code to the seller via your verified WhatsApp chat.'
            });
        }

        if (action === 'issue_link') {
            const { rawToken, tokenHash } = generateSecureToken();
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

            await prisma.vehicleImport.update({
                where: { id: params.id },
                data: {
                    consentTokenHash: tokenHash,
                    consentExpiresAt: expiresAt,
                    tokenInvalidatedAt: null,
                    tokenInvalidationReason: null,
                    status: item.status === 'RECEIVED' ? 'AWAITING_CONSENT' : item.status
                }
            });

            await prisma.auditLog.create({
                data: {
                    actorId: authResult.user.uid,
                    actorEmail: authResult.user.email,
                    action: 'consent_link_issued',
                    targetType: 'vehicle_import',
                    targetId: params.id
                }
            });

            const consentUrl = `${baseUrl}/ar/consent/${rawToken}`;
            return NextResponse.json({
                success: true,
                rawToken,
                consentUrl,
                expiresAt: expiresAt.toISOString()
            });
        }

        if (action === 'invalidate_token') {
            await prisma.vehicleImport.update({
                where: { id: params.id },
                data: {
                    tokenInvalidatedAt: new Date(),
                    tokenInvalidationReason: reason?.trim() || 'Invalidated by administrator',
                    consentTokenHash: null
                }
            });

            await prisma.auditLog.create({
                data: {
                    actorId: authResult.user.uid,
                    actorEmail: authResult.user.email,
                    action: 'consent_token_invalidated',
                    targetType: 'vehicle_import',
                    targetId: params.id,
                    meta: { reason }
                }
            });

            return NextResponse.json({ success: true });
        }

        if (action === 'rotate_revocation_key') {
            const { rawToken: newRevocationKey, tokenHash: newRevocationKeyHash } = generateSecureToken();
            await prisma.vehicleImport.update({
                where: { id: params.id },
                data: {
                    revocationKeyHash: newRevocationKeyHash
                }
            });

            await prisma.auditLog.create({
                data: {
                    actorId: authResult.user.uid,
                    actorEmail: authResult.user.email,
                    action: 'revocation_key_rotated',
                    targetType: 'vehicle_import',
                    targetId: params.id
                }
            });

            const manageUrl = `${baseUrl}/ar/consent/manage/${newRevocationKey}`;
            return NextResponse.json({
                success: true,
                newRevocationKey,
                manageUrl
            });
        }

        return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
    } catch (err: any) {
        console.error('[POST /api/admin/imports/[id]/consent error]:', err);
        return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
    }
}
