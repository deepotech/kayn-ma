export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { Prisma } from '@prisma/client';
import { requireAdmin, clearAuthUserCache } from '@/lib/auth';

// PATCH /api/admin/users/[id]
export async function PATCH(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    const authResult = await requireAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const { id } = params;
        if (!id) {
            return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id },
            select: { id: true, firebaseUid: true, role: true, isBanned: true }
        });

        if (!targetUser) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        const isActorAdmin = authResult.user.role === 'admin';

        // Hierarchy guard: moderators can only manage ordinary 'user' accounts
        if (!isActorAdmin && (targetUser.role === 'admin' || targetUser.role === 'moderator')) {
            return NextResponse.json(
                { error: 'Forbidden: Moderators cannot modify administrator or moderator accounts' },
                { status: 403 }
            );
        }

        const body = await request.json();
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
        }

        // Explicit allowlist of mutable fields
        const allowedKeys = new Set(['isBanned', 'banReason', 'bannedUntil', 'role']);
        for (const key of Object.keys(body)) {
            if (!allowedKeys.has(key)) {
                return NextResponse.json({ error: `Field '${key}' is not modifiable` }, { status: 400 });
            }
        }

        const { isBanned, banReason, bannedUntil, role } = body as {
            isBanned?: unknown;
            banReason?: unknown;
            bannedUntil?: unknown;
            role?: unknown;
        };

        // Prevent self-modification of ban status or role
        if (targetUser.id === authResult.user.dbUserId && (isBanned !== undefined || role !== undefined)) {
            return NextResponse.json(
                { error: 'Forbidden: Cannot modify your own ban status or role' },
                { status: 403 }
            );
        }

        const updateData: Prisma.UserUpdateInput = {};

        if (isBanned !== undefined) {
            if (typeof isBanned !== 'boolean') {
                return NextResponse.json({ error: 'isBanned must be a boolean' }, { status: 400 });
            }
            updateData.isBanned = isBanned;
            if (!isBanned) {
                updateData.banReason = null;
                updateData.bannedUntil = null;
            }
        }

        if (banReason !== undefined) {
            if (banReason !== null && typeof banReason !== 'string') {
                return NextResponse.json({ error: 'banReason must be a string or null' }, { status: 400 });
            }
            updateData.banReason = typeof banReason === 'string' ? banReason.slice(0, 500) : null;
        }

        if (bannedUntil !== undefined) {
            if (bannedUntil === null) {
                updateData.bannedUntil = null;
            } else if (typeof bannedUntil === 'string' || typeof bannedUntil === 'number') {
                const d = new Date(bannedUntil);
                if (isNaN(d.getTime())) {
                    return NextResponse.json({ error: 'Invalid bannedUntil date format' }, { status: 400 });
                }
                updateData.bannedUntil = d;
            } else {
                return NextResponse.json({ error: 'Invalid bannedUntil value' }, { status: 400 });
            }
        }

        if (role !== undefined) {
            if (!isActorAdmin) {
                return NextResponse.json({ error: 'Forbidden: Only administrators can modify user roles' }, { status: 403 });
            }
            if (typeof role !== 'string' || !['user', 'moderator', 'admin'].includes(role)) {
                return NextResponse.json({ error: 'Invalid role. Must be user, moderator, or admin' }, { status: 400 });
            }
            updateData.role = role;
        }

        if (Object.keys(updateData).length === 0) {
            return NextResponse.json({ error: 'No valid fields provided for update' }, { status: 400 });
        }

        const user = await prisma.user.update({
            where: { id },
            data: updateData,
        });

        if (user.firebaseUid) {
            clearAuthUserCache(user.firebaseUid);
        }

        return NextResponse.json({
            success: true,
            user: {
                ...user,
                _id: user.id,
            },
        });
    } catch (error: unknown) {
        const errMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('[Admin User Update Error]', errMessage);
        return NextResponse.json(
            { error: 'Failed to update user' },
            { status: 500 }
        );
    }
}
