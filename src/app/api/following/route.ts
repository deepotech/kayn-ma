export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAuth } from '@/lib/auth';

// GET /api/following - Get followed sellers & their latest listings
export async function GET(request: NextRequest) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const userId = authUser.uid;

        // 1. Get all following IDs
        const follows = await prisma.follow.findMany({
            where: { followerId: userId },
            orderBy: { createdAt: 'desc' },
            select: { followingId: true }
        });

        if (!follows.length) {
            return NextResponse.json({ success: true, data: [] });
        }

        const followingIds = follows.map(f => f.followingId);

        // 2. Fetch seller details
        const sellers = await prisma.user.findMany({
            where: {
                OR: [
                    { firebaseUid: { in: followingIds } },
                    { id: { in: followingIds } }
                ]
            },
            select: { id: true, firebaseUid: true, displayName: true, email: true }
        });

        const sellersMap = new Map();
        for (const s of sellers) {
            if (s.firebaseUid) sellersMap.set(s.firebaseUid, s);
            if (s.id) sellersMap.set(s.id, s);
        }

        // Fetch latest listings for each seller
        const results = await Promise.all(followingIds.map(async (sellerId) => {
            const seller = sellersMap.get(sellerId);
            if (!seller) return null;

            // Get latest 4 active listings for this seller
            const listings = await prisma.listing.findMany({
                where: {
                    OR: [
                        { userId: seller.firebaseUid },
                        { userId: seller.id }
                    ],
                    status: 'approved',
                    visibility: 'public'
                },
                orderBy: [
                    { publishedAt: 'desc' },
                    { createdAt: 'desc' }
                ],
                take: 4,
                include: { city: true }
            });

            return {
                seller: {
                    id: seller.firebaseUid || seller.id,
                    name: seller.displayName || seller.email?.split('@')[0] || 'Unknown Seller',
                },
                listings: listings.map(l => ({
                    ...l,
                    _id: l.id,
                    id: l.id,
                    brand: { label: l.brandLabel, slug: l.brandSlug },
                    carModel: { label: l.carModelLabel, slug: l.carModelSlug },
                    city: { label: l.city?.name || '', slug: l.city?.slug || '' }
                }))
            };
        }));

        // Filter out nulls
        const data = results.filter(Boolean);

        return NextResponse.json({ success: true, data });
    } catch (error) {
        console.error('Error fetching following feed:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
