import { NextRequest, NextResponse } from 'next/server';
import { requireStrictAdmin } from '@/lib/auth';
import { publishVehicleImport } from '@/lib/import/publish-service';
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
        const result = await publishVehicleImport(params.id, authResult.user.uid);
        if (!result.success) {
            return NextResponse.json(
                { success: false, error: result.error, code: result.code },
                { status: result.code === 'CONCURRENCY_CONFLICT' ? 409 : 400 }
            );
        }

        return NextResponse.json({
            success: true,
            listingId: result.listingId
        }, { status: 201 });
    } catch (err: any) {
        console.error('[POST /api/admin/imports/[id]/publish error]:', err);
        return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
    }
}
