import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/agency-auth';
import { randomBytes } from 'crypto';
import {
    validateBoundedInteger,
    validateOptionalBoundedInteger,
    validateOptionalNonNegativeNumber,
    validateOptionalVehicleText,
    validatePositivePrice,
    validateRequiredVehicleText,
    validateSeasonPricing,
    validateVehicleImages,
    validateVehicleStatus,
    validateVehicleYear,
    VEHICLE_LIMITS,
} from '@/lib/agency-vehicle-validation';

export const dynamic = 'force-dynamic';

function slugify(text: string): string {
    return text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^\w\-]+/g, '')
        .replace(/\-\-+/g, '-')
        .replace(/^-+/, '')
        .replace(/-+$/, '');
}

export async function GET(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const agency = await prisma.business.findFirst({
            where: { ownerId: user.id }
        });

        if (!agency) {
            return NextResponse.json({ error: 'Agency not found' }, { status: 404 });
        }

        const vehicles = await prisma.agencyVehicle.findMany({
            where: { agencyId: agency.id },
            orderBy: [
                { order: 'asc' },
                { createdAt: 'desc' }
            ]
        });

        return NextResponse.json({ success: true, vehicles });
    } catch (error) {
        console.error('[Agency Vehicles GET] Error:', error);
        return NextResponse.json({ error: 'Failed to fetch vehicles' }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const agency = await prisma.business.findFirst({
            where: { ownerId: user.id }
        });

        if (!agency) {
            return NextResponse.json({ error: 'You do not own an agency yet.' }, { status: 404 });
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

        const brandRes = validateRequiredVehicleText(body.brand, 'Brand', VEHICLE_LIMITS.BRAND_MAX);
        if (!brandRes.ok) return NextResponse.json({ error: brandRes.error }, { status: 400 });

        const modelRes = validateRequiredVehicleText(body.model, 'Model', VEHICLE_LIMITS.MODEL_MAX);
        if (!modelRes.ok) return NextResponse.json({ error: modelRes.error }, { status: 400 });

        const yearRes = validateVehicleYear(body.year);
        if (!yearRes.ok) return NextResponse.json({ error: yearRes.error }, { status: 400 });

        const dailyPriceRes = validatePositivePrice(body.dailyPrice, 'Daily price');
        if (!dailyPriceRes.ok) return NextResponse.json({ error: dailyPriceRes.error }, { status: 400 });

        // Optional numeric / pricing fields
        const weeklyPriceRes = body.weeklyPrice !== undefined
            ? validateOptionalNonNegativeNumber(body.weeklyPrice, 'Weekly price')
            : { ok: true as const, value: null };
        if (!weeklyPriceRes.ok) return NextResponse.json({ error: weeklyPriceRes.error }, { status: 400 });

        const monthlyPriceRes = body.monthlyPrice !== undefined
            ? validateOptionalNonNegativeNumber(body.monthlyPrice, 'Monthly price')
            : { ok: true as const, value: null };
        if (!monthlyPriceRes.ok) return NextResponse.json({ error: monthlyPriceRes.error }, { status: 400 });

        const depositRes = body.securityDeposit !== undefined
            ? validateOptionalNonNegativeNumber(body.securityDeposit, 'Security deposit')
            : { ok: true as const, value: null };
        if (!depositRes.ok) return NextResponse.json({ error: depositRes.error }, { status: 400 });

        const extraMileageRes = body.extraMileagePrice !== undefined
            ? validateOptionalNonNegativeNumber(body.extraMileagePrice, 'Extra mileage price')
            : { ok: true as const, value: null };
        if (!extraMileageRes.ok) return NextResponse.json({ error: extraMileageRes.error }, { status: 400 });

        const deliveryFeeRes = body.deliveryFee !== undefined
            ? validateOptionalNonNegativeNumber(body.deliveryFee, 'Delivery fee')
            : { ok: true as const, value: null };
        if (!deliveryFeeRes.ok) return NextResponse.json({ error: deliveryFeeRes.error }, { status: 400 });

        const airportFeeRes = body.airportDeliveryFee !== undefined
            ? validateOptionalNonNegativeNumber(body.airportDeliveryFee, 'Airport delivery fee')
            : { ok: true as const, value: null };
        if (!airportFeeRes.ok) return NextResponse.json({ error: airportFeeRes.error }, { status: 400 });

        const seatsRes = (body.seats !== undefined && body.seats !== null && body.seats !== '')
            ? validateBoundedInteger(body.seats, 'Seats', 1, 50)
            : { ok: true as const, value: 5 };
        if (!seatsRes.ok) return NextResponse.json({ error: seatsRes.error }, { status: 400 });

        const doorsRes = (body.doors !== undefined && body.doors !== null && body.doors !== '')
            ? validateBoundedInteger(body.doors, 'Doors', 1, 10)
            : { ok: true as const, value: 4 };
        if (!doorsRes.ok) return NextResponse.json({ error: doorsRes.error }, { status: 400 });

        const luggageRes = (body.luggage !== undefined && body.luggage !== null && body.luggage !== '')
            ? validateBoundedInteger(body.luggage, 'Luggage', 0, 20)
            : { ok: true as const, value: 2 };
        if (!luggageRes.ok) return NextResponse.json({ error: luggageRes.error }, { status: 400 });

        const minDaysRes = (body.minRentalDays !== undefined && body.minRentalDays !== null && body.minRentalDays !== '')
            ? validateBoundedInteger(body.minRentalDays, 'Min rental days', 1, 365)
            : { ok: true as const, value: 1 };
        if (!minDaysRes.ok) return NextResponse.json({ error: minDaysRes.error }, { status: 400 });

        const mileageRes = body.mileagePerDay !== undefined
            ? validateOptionalBoundedInteger(body.mileagePerDay, 'Mileage per day', 0, 100000)
            : { ok: true as const, value: null };
        if (!mileageRes.ok) return NextResponse.json({ error: mileageRes.error }, { status: 400 });

        // Optional text fields
        const categoryRes = (body.category !== undefined && body.category !== null && body.category !== '')
            ? validateRequiredVehicleText(body.category, 'Category', VEHICLE_LIMITS.SHORT_FIELD_MAX)
            : { ok: true as const, value: 'economy' };
        if (!categoryRes.ok) return NextResponse.json({ error: categoryRes.error }, { status: 400 });

        const bodyTypeRes = (body.bodyType !== undefined && body.bodyType !== null && body.bodyType !== '')
            ? validateRequiredVehicleText(body.bodyType, 'Body type', VEHICLE_LIMITS.SHORT_FIELD_MAX)
            : { ok: true as const, value: 'sedan' };
        if (!bodyTypeRes.ok) return NextResponse.json({ error: bodyTypeRes.error }, { status: 400 });

        const transmissionRes = (body.transmission !== undefined && body.transmission !== null && body.transmission !== '')
            ? validateRequiredVehicleText(body.transmission, 'Transmission', VEHICLE_LIMITS.SHORT_FIELD_MAX)
            : { ok: true as const, value: 'Manual' };
        if (!transmissionRes.ok) return NextResponse.json({ error: transmissionRes.error }, { status: 400 });

        const fuelRes = (body.fuel !== undefined && body.fuel !== null && body.fuel !== '')
            ? validateRequiredVehicleText(body.fuel, 'Fuel', VEHICLE_LIMITS.SHORT_FIELD_MAX)
            : { ok: true as const, value: 'Diesel' };
        if (!fuelRes.ok) return NextResponse.json({ error: fuelRes.error }, { status: 400 });

        const colorRes = body.color !== undefined
            ? validateOptionalVehicleText(body.color, 'Color', VEHICLE_LIMITS.COLOR_MAX)
            : { ok: true as const, value: null };
        if (!colorRes.ok) return NextResponse.json({ error: colorRes.error }, { status: 400 });

        const descRes = body.description !== undefined
            ? validateOptionalVehicleText(body.description, 'Description', VEHICLE_LIMITS.DESCRIPTION_MAX)
            : { ok: true as const, value: null };
        if (!descRes.ok) return NextResponse.json({ error: descRes.error }, { status: 400 });

        const priceNotesRes = body.priceNotes !== undefined
            ? validateOptionalVehicleText(body.priceNotes, 'Price notes', VEHICLE_LIMITS.PRICE_NOTES_MAX)
            : { ok: true as const, value: null };
        if (!priceNotesRes.ok) return NextResponse.json({ error: priceNotesRes.error }, { status: 400 });

        // Status
        const statusRes = (body.status !== undefined && body.status !== null && body.status !== '')
            ? validateVehicleStatus(body.status)
            : { ok: true as const, value: 'AVAILABLE' as const };
        if (!statusRes.ok) return NextResponse.json({ error: statusRes.error }, { status: 400 });

        // Images
        let validImages: Array<{ url: string; publicId?: string }> = [];
        if (body.images !== undefined && body.images !== null) {
            const imagesRes = validateVehicleImages(body.images);
            if (!imagesRes.ok) return NextResponse.json({ error: imagesRes.error }, { status: 400 });
            validImages = imagesRes.value;
        }

        // Season pricing
        const seasonPricingRes = body.seasonPricing !== undefined
            ? validateSeasonPricing(body.seasonPricing)
            : { ok: true as const, value: null };
        if (!seasonPricingRes.ok) return NextResponse.json({ error: seasonPricingRes.error }, { status: 400 });

        const brandSlug = slugify(brandRes.value) || 'brand';
        const modelSlug = slugify(modelRes.value) || 'model';

        // Generate a unique slug
        const baseSlug = `${brandSlug}-${modelSlug}-${yearRes.value}`;
        let candidateSlug = baseSlug;
        let suffix = 1;

        while (true) {
            const existing = await prisma.agencyVehicle.findUnique({
                where: { slug: candidateSlug }
            });
            if (!existing) break;
            const randSuffix = randomBytes(2).toString('hex');
            candidateSlug = `${baseSlug}-${randSuffix}`;
            suffix++;
            if (suffix > 10) break;
        }

        const featuredImage = validImages[0]?.url?.trim() || null;

        const vehicle = await prisma.agencyVehicle.create({
            data: {
                agencyId: agency.id,
                brand: brandRes.value,
                brandSlug,
                model: modelRes.value,
                modelSlug,
                year: yearRes.value,
                category: categoryRes.value,
                bodyType: bodyTypeRes.value,
                transmission: transmissionRes.value,
                fuel: fuelRes.value,
                seats: seatsRes.value,
                doors: doorsRes.value,
                luggage: luggageRes.value,
                color: colorRes.value,
                description: descRes.value,
                images: validImages,
                featuredImage,
                dailyPrice: dailyPriceRes.value,
                weeklyPrice: weeklyPriceRes.value,
                monthlyPrice: monthlyPriceRes.value,
                securityDeposit: depositRes.value,
                minRentalDays: minDaysRes.value,
                mileagePerDay: mileageRes.value,
                extraMileagePrice: extraMileageRes.value,
                deliveryFee: deliveryFeeRes.value,
                airportDeliveryFee: airportFeeRes.value,
                priceNotes: priceNotesRes.value,
                seasonPricing: seasonPricingRes.value ?? undefined,
                status: statusRes.value,
                slug: candidateSlug,
                lastConfirmedAt: new Date()
            }
        });

        return NextResponse.json({
            success: true,
            vehicle
        }, { status: 201 });
    } catch (error) {
        console.error('[Agency Vehicles POST] Error:', error);
        return NextResponse.json(
            { error: 'Failed to create vehicle.' },
            { status: 500 }
        );
    }
}
