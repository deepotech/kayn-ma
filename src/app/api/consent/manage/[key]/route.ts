import { NextRequest, NextResponse } from 'next/server';
import { getSellerManagedListing, revokeConsentAndUnpublish } from '@/lib/import/revocation-service';
import { isVehicleImportEnabled, VEHICLE_IMPORT_DISABLED_MESSAGE } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

export async function GET(
    request: NextRequest,
    { params }: { params: { key: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    try {
        const rawKey = params.key;
        if (!rawKey || rawKey.length < 16) {
            return NextResponse.json({ success: false, error: 'Invalid management key' }, { status: 400 });
        }

        const view = await getSellerManagedListing(rawKey);
        if (!view) {
            return NextResponse.json({ success: false, error: 'Management session not found' }, { status: 404 });
        }

        return NextResponse.json({ success: true, data: view });
    } catch (err: any) {
        console.error('[GET /api/consent/manage/[key] error]:', err);
        return NextResponse.json({ success: false, error: 'Failed to retrieve management details' }, { status: 500 });
    }
}

export async function POST(
    request: NextRequest,
    { params }: { params: { key: string } }
) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    try {
        const rawKey = params.key;
        if (!rawKey || rawKey.length < 16) {
            return NextResponse.json({ success: false, error: 'Invalid management key' }, { status: 400 });
        }

        const body = await request.json().catch(() => ({}));
        const { reason } = body;

        const result = await revokeConsentAndUnpublish(rawKey, reason);
        if (!result.success) {
            return NextResponse.json({ success: false, error: result.error }, { status: 400 });
        }

        return NextResponse.json({
            success: true,
            message: 'Consent successfully revoked and listing unpublished'
        });
    } catch (err: any) {
        console.error('[POST /api/consent/manage/[key] error]:', err);
        return NextResponse.json({ success: false, error: 'Failed to execute revocation' }, { status: 500 });
    }
}
