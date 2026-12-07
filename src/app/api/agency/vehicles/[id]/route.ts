import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/agency-auth';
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

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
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

        return NextResponse.json({ success: true, vehicle });
    } catch (error) {
        console.error('[Agency Vehicle GET] Error:', error);
        return NextResponse.json({ error: 'Failed to fetch vehicle' }, { status: 500 });
    }
}

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
    return handleUpdateVehicle(request, params);
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    return handleUpdateVehicle(request, params);
}

async function handleUpdateVehicle(request: NextRequest, params: { id: string }) {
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

        const updateData: any = {};

        if (body.brand !== undefined) {
            const brandRes = validateRequiredVehicleText(body.brand, 'Brand', VEHICLE_LIMITS.BRAND_MAX);
            if (!brandRes.ok) return NextResponse.json({ error: brandRes.error }, { status: 400 });
            updateData.brand = brandRes.value;
            updateData.brandSlug = slugify(brandRes.value) || 'brand';
        }
        if (body.model !== undefined) {
            const modelRes = validateRequiredVehicleText(body.model, 'Model', VEHICLE_LIMITS.MODEL_MAX);
            if (!modelRes.ok) return NextResponse.json({ error: modelRes.error }, { status: 400 });
            updateData.model = modelRes.value;
            updateData.modelSlug = slugify(modelRes.value) || 'model';
        }
        if (body.year !== undefined) {
            const yearRes = validateVehicleYear(body.year);
            if (!yearRes.ok) return NextResponse.json({ error: yearRes.error }, { status: 400 });
            updateData.year = yearRes.value;
        }
        if (body.category !== undefined) {
            const catRes = validateRequiredVehicleText(body.category, 'Category', VEHICLE_LIMITS.SHORT_FIELD_MAX);
            if (!catRes.ok) return NextResponse.json({ error: catRes.error }, { status: 400 });
            updateData.category = catRes.value;
        }
        if (body.bodyType !== undefined) {
            const btRes = validateRequiredVehicleText(body.bodyType, 'Body type', VEHICLE_LIMITS.SHORT_FIELD_MAX);
            if (!btRes.ok) return NextResponse.json({ error: btRes.error }, { status: 400 });
            updateData.bodyType = btRes.value;
        }
        if (body.transmission !== undefined) {
            const trRes = validateRequiredVehicleText(body.transmission, 'Transmission', VEHICLE_LIMITS.SHORT_FIELD_MAX);
            if (!trRes.ok) return NextResponse.json({ error: trRes.error }, { status: 400 });
            updateData.transmission = trRes.value;
        }
        if (body.fuel !== undefined) {
            const fuelRes = validateRequiredVehicleText(body.fuel, 'Fuel', VEHICLE_LIMITS.SHORT_FIELD_MAX);
            if (!fuelRes.ok) return NextResponse.json({ error: fuelRes.error }, { status: 400 });
            updateData.fuel = fuelRes.value;
        }
        if (body.seats !== undefined) {
            const seatsRes = validateBoundedInteger(body.seats, 'Seats', 1, 50);
            if (!seatsRes.ok) return NextResponse.json({ error: seatsRes.error }, { status: 400 });
            updateData.seats = seatsRes.value;
        }
        if (body.doors !== undefined) {
            const doorsRes = validateBoundedInteger(body.doors, 'Doors', 1, 10);
            if (!doorsRes.ok) return NextResponse.json({ error: doorsRes.error }, { status: 400 });
            updateData.doors = doorsRes.value;
        }
        if (body.luggage !== undefined) {
            const luggageRes = validateBoundedInteger(body.luggage, 'Luggage', 0, 20);
            if (!luggageRes.ok) return NextResponse.json({ error: luggageRes.error }, { status: 400 });
            updateData.luggage = luggageRes.value;
        }
        if (body.color !== undefined) {
            const colorRes = validateOptionalVehicleText(body.color, 'Color', VEHICLE_LIMITS.COLOR_MAX);
            if (!colorRes.ok) return NextResponse.json({ error: colorRes.error }, { status: 400 });
            updateData.color = colorRes.value;
        }
        if (body.description !== undefined) {
            const descRes = validateOptionalVehicleText(body.description, 'Description', VEHICLE_LIMITS.DESCRIPTION_MAX);
            if (!descRes.ok) return NextResponse.json({ error: descRes.error }, { status: 400 });
            updateData.description = descRes.value;
        }
        if (body.images !== undefined) {
            const imagesRes = validateVehicleImages(body.images);
            if (!imagesRes.ok) return NextResponse.json({ error: imagesRes.error }, { status: 400 });
            updateData.images = imagesRes.value;
            updateData.featuredImage = imagesRes.value[0]?.url?.trim() || null;
        }
        if (body.dailyPrice !== undefined) {
            const dpRes = validatePositivePrice(body.dailyPrice, 'Daily price');
            if (!dpRes.ok) return NextResponse.json({ error: dpRes.error }, { status: 400 });
            updateData.dailyPrice = dpRes.value;
        }
        if (body.weeklyPrice !== undefined) {
            const wpRes = validateOptionalNonNegativeNumber(body.weeklyPrice, 'Weekly price');
            if (!wpRes.ok) return NextResponse.json({ error: wpRes.error }, { status: 400 });
            updateData.weeklyPrice = wpRes.value;
        }
        if (body.monthlyPrice !== undefined) {
            const mpRes = validateOptionalNonNegativeNumber(body.monthlyPrice, 'Monthly price');
            if (!mpRes.ok) return NextResponse.json({ error: mpRes.error }, { status: 400 });
            updateData.monthlyPrice = mpRes.value;
        }
        if (body.securityDeposit !== undefined) {
            const sdRes = validateOptionalNonNegativeNumber(body.securityDeposit, 'Security deposit');
            if (!sdRes.ok) return NextResponse.json({ error: sdRes.error }, { status: 400 });
            updateData.securityDeposit = sdRes.value;
        }
        if (body.minRentalDays !== undefined) {
            const mdRes = validateBoundedInteger(body.minRentalDays, 'Min rental days', 1, 365);
            if (!mdRes.ok) return NextResponse.json({ error: mdRes.error }, { status: 400 });
            updateData.minRentalDays = mdRes.value;
        }
        if (body.mileagePerDay !== undefined) {
            const mpdRes = validateOptionalBoundedInteger(body.mileagePerDay, 'Mileage per day', 0, 100000);
            if (!mpdRes.ok) return NextResponse.json({ error: mpdRes.error }, { status: 400 });
            updateData.mileagePerDay = mpdRes.value;
        }
        if (body.extraMileagePrice !== undefined) {
            const empRes = validateOptionalNonNegativeNumber(body.extraMileagePrice, 'Extra mileage price');
            if (!empRes.ok) return NextResponse.json({ error: empRes.error }, { status: 400 });
            updateData.extraMileagePrice = empRes.value;
        }
        if (body.deliveryFee !== undefined) {
            const dfRes = validateOptionalNonNegativeNumber(body.deliveryFee, 'Delivery fee');
            if (!dfRes.ok) return NextResponse.json({ error: dfRes.error }, { status: 400 });
            updateData.deliveryFee = dfRes.value;
        }
        if (body.airportDeliveryFee !== undefined) {
            const adfRes = validateOptionalNonNegativeNumber(body.airportDeliveryFee, 'Airport delivery fee');
            if (!adfRes.ok) return NextResponse.json({ error: adfRes.error }, { status: 400 });
            updateData.airportDeliveryFee = adfRes.value;
        }
        if (body.priceNotes !== undefined) {
            const pnRes = validateOptionalVehicleText(body.priceNotes, 'Price notes', VEHICLE_LIMITS.PRICE_NOTES_MAX);
            if (!pnRes.ok) return NextResponse.json({ error: pnRes.error }, { status: 400 });
            updateData.priceNotes = pnRes.value;
        }
        if (body.seasonPricing !== undefined) {
            const spRes = validateSeasonPricing(body.seasonPricing);
            if (!spRes.ok) return NextResponse.json({ error: spRes.error }, { status: 400 });
            updateData.seasonPricing = spRes.value;
        }
        if (body.status !== undefined) {
            const statusRes = validateVehicleStatus(body.status);
            if (!statusRes.ok) return NextResponse.json({ error: statusRes.error }, { status: 400 });
            updateData.status = statusRes.value;
        }
        if (body.order !== undefined) {
            const orderRes = validateBoundedInteger(body.order, 'Order', 0, 1000000);
            if (!orderRes.ok) return NextResponse.json({ error: orderRes.error }, { status: 400 });
            updateData.order = orderRes.value;
        }

        updateData.lastConfirmedAt = new Date();

        const updated = await prisma.agencyVehicle.update({
            where: { id: params.id },
            data: updateData
        });

        return NextResponse.json({ success: true, vehicle: updated });
    } catch (error) {
        console.error('[Agency Vehicle PUT] Error:', error);
        return NextResponse.json({ error: 'Failed to update vehicle' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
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

        await prisma.agencyVehicle.delete({
            where: { id: params.id }
        });

        return NextResponse.json({ success: true, message: 'Vehicle deleted successfully.' });
    } catch (error) {
        console.error('[Agency Vehicle DELETE] Error:', error);
        return NextResponse.json({ error: 'Failed to delete vehicle' }, { status: 500 });
    }
}
