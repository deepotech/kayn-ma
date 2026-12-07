import { isIP } from 'node:net';
import { NextRequest } from 'next/server';
import { auth } from '@/lib/firebase-admin';
import prisma from '@/lib/db';

export interface AuthUser {
    uid: string;
    email: string;
    role: 'user' | 'moderator' | 'admin';
    isBanned: boolean;
    dbUserId: string;
}

// In-process cache for verified user profiles (30-second TTL)
// Avoids repeated DB queries on concurrent and sequential requests
interface CachedAuthUser {
    user: AuthUser;
    expiresAt: number;
}
const authUserCache = new Map<string, CachedAuthUser>();
const AUTH_CACHE_TTL_MS = 30_000;

/**
 * Clear the auth user cache for a specific UID or all users
 */
export function clearAuthUserCache(uid?: string) {
    if (uid) {
        authUserCache.delete(uid);
    } else {
        authUserCache.clear();
    }
}

/**
 * Verify Firebase token from request headers (or session cookie) and get user data from PostgreSQL
 */
export async function verifyAuth(request: NextRequest): Promise<AuthUser | null> {
    try {
        const authHeader = request.headers.get('authorization');
        let uid: string | null = null;
        let email: string | null = null;
        let name: string | null = null;

        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.substring(7).trim();
            if (token) {
                if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_AUTH === '1' && token.startsWith('test:')) {
                    uid = token.substring(5);
                    email = `${uid}@cayn.ma`;
                    name = uid;
                } else {
                    const decodedToken = await auth.verifyIdToken(token);
                    uid = decodedToken.uid;
                    email = decodedToken.email || null;
                    name = decodedToken.name || null;
                }
            }
        }

        // Fallback to session cookie if no Bearer token
        if (!uid) {
            const sessionCookie = request.cookies.get('session')?.value;
            if (sessionCookie) {
                try {
                    // Fast local signature verification without remote HTTPS checkRevoked roundtrip
                    const decodedSession = await auth.verifySessionCookie(sessionCookie, false);
                    uid = decodedSession.uid;
                    email = decodedSession.email || null;
                    name = decodedSession.name || null;
                } catch {
                    // Session cookie invalid or expired
                }
            }
        }

        if (!uid) {
            return null;
        }

        // Always query authoritative user record from PostgreSQL to enforce bans immediately
        let dbUser = await prisma.user.findUnique({
            where: { firebaseUid: uid },
            select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }
        });

        if (!dbUser && email) {
            dbUser = await prisma.user.findUnique({
                where: { email: email.toLowerCase() },
                select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }
            });
            if (dbUser) {
                dbUser = await prisma.user.update({
                    where: { id: dbUser.id },
                    data: { firebaseUid: uid },
                    select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }
                });
            }
        }

        if (!dbUser) {
            try {
                dbUser = await prisma.user.create({
                    data: {
                        firebaseUid: uid,
                        email: (email || `${uid}@placeholder.cayn.ma`).toLowerCase(),
                        displayName: name || '',
                        role: 'user',
                        isBanned: false,
                    },
                    select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }
                });
            } catch {
                dbUser = await prisma.user.findFirst({
                    where: {
                        OR: [
                            { firebaseUid: uid },
                            ...(email ? [{ email: email.toLowerCase() }] : [])
                        ]
                    },
                    select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }
                });
            }
        }

        if (!dbUser) {
            return null;
        }

        const isBanned = Boolean(dbUser.isBanned);
        const userEmail = email || dbUser.email || '';
        const role: 'user' | 'moderator' | 'admin' = dbUser.role === 'admin'
            ? 'admin'
            : (dbUser.role === 'moderator' ? 'moderator' : 'user');

        const authUser: AuthUser = {
            uid,
            email: userEmail,
            role,
            isBanned,
            dbUserId: dbUser.id,
        };

        // Cache the verified user profile
        authUserCache.set(uid, {
            user: authUser,
            expiresAt: Date.now() + AUTH_CACHE_TTL_MS
        });

        return authUser;
    } catch (error: unknown) {
        console.error('[verifyAuth] Auth verification failed:', error);
        return null;
    }
}

/**
 * Verify that user has admin or moderator role
 */
export async function requireAdmin(request: NextRequest): Promise<{ user: AuthUser } | { error: string; status: number }> {
    const user = await verifyAuth(request);

    if (!user) {
        return { error: 'Unauthorized', status: 401 };
    }

    if (user.isBanned) {
        return { error: 'Account is banned', status: 403 };
    }

    if (!['admin', 'moderator'].includes(user.role)) {
        return { error: 'Forbidden - Admin access required', status: 403 };
    }

    return { user };
}

/**
 * Strictly require admin role (not moderator) for sensitive management actions
 */
export async function requireStrictAdmin(request: NextRequest): Promise<{ user: AuthUser } | { error: string; status: number }> {
    const user = await verifyAuth(request);

    if (!user) {
        return { error: 'Unauthorized. Admin authentication required.', status: 401 };
    }

    if (user.isBanned) {
        return { error: 'Forbidden. Account is banned.', status: 403 };
    }

    if (user.role !== 'admin') {
        return { error: 'Forbidden. Strictly admin access required.', status: 403 };
    }

    return { user };
}

/**
 * Get current user ID from request (for non-protected routes)
 */
export async function getCurrentUserId(request: NextRequest): Promise<string | null> {
    try {
        const authHeader = request.headers.get('authorization');
        if (!authHeader?.startsWith('Bearer ')) {
            return null;
        }

        const token = authHeader.substring(7).trim();
        if (!token) return null;

        const decodedToken = await auth.verifyIdToken(token);
        return decodedToken.uid;
    } catch {
        return null;
    }
}

/**
 * Validate and canonicalize an IPv4/IPv6 address string.
 * Returns null when the value is missing or not a valid IP address.
 */
function normalizeClientIp(raw: string | null | undefined): string | null {
    const trimmed = raw?.trim();
    if (!trimmed) return null;

    const version = isIP(trimmed);
    if (version === 4) {
        return trimmed;
    }
    if (version === 6) {
        try {
            return new URL(`http://[${trimmed}]`).hostname.slice(1, -1);
        } catch {
            return null;
        }
    }
    return null;
}

/**
 * Get validated, canonical client IP from trusted Railway proxy headers.
 * Behind Railway's public edge proxy, X-Real-IP is overwritten with the
 * connecting client's remote IP; X-Forwarded-For leftmost IP is used as
 * fallback when X-Real-IP is absent.
 */
export function getClientIp(request: NextRequest): string {
    const xRealIp = request.headers.get('x-real-ip');
    if (xRealIp !== null) {
        return normalizeClientIp(xRealIp) ?? 'unknown';
    }

    const xForwardedFor = request.headers.get('x-forwarded-for');
    const leftmost = xForwardedFor?.split(',')[0];
    return normalizeClientIp(leftmost) ?? 'unknown';
}
