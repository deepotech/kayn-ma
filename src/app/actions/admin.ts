'use server';

import prisma from '@/lib/db';

export async function verifyAdminRole(email: string) {
    if (!email) return { isAdmin: false, role: null };

    try {
        const dbUser = await prisma.user.findFirst({
            where: {
                email: { equals: email.trim(), mode: 'insensitive' }
            }
        });

        if (dbUser) {
            const isAdmin = dbUser.role === 'admin' && !dbUser.isBanned;
            return {
                isAdmin,
                role: dbUser.role
            };
        }

        return { isAdmin: false, role: null };
    } catch (error: unknown) {
        console.error('[AdminCheck] Error:', error);
        return { isAdmin: false, role: null };
    }
}
