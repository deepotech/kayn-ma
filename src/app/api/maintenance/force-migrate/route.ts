import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * DECOMMISSIONED — This route was a one-time MongoDB/Mongoose force-migration
 * script that bypassed schema validation to repair slug fields.
 * The application has fully migrated to PostgreSQL/Prisma.
 * Mongoose is no longer connected and this operation has no effect.
 * The route is permanently disabled to prevent public exposure of maintenance endpoints.
 */
export async function GET() {
    return NextResponse.json(
        { error: 'This maintenance endpoint has been decommissioned.' },
        { status: 410 }
    );
}
