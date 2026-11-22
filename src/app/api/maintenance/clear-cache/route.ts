import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';

/**
 * GET is strictly disallowed for state-changing maintenance operations
 * to prevent accidental prefetching, crawler invalidations, and GET-based CSRF.
 */
export async function GET() {
    return NextResponse.json(
        { error: 'Method Not Allowed. Cache invalidation requires POST.' },
        { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } }
    );
}

/**
 * POST /api/maintenance/clear-cache
 * Requires admin or moderator role via Bearer token or session cookie.
 * Allows targeting specific paths, or revalidates key public hubs without
 * nuking the entire application root layout.
 */
export async function POST(request: NextRequest) {
    const authResult = await requireAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json(
            { error: authResult.error },
            { status: authResult.status, headers: { 'Cache-Control': 'no-store' } }
        );
    }

    try {
        let body: { paths?: string[] } = {};
        try {
            body = await request.json();
        } catch {
            // Body is optional; fallback to default scoped paths
            body = {};
        }

        // Target specific paths if supplied, otherwise revalidate primary hub routes
        const targetPaths = Array.isArray(body.paths) && body.paths.length > 0
            ? body.paths.filter((p): p is string => typeof p === 'string' && p.startsWith('/'))
            : [
                '/',
                '/cars',
                '/fr/cars',
                '/ar/cars',
                '/rent-agencies',
                '/fr/rent-agencies',
                '/ar/rent-agencies',
            ];

        for (const p of targetPaths) {
            revalidatePath(p);
        }

        return NextResponse.json(
            {
                success: true,
                message: `Cache revalidated for ${targetPaths.length} route(s).`,
                revalidatedPaths: targetPaths
            },
            {
                status: 200,
                headers: { 'Cache-Control': 'no-store' }
            }
        );
    } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Cache clear failed';
        return NextResponse.json(
            { error: message },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}
