export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAuth, getClientIp, requireAdmin } from '@/lib/auth';

const reportSchema = z.object({
    listingId: z.string().min(1, 'Listing ID is required'),
    reason: z.enum(['scam', 'duplicate', 'wrong_info', 'spam', 'illegal', 'other']),
    message: z.string().max(500).optional(),
});

const RATE_LIMIT_WINDOW = 60 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const AUTO_HIDE_THRESHOLD = 3;
const rateLimitMap = new Map<string, { count: number; timestamp: number }>();
const inFlightReportKeys = new Set<string>();

function checkRateLimit(identifier: string): boolean {
    const now = Date.now();
    const record = rateLimitMap.get(identifier);
    if (!record || now - record.timestamp > RATE_LIMIT_WINDOW) {
        rateLimitMap.set(identifier, { count: 1, timestamp: now });
        return true;
    }
    if (record.count >= RATE_LIMIT_MAX) return false;
    record.count++;
    return true;
}

export async function POST(request: NextRequest) {
    let lockKey: string | null = null;
    try {
        const body = await request.json();
        const validation = reportSchema.safeParse(body);
        if (!validation.success) {
            return NextResponse.json({ success: false, error: validation.error.issues[0].message }, { status: 400 });
        }

        const { listingId, reason, message } = validation.data;
        const authUser = await verifyAuth(request);
        if (authUser?.isBanned) {
            return NextResponse.json({ success: false, error: 'Forbidden: Account is suspended' }, { status: 403 });
        }

        const userId = authUser?.uid || null;
        const clientIp = getClientIp(request);

        if (!userId && clientIp === 'unknown') {
            return NextResponse.json(
                { success: false, error: 'Unable to verify client IP for anonymous report. Please sign in to report.' },
                { status: 400 }
            );
        }

        const rateLimitKey = userId ? `user:${userId}` : `ip:${clientIp}`;
        if (!checkRateLimit(rateLimitKey)) {
            return NextResponse.json({ success: false, error: 'Rate limit exceeded. Please try again later.' }, { status: 429 });
        }

        // Prevent concurrent duplicate submissions for the same target + actor/IP
        const candidateLockKey = `${listingId}:${rateLimitKey}`;
        if (inFlightReportKeys.has(candidateLockKey)) {
            return NextResponse.json({ success: false, error: 'Report submission already in progress' }, { status: 429 });
        }
        inFlightReportKeys.add(candidateLockKey);
        lockKey = candidateLockKey;

        // Check listing exists
        const listing = await prisma.listing.findUnique({ where: { id: listingId } });
        if (!listing) return NextResponse.json({ success: false, error: 'Listing not found' }, { status: 404 });

        // Prevent self-reporting
        if (userId && (listing.userId === userId || listing.userId === authUser?.dbUserId)) {
            return NextResponse.json({ success: false, error: 'Cannot report your own listing' }, { status: 400 });
        }

        // DB-backed rate limit check across instances
        const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW);
        const recentReportsCount = await prisma.report.count({
            where: userId
                ? { reporterId: userId, createdAt: { gte: windowStart } }
                : { reporterIp: clientIp, reporterId: null, createdAt: { gte: windowStart } }
        });
        if (recentReportsCount >= RATE_LIMIT_MAX) {
            return NextResponse.json({ success: false, error: 'Rate limit exceeded. Please try again later.' }, { status: 429 });
        }

        const txResult = await prisma.$transaction(async (tx) => {
            // Deduplicate: by reporterId when authenticated, or by (listingId, reporterIp) when anonymous
            const existingReport = await tx.report.findFirst({
                where: userId
                    ? { listingId, reporterId: userId }
                    : { listingId, reporterId: null, reporterIp: clientIp }
            });
            if (existingReport) {
                return { duplicate: true as const };
            }

            const report = await tx.report.create({
                data: {
                    listingId,
                    reporterId: userId,
                    reporterIp: clientIp,
                    reason,
                    message: message || null,
                    status: 'open',
                }
            });

            await tx.listing.update({
                where: { id: listingId },
                data: {
                    reportsCount: { increment: 1 },
                    isReported: true,
                }
            });

            // Only authenticated, non-anonymous reports may trigger automatic hiding
            if (userId) {
                const distinctAuthReports = await tx.report.count({
                    where: {
                        listingId,
                        reporterId: { not: null },
                        status: 'open',
                    }
                });

                if (distinctAuthReports >= AUTO_HIDE_THRESHOLD) {
                    await tx.listing.update({
                        where: { id: listingId },
                        data: { visibility: 'hidden', status: 'pending_review' }
                    });
                }
            }

            return { duplicate: false as const, reportId: report.id };
        });

        if (txResult.duplicate) {
            return NextResponse.json({ success: false, error: 'You have already reported this listing' }, { status: 400 });
        }

        return NextResponse.json({
            success: true,
            message: 'Report submitted successfully',
            data: { reportId: txResult.reportId },
        }, { status: 201 });
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json({ success: false, error: 'You have already reported this listing' }, { status: 400 });
        }
        console.error('Error creating report:', error);
        return NextResponse.json({ success: false, error: 'Failed to submit report' }, { status: 500 });
    } finally {
        if (lockKey) {
            inFlightReportKeys.delete(lockKey);
        }
    }
}

export async function GET(request: NextRequest) {
    const authResult = await requireAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ success: false, error: authResult.error }, { status: authResult.status });
    }

    try {
        const { searchParams } = new URL(request.url);
        const status = searchParams.get('status');
        const listingId = searchParams.get('listingId');

        const where: any = {};
        if (status) where.status = status;
        if (listingId) where.listingId = listingId;

        const reports = await prisma.report.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: 100,
        });

        return NextResponse.json({ success: true, data: reports });
    } catch (error) {
        console.error('Error fetching reports:', error);
        return NextResponse.json({ success: false, error: 'Failed to fetch reports' }, { status: 500 });
    }
}
