import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { verifyAuth } from '@/lib/auth';
import { sanitizeListingDescription } from '@/lib/import/sanitize-description';
import { isVehicleImportEnabled, checkImportedLock } from '@/lib/import/feature-guard';
import { MAX_IMAGES_PER_LISTING, isValidImageObject } from '@/lib/listings/image-validation';
import { PUBLIC_LISTING_SELECT } from '@/lib/listings/public-listing-select';

const revalidateListingPaths = (listingId: string) => {
    ['ar', 'fr'].forEach(locale => {
        revalidatePath(`/${locale}`);
        revalidatePath(`/${locale}/cars`);
        revalidatePath(`/${locale}/my-listings`);
        revalidatePath(`/${locale}/cars/${listingId}`);
    });
};

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const { id } = params;
        if (!id) return NextResponse.json({ error: 'Listing ID is required' }, { status: 400 });

        const listing = await prisma.listing.findFirst({
            where: {
                id,
                status: 'approved',
                visibility: 'public',
            },
            select: PUBLIC_LISTING_SELECT,
        });

        if (!listing) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });

        return NextResponse.json({ success: true, data: listing });
    } catch (error) {
        console.error('Error fetching listing:', error);
        return NextResponse.json({ error: 'Failed to fetch listing' }, { status: 500 });
    }
}

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const { id } = params;
        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

        // 1. Strict server-side authentication check
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }

        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is banned' }, { status: 403 });
        }

        // 2. Fetch existing listing WITHOUT vehicleImport relation (core query isolated)
        const existingListing = await prisma.listing.findUnique({
            where: { id }
        });

        if (!existingListing) {
            return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
        }

        // 3. Ownership / Admin authorization
        const isOwner = (existingListing.userId === authUser.uid || existingListing.userId === authUser.dbUserId);
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: You are not authorized to modify this listing' }, { status: 403 });
        }

        // 4. Guard against direct edits bypassing the VehicleImport consent workflow
        const importLock = await checkImportedLock(id);
        if (importLock.locked) {
            return NextResponse.json({
                error: importLock.error || 'This listing was created through the vehicle import workflow and cannot be modified directly outside the consent workflow.',
                code: 'IMPORTED_LISTING_LOCKED'
            }, { status: 400 });
        }

        const body = await request.json();
        const updateData: any = { updatedAt: new Date() };
        const isOwnerApproving =
            !isAdmin &&
            typeof body.status === 'string' &&
            ['approved', 'active', 'published'].includes(body.status);

        if (body.status !== undefined) {
            const allowedStatuses = isAdmin 
                ? ['approved', 'active', 'paused', 'pending_review', 'rejected'] 
                : ['approved', 'active', 'paused'];
            if (!allowedStatuses.includes(body.status)) {
                return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
            }

            if (isOwnerApproving) {
                if (existingListing.status === 'rejected') {
                    return NextResponse.json({ error: 'Cannot reactivate a rejected listing. Please contact support.' }, { status: 403 });
                }
                if (existingListing.status === 'pending_review') {
                    return NextResponse.json({ error: 'Listing is pending moderation review and cannot be republished.' }, { status: 403 });
                }
                if (existingListing.isReported) {
                    return NextResponse.json({ error: 'Reported listings cannot be republished until reviewed by moderation.' }, { status: 403 });
                }
                if (existingListing.visibility === 'hidden' && existingListing.status !== 'paused') {
                    return NextResponse.json({ error: 'Listing has been hidden by moderation and cannot be republished.' }, { status: 403 });
                }
            }

            updateData.status = body.status;
            if (['active', 'published', 'approved'].includes(body.status)) {
                updateData.publishedAt = new Date();
                updateData.status = 'approved';
            }
        }

        if (body.images !== undefined) {
            if (!Array.isArray(body.images)) {
                return NextResponse.json({ error: 'Images must be an array' }, { status: 400 });
            }
            if (body.images.length > MAX_IMAGES_PER_LISTING) {
                return NextResponse.json({ error: `Maximum ${MAX_IMAGES_PER_LISTING} images allowed` }, { status: 400 });
            }
            if (!body.images.every(isValidImageObject)) {
                return NextResponse.json({ error: 'Invalid image format or non-permitted storage domain' }, { status: 400 });
            }
            updateData.images = body.images;
        }

        const allowedUpdates = ['title', 'price', 'description', 'sold'];
        allowedUpdates.forEach(key => {
            if (body[key] !== undefined) {
                if (key === 'description' && typeof body[key] === 'string') {
                    updateData[key] = sanitizeListingDescription(body[key]);
                } else {
                    updateData[key] = body[key];
                }
            }
        });

        let updatedListing;
        if (isOwnerApproving) {
            const conditionalResult = await prisma.listing.updateMany({
                where: {
                    id,
                    status: { notIn: ['rejected', 'pending_review'] },
                    isReported: false,
                    OR: [
                        { visibility: 'public' },
                        { status: 'paused' }
                    ]
                },
                data: updateData
            });

            if (conditionalResult.count === 0) {
                return NextResponse.json(
                    { error: 'Listing moderation state changed concurrently. Action forbidden.' },
                    { status: 409 }
                );
            }

            updatedListing = await prisma.listing.findUnique({ where: { id } });
        } else {
            updatedListing = await prisma.listing.update({ where: { id }, data: updateData });
        }

        revalidateListingPaths(id);
        return NextResponse.json({ success: true, data: updatedListing });
    } catch (error) {
        console.error('Error updating listing:', error);
        return NextResponse.json({ error: 'Failed to update listing' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
    try {
        const { id } = params;
        if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

        // 1. Strict server-side authentication check
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }

        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is banned' }, { status: 403 });
        }

        // 2. Fetch existing listing WITHOUT vehicleImport relation (core query isolated)
        const existingListing = await prisma.listing.findUnique({
            where: { id }
        });

        if (!existingListing) {
            return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
        }

        // 3. Ownership / Admin authorization
        const isOwner = (existingListing.userId === authUser.uid || existingListing.userId === authUser.dbUserId);
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: You are not authorized to delete this listing' }, { status: 403 });
        }

        // 4. Guard against direct deletion bypassing the VehicleImport consent workflow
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
