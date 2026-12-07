import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { verifyAuth } from '@/lib/auth';
import { MAX_IMAGES_PER_LISTING, isValidImageObject } from '@/lib/listings/image-validation';
import { checkImportedLock } from '@/lib/import/feature-guard';
import { sanitizeListingDescription } from '@/lib/import/sanitize-description';

const revalidateListingPaths = (id: string) => {
    ['ar', 'fr'].forEach(locale => {
        revalidatePath(`/${locale}`);
        revalidatePath(`/${locale}/cars`);
        revalidatePath(`/${locale}/dashboard/listings`);
        revalidatePath(`/${locale}/cars/${id}`);
    });
};

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const { id } = params;
        if (!id) return NextResponse.json({ error: 'Listing ID is required' }, { status: 400 });

        const listing = await prisma.listing.findUnique({ where: { id }, include: { city: true } });
        if (!listing) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });

        const isOwner = listing.userId === authUser.uid || listing.userId === authUser.dbUserId;
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: Access denied' }, { status: 403 });
        }

        return NextResponse.json(listing);
    } catch (error) {
        console.error('Error fetching listing:', error);
        return NextResponse.json({ error: 'Failed to fetch listing' }, { status: 500 });
    }
}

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

function normalizeField(val: any): { label: string; slug: string } {
    if (!val) return { label: '', slug: '' };
    if (typeof val === 'string') {
        return { label: val, slug: slugify(val) };
    }
    if (typeof val === 'object') {
        const label = val.label || val.name || val.fr || val.ar || '';
        const slug = val.slug || slugify(label);
        return { label, slug };
    }
    return { label: String(val), slug: slugify(String(val)) };
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const { id } = params;
        if (!id) return NextResponse.json({ error: 'Listing ID is required' }, { status: 400 });

        const existingListing = await prisma.listing.findUnique({ where: { id } });
        if (!existingListing) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });

        const isOwner = existingListing.userId === authUser.uid || existingListing.userId === authUser.dbUserId;
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: You are not authorized to modify this listing' }, { status: 403 });
        }

        const importLock = await checkImportedLock(id);
        if (importLock.locked) {
            return NextResponse.json({
                error: importLock.error || 'This listing was created through the vehicle import workflow and cannot be modified directly outside the consent workflow.',
                code: 'IMPORTED_LISTING_LOCKED'
            }, { status: 400 });
        }

        const body = await request.json();
        // Discard any attempt to overwrite ownership or immutable fields
        const rest = { ...body };
        delete rest.userId;
        delete rest.id;
        delete rest.createdAt;
        const updateData: Record<string, unknown> = {};

        if (rest.title !== undefined) updateData.title = rest.title;
        if (rest.price !== undefined) {
            const isNumericInput =
                typeof rest.price === 'number' ||
                (typeof rest.price === 'string' && rest.price.trim().length > 0);
            const numPrice = isNumericInput ? Number(rest.price) : NaN;
            if (!Number.isFinite(numPrice) || numPrice < 100 || numPrice > 500_000_000) {
                return NextResponse.json({ error: 'Price must be between 100 and 500,000,000 DH' }, { status: 400 });
            }
            updateData.price = numPrice;
        }
        if (rest.description !== undefined) {
            if (rest.description === null) {
                updateData.description = null;
            } else if (typeof rest.description === 'string') {
                updateData.description = sanitizeListingDescription(rest.description);
            } else {
                return NextResponse.json({ error: 'Description must be a string or null' }, { status: 400 });
            }
        }
        if (rest.year !== undefined) {
            const isNumericInput =
                typeof rest.year === 'number' ||
                (typeof rest.year === 'string' && rest.year.trim().length > 0);
            const numYear = isNumericInput ? Number(rest.year) : NaN;
            const maxYear = new Date().getFullYear() + 1;
            if (!Number.isInteger(numYear) || numYear < 1950 || numYear > maxYear) {
                return NextResponse.json({ error: `Year must be between 1950 and ${maxYear}` }, { status: 400 });
            }
            updateData.year = numYear;
        }
        if (rest.mileage !== undefined) {
            if (rest.mileage === null || rest.mileage === '') {
                updateData.mileage = 0;
            } else {
                const numMileage = Number(rest.mileage);
                if (!Number.isFinite(numMileage) || numMileage < 0 || numMileage > 2000000) {
                    return NextResponse.json({ error: 'Mileage must be a valid number between 0 and 2,000,000 km' }, { status: 400 });
                }
                updateData.mileage = Math.round(numMileage);
            }
        }
        if (rest.phone !== undefined) {
            const rawPhone = (rest.phone || '').toString().trim();
            if (rawPhone) {
                const cleanPhone = rawPhone.replace(/[\s\-\+\(\)]/g, '');
                const phoneRegex = /^0[567]\d{8}$/;
                if (!phoneRegex.test(cleanPhone)) {
                    return NextResponse.json({ error: 'Invalid phone number format' }, { status: 400 });
                }
                updateData.phone = cleanPhone;
            } else {
                updateData.phone = '';
            }
        }
        if (rest.fuelType !== undefined || rest.fuel !== undefined) updateData.fuelType = rest.fuelType || rest.fuel;
        if (rest.transmission !== undefined) updateData.transmission = rest.transmission;
        if (rest.images !== undefined) {
            if (!Array.isArray(rest.images)) {
                return NextResponse.json({ error: 'Images must be an array' }, { status: 400 });
            }
            if (rest.images.length > MAX_IMAGES_PER_LISTING) {
                return NextResponse.json({ error: `Maximum ${MAX_IMAGES_PER_LISTING} images allowed` }, { status: 400 });
            }
            if (!rest.images.every(isValidImageObject)) {
                return NextResponse.json({ error: 'Invalid image format or non-permitted storage domain' }, { status: 400 });
            }
            updateData.images = rest.images;
        }

        if (rest.city) {
            const cityObj = normalizeField(rest.city);
            const citySlug = cityObj.slug || slugify(cityObj.label || 'morocco');
            const cityRecord = await prisma.city.upsert({
                where: { slug: citySlug },
                update: {},
                create: { name: cityObj.label || citySlug, slug: citySlug }
            });
            updateData.cityId = cityRecord.id;
        }

        if (rest.brand) {
            const brandObj = normalizeField(rest.brand);
            updateData.brandLabel = brandObj.label;
            updateData.brandSlug = brandObj.slug;
        }

        if (rest.carModel || rest.model) {
            const modelObj = normalizeField(rest.carModel || rest.model);
            updateData.carModelLabel = modelObj.label;
            updateData.carModelSlug = modelObj.slug;
        }

        if (rest.bodyType) {
            const bodyTypeObj = normalizeField(rest.bodyType);
            updateData.bodyTypeLabel = bodyTypeObj.label;
            updateData.bodyTypeSlug = bodyTypeObj.slug;
        }

        updateData.updatedAt = new Date();

        const updatedListing = await prisma.listing.update({
            where: { id },
            data: updateData
        });

        revalidateListingPaths(id);
        return NextResponse.json({ success: true, data: updatedListing });
    } catch (error: any) {
        console.error('Error updating listing:', error);
        return NextResponse.json({ error: error.message || 'Failed to update listing' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const { id } = params;
        if (!id) return NextResponse.json({ error: 'Listing ID is required' }, { status: 400 });

        const existingListing = await prisma.listing.findUnique({ where: { id } });
        if (!existingListing) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });

        const isOwner = existingListing.userId === authUser.uid || existingListing.userId === authUser.dbUserId;
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: You are not authorized to delete this listing' }, { status: 403 });
        }

        const importLock = await checkImportedLock(id);
        if (importLock.locked) {
            return NextResponse.json({
                error: importLock.error || 'This listing was created through the vehicle import workflow and cannot be deleted directly outside the consent workflow.',
                code: 'IMPORTED_LISTING_LOCKED'
            }, { status: 400 });
        }

        await prisma.listing.delete({ where: { id } });
        revalidateListingPaths(id);
        return NextResponse.json({ success: true, message: 'Listing deleted' });
    } catch (error) {
        console.error('Error deleting listing:', error);
        return NextResponse.json({ error: 'Failed to delete listing' }, { status: 500 });
    }
}
