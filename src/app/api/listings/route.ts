import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/db';
import { normalizeField, slugify } from '@/lib/normalization';
import { verifyAuth, getClientIp } from '@/lib/auth';
import { validateAndCreateListing, checkRateLimit } from '@/lib/listings/create-listing-service';
import { PUBLIC_LISTING_SELECT } from '@/lib/listings/public-listing-select';

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const rawPage = parseInt(searchParams.get('page') || '1');
        const rawLimit = parseInt(searchParams.get('limit') || '8');
        const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
        const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 8));
        const purpose = searchParams.get('purpose') || 'all';
        const skip = (page - 1) * limit;

        const where: any = { status: 'approved', visibility: 'public' };

        if (purpose !== 'all') {
            where.OR = [
                { purpose },
                { adType: purpose === 'rent' ? 'rental' : 'sale' },
            ];
        }

        const [listings, total] = await Promise.all([
            prisma.listing.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                select: PUBLIC_LISTING_SELECT,
            }),
            prisma.listing.count({ where })
        ]);

        const formattedListings = listings.map((l) => ({
            ...l,
            _id: l.id,
            id: l.id,
            brand: { label: l.brandLabel, slug: l.brandSlug },
            carModel: { label: l.carModelLabel, slug: l.carModelSlug },
            city: { label: l.city?.name || '', slug: l.city?.slug || '' }
        }));

        return NextResponse.json(
            {
                success: true,
                data: formattedListings,
                pagination: { total, page, limit, pages: Math.ceil(total / limit) }
            },
            {
                status: 200,
                headers: {
                    'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
                }
            }
        );
    } catch (error) {
        console.error('Error fetching listings:', error);
        return NextResponse.json(
            { error: 'Failed to fetch listings' },
            {
                status: 500,
                headers: {
                    'Cache-Control': 'no-store, no-cache, must-revalidate'
                }
            }
        );
    }
}


export async function POST(request: NextRequest) {
    try {
        const ip = getClientIp(request);

        if (!checkRateLimit(ip)) {
            return NextResponse.json({ success: false, error: 'Too many requests. Please wait a moment.' }, { status: 429 });
        }

        let body: any;
        try {
            body = await request.json();
        } catch {
            return NextResponse.json({ success: false, error: 'Invalid JSON in request body' }, { status: 400 });
        }

        // Honeypot check
        if (body.website) {
            return NextResponse.json({ success: true, data: { _id: 'fake' } }, { status: 201 });
        }

        // Verify session / authorization token strictly across ALL environments
        const verifiedUser = await verifyAuth(request);
        if (!verifiedUser) {
            console.log('[API /api/listings POST] 401 Unauthorized: verifyAuth returned null');
            return NextResponse.json({ success: false, error: 'Authentication required. Please sign in to publish.' }, { status: 401 });
        }

        if (verifiedUser.isBanned) {
            console.log(`[API /api/listings POST] 403 Forbidden: User ${verifiedUser.uid} is suspended`);
            return NextResponse.json({ success: false, error: 'Your account has been suspended' }, { status: 403 });
        }

        // Server is the single source of truth for user ID
        const effectiveUserId = verifiedUser.uid;
        console.log(`[API /api/listings POST] Authorized publisher UID: ${effectiveUserId}`);

        // Prevent duplicate submissions within 60 seconds
        const numPrice = Number(body.price);
        if (effectiveUserId && body.title && !isNaN(numPrice)) {
            const existingDuplicate = await prisma.listing.findFirst({
                where: {
                    userId: effectiveUserId,
                    title: body.title,
                    price: numPrice,
                    createdAt: { gt: new Date(Date.now() - 60000) }
                }
            });
            if (existingDuplicate) {
                return NextResponse.json({ success: true, data: existingDuplicate }, { status: 200 });
            }
        }

        const result = await validateAndCreateListing(body, { userId: effectiveUserId });
        if (!result.success || !result.listing) {
            return NextResponse.json({ success: false, error: result.error || 'Failed to create listing' }, { status: 400 });
        }

        return NextResponse.json({ success: true, data: result.listing }, { status: 201 });
    } catch (error: any) {
        console.error('Error creating listing:', error);
        return NextResponse.json({ success: false, error: error?.message || 'Failed to create listing' }, { status: 500 });
    }
}
