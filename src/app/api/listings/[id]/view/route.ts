import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const { id } = params;
        if (!id || typeof id !== 'string') {
            return NextResponse.json({ error: 'Invalid listing ID' }, { status: 400 });
        }

        // Verify that listing exists, is approved, and is public
        const listing = await prisma.listing.findUnique({
            where: { id },
            select: { id: true, status: true, visibility: true }
        });

        if (!listing || listing.status !== 'approved' || listing.visibility !== 'public') {
            return NextResponse.json({ error: 'Listing not found or unavailable' }, { status: 404 });
        }

        // Atomically increment view count
        const updated = await prisma.listing.update({
            where: { id },
            data: { views: { increment: 1 } },
            select: { id: true, views: true }
        });

        return NextResponse.json({ success: true, views: updated.views });
    } catch (error) {
        console.error('[Listing View] Error incrementing view count:', error);
        return NextResponse.json({ error: 'Failed to increment views' }, { status: 500 });
    }
}
