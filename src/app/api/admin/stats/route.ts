export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

// GET /api/admin/stats
export async function GET(request: NextRequest) {
    const authResult = await requireAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        // Optimized conditional aggregation: 2 raw queries instead of 7 separate full table count queries
        const listingCountsPromise = prisma.$queryRaw<Array<{
            total: number | bigint;
            pending: number | bigint;
            approved: number | bigint;
            rejected: number | bigint;
            reported: number | bigint;
        }>>`
            SELECT
                COUNT(*)::int as total,
                COUNT(*) FILTER (WHERE status = 'pending_review')::int as pending,
                COUNT(*) FILTER (WHERE status = 'approved')::int as approved,
                COUNT(*) FILTER (WHERE status = 'rejected')::int as rejected,
                COUNT(*) FILTER (WHERE "isReported" = true)::int as reported
            FROM "Listing"
        `;

        const userCountsPromise = prisma.$queryRaw<Array<{
            total: number | bigint;
            banned: number | bigint;
        }>>`
            SELECT
                COUNT(*)::int as total,
                COUNT(*) FILTER (WHERE "isBanned" = true)::int as banned
            FROM "User"
        `;

        let timerId: NodeJS.Timeout | undefined;
        const timeoutPromise = new Promise<never>((_, reject) => {
            timerId = setTimeout(() => {
                reject(new Error('ADMIN_STATS_TIMEOUT'));
            }, 8000);
            if (typeof timerId.unref === 'function') timerId.unref();
        });

        const [listingRows, userRows] = await Promise.race([
            Promise.all([listingCountsPromise, userCountsPromise]),
            timeoutPromise
        ]).finally(() => {
            if (timerId) clearTimeout(timerId);
        });

        const lRow = listingRows[0] || { total: 0, pending: 0, approved: 0, rejected: 0, reported: 0 };
        const uRow = userRows[0] || { total: 0, banned: 0 };

        const stats = {
            totalListings: Number(lRow.total),
            pendingListings: Number(lRow.pending),
            approvedListings: Number(lRow.approved),
            rejectedListings: Number(lRow.rejected),
            totalUsers: Number(uRow.total),
            bannedUsers: Number(uRow.banned),
            reportsCount: Number(lRow.reported),
            reportsPending: Number(lRow.reported),
        };

        return NextResponse.json(stats);
    } catch (error: unknown) {
        const errMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('[Admin Stats Error]', errMessage);
        return NextResponse.json(
            { error: 'Failed to fetch stats' },
            { status: 500 }
        );
    }
}
