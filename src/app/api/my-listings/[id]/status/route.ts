import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { verifyAuth } from '@/lib/auth';
import { checkImportedLock } from '@/lib/import/feature-guard';

// PATCH /api/my-listings/[id]/status - Update listing status only
export async function PATCH(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const { id } = params;
        if (!id) {
            return NextResponse.json({ error: 'Listing ID is required' }, { status: 400 });
        }

        const existingListing = await prisma.listing.findUnique({ where: { id } });
        if (!existingListing) {
            return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
        }

        // Verify ownership
        const isOwner = existingListing.userId === authUser.uid || existingListing.userId === authUser.dbUserId;
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return NextResponse.json({ error: 'Forbidden: Access denied' }, { status: 403 });
        }

        const importLock = await checkImportedLock(id);
        if (importLock.locked) {
            return NextResponse.json({
                error: importLock.error || 'This listing was created through the vehicle import workflow and cannot be modified directly outside the consent workflow.',
                code: 'IMPORTED_LISTING_LOCKED'
            }, { status: 400 });
        }

        const body = await request.json();
        const { status, visibility } = body;

        const isOwnerRepublishOrUnhide =
            !isAdmin &&
            ((typeof status === 'string' && ['approved', 'active'].includes(status)) || visibility === 'public');

        if (isOwnerRepublishOrUnhide) {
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

        const updateData: any = { updatedAt: new Date() };

        if (status) {
            const allowedStatuses = isAdmin 
                ? ['approved', 'active', 'paused', 'pending_review', 'rejected'] 
                : ['approved', 'active', 'paused'];
            if (!allowedStatuses.includes(status)) {
                return NextResponse.json({ error: `Invalid status: ${status}` }, { status: 400 });
            }

            if (!isAdmin && existingListing.status === 'rejected') {
                return NextResponse.json({ error: 'Cannot reactivate a rejected listing. Please contact support.' }, { status: 403 });
            }

            updateData.status = status;
            // If activating, update publishedAt
            if (status === 'approved' || status === 'active') {
                updateData.publishedAt = new Date();
                updateData.status = 'approved';
            }
        }

        if (visibility) {
            if (!['public', 'hidden'].includes(visibility)) {
                return NextResponse.json({ error: `Invalid visibility: ${visibility}` }, { status: 400 });
            }
            updateData.visibility = visibility;
        }

        let updatedListing;
        if (isOwnerRepublishOrUnhide) {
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
            updatedListing = await prisma.listing.update({
                where: { id },
                data: updateData
            });
        }

        // Revalidate paths
        ['ar', 'fr'].forEach(locale => {
            revalidatePath(`/${locale}`);
            revalidatePath(`/${locale}/cars`);
            revalidatePath(`/${locale}/dashboard/listings`);
            revalidatePath(`/${locale}/cars/${id}`);
        });

        return NextResponse.json({ success: true, data: updatedListing });
    } catch (error) {
        console.error('Error updating listing status:', error);
        return NextResponse.json({ error: 'Failed to update status' }, { status: 500 });
    }
}
