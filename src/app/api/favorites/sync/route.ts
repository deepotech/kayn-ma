import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAuth } from '@/lib/auth';

// POST /api/favorites/sync - Sync localStorage favorites to DB
export async function POST(request: NextRequest) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const userId = authUser.uid;

        const { listingIds } = await request.json();
        if (!Array.isArray(listingIds)) {
            return NextResponse.json({ error: 'listingIds must be an array' }, { status: 400 });
        }

        const validListingIds = listingIds.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
        );

        if (validListingIds.length > 0) {
            await prisma.favorite.createMany({
                data: validListingIds.map(listingId => ({
                    userId,
                    listingId: listingId.trim()
                })),
                skipDuplicates: true
            });
        }

        // Fetch all favorites after sync
        const favorites = await prisma.favorite.findMany({
            where: { userId },
            select: { listingId: true }
        });

        return NextResponse.json({
            success: true,
            synced: validListingIds.length,
            data: favorites.map(f => f.listingId)
        });
    } catch (error) {
        console.error('Error syncing favorites:', error);
        return NextResponse.json({ error: 'Failed to sync favorites' }, { status: 500 });
    }
}
