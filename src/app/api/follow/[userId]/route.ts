import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAuth } from '@/lib/auth';

// GET /api/follow/[userId] - Check if following
export async function GET(
    request: NextRequest,
    { params }: { params: { userId: string } }
) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const followerId = authUser.uid;

        const followingId = params.userId;
        if (!followingId) {
            return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
        }

        const exists = await prisma.follow.findUnique({
            where: {
                followerId_followingId: {
                    followerId,
                    followingId
                }
            }
        });

        return NextResponse.json({
            success: true,
            isFollowing: !!exists
        });
    } catch (error) {
        console.error('Error checking follow status:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// POST /api/follow/[userId] - Follow user
export async function POST(
    request: NextRequest,
    { params }: { params: { userId: string } }
) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const followerId = authUser.uid;

        const followingId = params.userId;
        if (!followingId) {
            return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
        }

        if (followerId === followingId) {
            return NextResponse.json({ error: 'Cannot follow self' }, { status: 400 });
        }

        await prisma.follow.upsert({
            where: {
                followerId_followingId: {
                    followerId,
                    followingId
                }
            },
            update: {},
            create: {
                followerId,
                followingId
            }
        });

        return NextResponse.json({
            success: true,
            isFollowing: true
        });
    } catch (error) {
        console.error('Error following user:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// DELETE /api/follow/[userId] - Unfollow user
export async function DELETE(
    request: NextRequest,
    { params }: { params: { userId: string } }
) {
    try {
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (authUser.isBanned) {
            return NextResponse.json({ error: 'Forbidden: Account is suspended' }, { status: 403 });
        }
        const followerId = authUser.uid;

        const followingId = params.userId;
        if (!followingId) {
            return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
        }

        await prisma.follow.deleteMany({
            where: {
                followerId,
                followingId
            }
        });

        return NextResponse.json({
            success: true,
            isFollowing: false
        });
    } catch (error) {
        console.error('Error unfollowing user:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
