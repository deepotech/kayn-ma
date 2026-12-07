import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/agency-auth';
import {
    AGENCY_LIMITS,
    validateOptionalImageUrl,
    validateOptionalWebsite,
    validateStringField,
} from '@/lib/agency-validation';

export const dynamic = 'force-dynamic';

const MAX_OPENING_HOURS_BYTES = 4096;

function validateOpeningHours(
    value: unknown
): { ok: true; value: Array<{ day: string; hours: string }> | null } | { ok: false; error: string } {
    if (value === null) {
        return { ok: true, value: null };
    }
    if (!Array.isArray(value)) {
        return { ok: false, error: 'Opening hours must be an array of { day, hours } objects or null.' };
    }

    const normalized: Array<{ day: string; hours: string }> = [];
    for (const item of value) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            return { ok: false, error: 'Each opening hours entry must be an object with day and hours.' };
        }
        const { day, hours } = item as { day?: unknown; hours?: unknown };
        if (typeof day !== 'string' || typeof hours !== 'string') {
            return { ok: false, error: 'Opening hours day and hours must be strings.' };
        }
        const trimmedDay = day.trim();
        const trimmedHours = hours.trim();
        if (!trimmedDay || !trimmedHours || trimmedDay.length > 50 || trimmedHours.length > 100) {
            return { ok: false, error: 'Invalid opening hours entry.' };
        }
        normalized.push({ day: trimmedDay, hours: trimmedHours });
    }

    if (Buffer.byteLength(JSON.stringify(normalized), 'utf8') > MAX_OPENING_HOURS_BYTES) {
        return { ok: false, error: `Opening hours exceeds maximum size of ${MAX_OPENING_HOURS_BYTES} bytes.` };
    }

    return { ok: true, value: normalized };
}

export async function PUT(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { error: 'Unauthorized. Please log in.' },
                { status: 401 }
            );
        }

        const agency = await prisma.business.findFirst({
            where: { ownerId: user.id }
        });

        if (!agency) {
            return NextResponse.json(
                { error: 'No agency found for this account.' },
                { status: 404 }
            );
        }

        let body: any;
        try {
            body = await request.json();
        } catch {
            return NextResponse.json(
                { error: 'Invalid JSON in request body.' },
                { status: 400 }
            );
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
        }

        const updateData: any = {};

        if (body.name !== undefined) {
            const nameRes = validateStringField(body.name, 'Name', {
                required: true,
                minLength: AGENCY_LIMITS.NAME_MIN,
                maxLength: AGENCY_LIMITS.NAME_MAX,
            });
            if (!nameRes.ok) return NextResponse.json({ error: nameRes.error }, { status: 400 });
            updateData.name = nameRes.value;
        }

        if (body.phone !== undefined) {
            const phoneRes = validateStringField(body.phone, 'Phone', { maxLength: AGENCY_LIMITS.PHONE_MAX });
            if (!phoneRes.ok) return NextResponse.json({ error: phoneRes.error }, { status: 400 });
            updateData.phone = phoneRes.value;
        }

        if (body.whatsapp !== undefined) {
            const waRes = validateStringField(body.whatsapp, 'WhatsApp', { maxLength: AGENCY_LIMITS.PHONE_MAX });
            if (!waRes.ok) return NextResponse.json({ error: waRes.error }, { status: 400 });
            updateData.whatsapp = waRes.value;
        }

        if (body.email !== undefined) {
            const emailRes = validateStringField(body.email, 'Email', { maxLength: AGENCY_LIMITS.EMAIL_MAX });
            if (!emailRes.ok) return NextResponse.json({ error: emailRes.error }, { status: 400 });
            updateData.email = emailRes.value ? emailRes.value.toLowerCase() : null;
        }

        if (body.address !== undefined) {
            const addrRes = validateStringField(body.address, 'Address', {
                required: true,
                minLength: AGENCY_LIMITS.ADDRESS_MIN,
                maxLength: AGENCY_LIMITS.ADDRESS_MAX,
            });
            if (!addrRes.ok) return NextResponse.json({ error: addrRes.error }, { status: 400 });
            updateData.address = addrRes.value;
        }

        if (body.description !== undefined) {
            const descRes = validateStringField(body.description, 'Description', { maxLength: AGENCY_LIMITS.DESCRIPTION_MAX });
            if (!descRes.ok) return NextResponse.json({ error: descRes.error }, { status: 400 });
            updateData.description = descRes.value;
        }

        if (body.website !== undefined) {
            const websiteRes = validateOptionalWebsite(body.website);
            if (!websiteRes.ok) return NextResponse.json({ error: websiteRes.error }, { status: 400 });
            updateData.website = websiteRes.value;
        }

        if (body.openingHours !== undefined) {
            const hoursRes = validateOpeningHours(body.openingHours);
            if (!hoursRes.ok) return NextResponse.json({ error: hoursRes.error }, { status: 400 });
            updateData.openingHours = hoursRes.value;
        }

        if (body.logo !== undefined) {
            const logoRes = validateOptionalImageUrl(body.logo, 'Logo');
            if (!logoRes.ok) return NextResponse.json({ error: logoRes.error }, { status: 400 });
            updateData.logo = logoRes.value;
        }

        if (body.coverPhoto !== undefined) {
            const coverRes = validateOptionalImageUrl(body.coverPhoto, 'Cover photo');
            if (!coverRes.ok) return NextResponse.json({ error: coverRes.error }, { status: 400 });
            updateData.coverPhoto = coverRes.value;
            if (coverRes.value && !agency.photos.includes(coverRes.value)) {
                updateData.photos = [coverRes.value, ...agency.photos];
            }
        }

        const updated = await prisma.business.update({
            where: { id: agency.id },
            data: updateData
        });

        return NextResponse.json({
            success: true,
            agency: updated
        });
    } catch (error) {
        console.error('[Agency Profile API] Update error:', error);
        return NextResponse.json(
            { error: 'Failed to update agency profile.' },
            { status: 500 }
        );
    }
}
