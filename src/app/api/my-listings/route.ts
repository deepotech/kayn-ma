import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAuth } from '@/lib/auth';
import { validateAndCreateListing, checkRateLimit } from '@/lib/listings/create-listing-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const requestedUserId = searchParams.get('userId');
        const status = searchParams.get('status');
        const q = searchParams.get('q');

        // Verify ownership: non-admins cannot query another user's listings
        let targetUserId = authUser.uid;
        if (requestedUserId) {
            if (requestedUserId === authUser.uid || requestedUserId === authUser.dbUserId) {
                targetUserId = requestedUserId;
            } else if (authUser.role === 'admin') {
                targetUserId = requestedUserId;
            } else {
                return NextResponse.json({ error: 'Forbidden: Access to another user\'s listings is denied' }, { status: 403 });
            }
        }

        const conditions: any[] = [];
        if (requestedUserId && authUser.role === 'admin') {
            conditions.push({ userId: targetUserId });
        } else {
            conditions.push({
                OR: [
                    { userId: authUser.uid },
                    { userId: authUser.dbUserId }
                ]
            });
        }

        if (status && status !== 'all') {
            conditions.push({ status });
        }

        if (q) {
            conditions.push({
                OR: [
                    { title: { contains: q, mode: 'insensitive' } },
                    { brandLabel: { contains: q, mode: 'insensitive' } },
                    { carModelLabel: { contains: q, mode: 'insensitive' } },
                ]
            });
        }

        const where: any = conditions.length === 1 ? conditions[0] : { AND: conditions };

        const listings = await prisma.listing.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            include: { city: true },
            take: 100
        });

        return NextResponse.json(listings);
    } catch (error) {
        console.error('Error fetching user listings:', error);
        return NextResponse.json({ error: 'Failed to fetch user listings' }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';

        if (!checkRateLimit(ip)) {
            return NextResponse.json({ success: false, error: 'Too many requests. Please wait a moment.' }, { status: 429 });
        }

        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ success: false, error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ success: false, error: 'Forbidden: Account is suspended' }, { status: 403 });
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

        // Enforce verified identity: client cannot assign arbitrary userId unless admin
        const effectiveUserId = (authUser.role === 'admin' && body.userId) ? body.userId : authUser.uid;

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
                return NextResponse.json({
                    success: true,
                    data: existingDuplicate,
                    _id: existingDuplicate.id,
                    ...existingDuplicate
                }, { status: 200 });
            }
        }

        // Normalize field aliases before validation
        if (!body.fuelType && body.fuel) body.fuelType = body.fuel;
        if (!body.carModel && body.model) body.carModel = body.model;

        // Strict validation: price [100/1000, 500000000], year [1950, new Date().getFullYear() + 1] via validateAndCreateListing
        const result = await validateAndCreateListing(body, {
            userId: effectiveUserId,
            isAdmin: authUser.role === 'admin'
        });

        if (!result.success || !result.listing) {
            return NextResponse.json({ success: false, error: result.error || 'Failed to create listing' }, { status: 400 });
        }

        const listing = result.listing;
        return NextResponse.json({
            success: true,
            data: listing,
            _id: listing.id,
            ...listing
        }, { status: 201 });
    } catch (error: any) {
        console.error('Error creating listing:', error);
        return NextResponse.json({ success: false, error: error.message || 'Failed to create listing' }, { status: 500 });
    }
}
