import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/agency-auth';
import { getClientIp } from '@/lib/auth';
import { checkRateLimit } from '@/lib/listings/create-listing-service';
import { randomBytes } from 'crypto';
import {
    AGENCY_LIMITS,
    validateOptionalImageUrl,
    validateOptionalWebsite,
    validateStringField,
} from '@/lib/agency-validation';

export const dynamic = 'force-dynamic';

const inFlightRegistrations = new Set<string>();

function slugify(text: string): string {
    return text
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^\w\-]+/g, '')
        .replace(/\-\-+/g, '-')
        .replace(/^-+/, '')
        .replace(/-+$/, '');
}

export async function POST(request: NextRequest) {
    let lockUserId: string | null = null;
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized. Please log in to register an agency.' }, { status: 401 });
        }

        const clientIp = getClientIp(request);
        const rateLimitKey = clientIp !== 'unknown'
            ? `agency-register:ip:${clientIp}`
            : `agency-register:user:${user.id}`;
        if (!checkRateLimit(rateLimitKey)) {
            return NextResponse.json(
                { error: 'Too many requests. Please wait a moment.' },
                { status: 429 }
            );
        }

        if (inFlightRegistrations.has(user.id)) {
            return NextResponse.json(
                { error: 'Agency registration is already in progress.' },
                { status: 409 }
            );
        }
        inFlightRegistrations.add(user.id);
        lockUserId = user.id;

        const existingOwnedAgency = await prisma.business.findFirst({
            where: { ownerId: user.id },
            select: { id: true },
        });
        if (existingOwnedAgency) {
            return NextResponse.json(
                { error: 'You already have a registered agency.' },
                { status: 409 }
            );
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

        const nameRes = validateStringField(body.name, 'Name', {
            required: true,
            minLength: AGENCY_LIMITS.NAME_MIN,
            maxLength: AGENCY_LIMITS.NAME_MAX,
        });
        if (!nameRes.ok) return NextResponse.json({ error: nameRes.error }, { status: 400 });

        const cityRes = validateStringField(body.city, 'City', {
            required: true,
            minLength: 1,
            maxLength: AGENCY_LIMITS.CITY_MAX,
        });
        if (!cityRes.ok) return NextResponse.json({ error: cityRes.error }, { status: 400 });

        const addressRes = validateStringField(body.address, 'Address', {
            required: true,
            minLength: AGENCY_LIMITS.ADDRESS_MIN,
            maxLength: AGENCY_LIMITS.ADDRESS_MAX,
        });
        if (!addressRes.ok) return NextResponse.json({ error: addressRes.error }, { status: 400 });

        const phoneRes = validateStringField(body.phone, 'Phone', {
            required: true,
            minLength: AGENCY_LIMITS.PHONE_MIN,
            maxLength: AGENCY_LIMITS.PHONE_MAX,
        });
        if (!phoneRes.ok) return NextResponse.json({ error: phoneRes.error }, { status: 400 });

        const whatsappRes = validateStringField(body.whatsapp, 'WhatsApp', { maxLength: AGENCY_LIMITS.PHONE_MAX });
        if (!whatsappRes.ok) return NextResponse.json({ error: whatsappRes.error }, { status: 400 });

        const emailRes = validateStringField(body.email, 'Email', { maxLength: AGENCY_LIMITS.EMAIL_MAX });
        if (!emailRes.ok) return NextResponse.json({ error: emailRes.error }, { status: 400 });

        const websiteRes = validateOptionalWebsite(body.website);
        if (!websiteRes.ok) return NextResponse.json({ error: websiteRes.error }, { status: 400 });

        const descRes = validateStringField(body.description, 'Description', { maxLength: AGENCY_LIMITS.DESCRIPTION_MAX });
        if (!descRes.ok) return NextResponse.json({ error: descRes.error }, { status: 400 });

        const approxRes = validateStringField(body.approximateVehicles, 'Approximate vehicles', {
            maxLength: AGENCY_LIMITS.APPROX_VEHICLES_MAX,
        });
        if (!approxRes.ok) return NextResponse.json({ error: approxRes.error }, { status: 400 });

        const logoRes = validateOptionalImageUrl(body.logo, 'Logo');
        if (!logoRes.ok) return NextResponse.json({ error: logoRes.error }, { status: 400 });

        const coverRes = validateOptionalImageUrl(body.coverPhoto, 'Cover photo');
        if (!coverRes.ok) return NextResponse.json({ error: coverRes.error }, { status: 400 });

        // Look up existing city by slug (never create arbitrary City records)
        const citySlug = slugify(cityRes.value as string);
        if (!citySlug) {
            return NextResponse.json({ error: 'Invalid or unsupported city.' }, { status: 400 });
        }

        const cityRecord = await prisma.city.findUnique({
            where: { slug: citySlug },
        });
        if (!cityRecord) {
            return NextResponse.json({ error: 'Invalid or unsupported city.' }, { status: 400 });
        }

        // Generate unique slug for agency
        const baseSlug = slugify(nameRes.value as string) || `agency-${randomBytes(3).toString('hex')}`;
        let candidateSlug = baseSlug;
        let suffix = 1;

        while (true) {
            const existing = await prisma.business.findUnique({
                where: { slug: candidateSlug },
            });
            if (!existing) break;
            const randHex = randomBytes(2).toString('hex');
            candidateSlug = `${baseSlug}-${randHex}`;
            suffix++;
            if (suffix > 10) break;
        }

        const validatedCover = coverRes.value ?? null;
        const validatedLogo = logoRes.value ?? null;
        const photos: string[] = [];
        if (validatedCover) photos.push(validatedCover);

        const createResult = await prisma.$transaction(async (tx) => {
            const lockKey = `agency_owner:${user.id}`;
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

            const concurrentOwned = await tx.business.findFirst({
                where: { ownerId: user.id },
                select: { id: true },
            });
            if (concurrentOwned) {
                return { duplicate: true as const };
            }

            const newAgency = await tx.business.create({
                data: {
                    name: nameRes.value as string,
                    slug: candidateSlug,
                    cityId: cityRecord.id,
                    address: addressRes.value as string,
                    phone: phoneRes.value as string,
                    whatsapp: whatsappRes.value || (phoneRes.value as string),
                    email: emailRes.value ? emailRes.value.toLowerCase() : user.email,
                    website: websiteRes.value ?? null,
                    description: descRes.value ?? null,
                    logo: validatedLogo,
                    coverPhoto: validatedCover,
                    photos,
                    source: 'manual',
                    status: 'pending', // Pending admin approval
                    claimed: true,
                    ownerId: user.id,
                    verificationStatus: 'PENDING',
                    claimedAt: new Date(),
                    verificationMethod: 'admin_manual',
                    claimPhone: phoneRes.value as string,
                    claimNotes: approxRes.value ? `Approximate vehicles: ${approxRes.value}` : null,
                },
                include: { city: true },
            });

            return { duplicate: false as const, agency: newAgency };
        });

        if (createResult.duplicate) {
            return NextResponse.json(
                { error: 'You already have a registered agency.' },
                { status: 409 }
            );
        }

        return NextResponse.json({
            success: true,
            agency: createResult.agency,
        }, { status: 201 });
    } catch (error) {
        console.error('[Agency Register POST] Error:', error);
        return NextResponse.json({ error: 'Failed to register agency' }, { status: 500 });
    } finally {
        if (lockUserId) {
            inFlightRegistrations.delete(lockUserId);
        }
    }
}
