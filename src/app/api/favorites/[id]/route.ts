import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAuth } from '@/lib/auth';

// DELETE /api/favorites/[id] - Remove a favorite
export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const userId = authUser.uid;

        const { id } = params;
        if (!id) {
            return NextResponse.json({ error: 'Favorite ID is required' }, { status: 400 });
        }

        // Try to delete by favorite ID or listingId for this user
        const result = await prisma.favorite.deleteMany({
            where: {
                userId,
                OR: [
                    { id },
                    { listingId: id }
                ]
            }
        });

        if (result.count === 0) {
            return NextResponse.json({ error: 'Favorite not found' }, { status: 404 });
        }

        return NextResponse.json({ success: true, message: 'Favorite removed' });
    } catch (error) {
        console.error('Error removing favorite:', error);
        return NextResponse.json({ error: 'Failed to remove favorite' }, { status: 500 });
    }
}
