export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import prisma from '@/lib/db';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

const PUBLIC_AGENCY_SELECT = {
    id: true,
    name: true,
    slug: true,
    address: true,
    phone: true,
    whatsapp: true,
    email: true,
    website: true,
    description: true,
    logo: true,
    coverPhoto: true,
    lat: true,
    lng: true,
    rating: true,
    reviewsCount: true,
    photos: true,
    mixedServices: true,
    noDeposit: true,
    priceLevel: true,
    openingHours: true,
    city: {
        select: {
            name: true,
            slug: true,
        },
    },
    categories: {
        select: {
            category: {
                select: {
                    name: true,
                    slug: true,
                },
            },
        },
    },
} satisfies Prisma.BusinessSelect;

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const rawCity = searchParams.get('city');
    const rawRating = searchParams.get('rating');
    const rawSearch = searchParams.get('search');
    const rawLimit = searchParams.get('limit');

    // Validate limit: default 50, strict positive integer, clamped to MAX_LIMIT (100)
    let limit = DEFAULT_LIMIT;
    if (rawLimit !== null && rawLimit.trim() !== '') {
        const trimmedLimit = rawLimit.trim();
        if (!/^\d+$/.test(trimmedLimit)) {
            return NextResponse.json(
                { error: 'Invalid limit parameter. Must be a positive integer.' },
                { status: 400 }
            );
        }
        const parsedLimit = Number(trimmedLimit);
        if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1) {
            return NextResponse.json(
                { error: 'Invalid limit parameter. Must be at least 1.' },
                { status: 400 }
            );
        }
        limit = Math.min(parsedLimit, MAX_LIMIT);
    }

    const where: Prisma.BusinessWhereInput = {
        status: 'active',
    };

    if (rawCity !== null) {
        const trimmedCity = rawCity.trim().toLowerCase();
        if (trimmedCity.length > 0) {
            where.city = { slug: trimmedCity };
        }
    }

    if (rawRating !== null && rawRating.trim() !== '') {
        const trimmedRating = rawRating.trim();
        const parsedRating = Number(trimmedRating);
        if (!Number.isFinite(parsedRating) || parsedRating < 0 || parsedRating > 5) {
            return NextResponse.json(
                { error: 'Invalid rating parameter. Must be a number between 0 and 5.' },
                { status: 400 }
            );
        }
        where.rating = { gte: parsedRating };
    }

    if (rawSearch !== null) {
        const trimmedSearch = rawSearch.trim();
        if (trimmedSearch.length > MAX_SEARCH_LENGTH) {
            return NextResponse.json(
                { error: `Invalid search parameter. Maximum length is ${MAX_SEARCH_LENGTH} characters.` },
                { status: 400 }
            );
        }
        if (trimmedSearch.length > 0) {
            where.name = { contains: trimmedSearch, mode: 'insensitive' };
        }
    }

    try {
        const agencies = await prisma.business.findMany({
            where,
            orderBy: [
                { rating: 'desc' },
                { reviewsCount: 'desc' }
            ],
            take: limit,
            select: PUBLIC_AGENCY_SELECT,
        });

        return NextResponse.json(agencies);
    } catch (error) {
        console.error("Error fetching agencies:", error);
        return NextResponse.json({ error: 'Failed to fetch agencies' }, { status: 500 });
    }
}
