import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/agency-auth';
import { validateVehicleStatus } from '@/lib/agency-vehicle-validation';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vehicle = await prisma.agencyVehicle.findUnique({
            where: { id: params.id },
            include: { agency: true }
        });

        if (!vehicle) {
            return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
        }

        if (vehicle.agency.ownerId !== user.id && user.role !== 'admin') {
            return NextResponse.json({ error: 'Forbidden. You do not own this vehicle.' }, { status: 403 });
        }

        let body: any;
        try {
            body = await request.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON in request body.' }, { status: 400 });
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
        }

        const statusRes = validateVehicleStatus(body.status);
        if (!statusRes.ok) {
            return NextResponse.json({ error: statusRes.error }, { status: 400 });
        }

        const updated = await prisma.agencyVehicle.update({
            where: { id: params.id },
            data: {
                status: statusRes.value,
                lastConfirmedAt: new Date()
            }
        });

        return NextResponse.json({
            success: true,
            vehicle: updated
        });
    } catch (error) {
        console.error('[Vehicle Status API] Error:', error);
        return NextResponse.json({ error: 'Failed to update vehicle status' }, { status: 500 });
    }
}
