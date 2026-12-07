'use server';

import prisma from '@/lib/db';
import { getCurrentUser } from '@/lib/server-auth';

/**
 * Verifies whether the currently authenticated session user has an active admin role.
 * Never trusts client-supplied email as proof of identity.
 */
export async function verifyAdminRole(_email?: string) {
    try {
        const sessionUser = await getCurrentUser();
        if (!sessionUser || !sessionUser.uid) {
            return { isAdmin: false, role: null };
        }

        let dbUser = await prisma.user.findUnique({
            where: { firebaseUid: sessionUser.uid },
            select: { role: true, isBanned: true }
        });

        if (!dbUser && sessionUser.email) {
            dbUser = await prisma.user.findFirst({
                where: {
                    email: { equals: sessionUser.email.trim(), mode: 'insensitive' }
                },
                select: { role: true, isBanned: true }
            });
        }

        if (!dbUser || dbUser.isBanned) {
            return { isAdmin: false, role: null };
        }

        return {
            isAdmin: dbUser.role === 'admin',
            role: dbUser.role
        };
    } catch (error: unknown) {
        console.error('[AdminCheck] Error:', error);
        return { isAdmin: false, role: null };
    }
}
