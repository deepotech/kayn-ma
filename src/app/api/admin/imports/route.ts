import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireStrictAdmin } from '@/lib/auth';
import { extractVehicleData } from '@/lib/import/ai-extractor';
import { sanitizeListingDescription } from '@/lib/import/sanitize-description';
import { isVehicleImportEnabled, VEHICLE_IMPORT_DISABLED_MESSAGE } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    const authResult = await requireStrictAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const { searchParams } = new URL(request.url);
        const status = searchParams.get('status') || 'ALL';
        const page = parseInt(searchParams.get('page') || '1');
        const limit = parseInt(searchParams.get('limit') || '20');
        const search = searchParams.get('search')?.trim();

        const where: any = {};
        if (status !== 'ALL') {
            where.status = status;
        }

        if (search) {
            where.OR = [
                { originalText: { contains: search, mode: 'insensitive' } },
                { sellerPhone: { contains: search } },
                { extractedBrand: { contains: search, mode: 'insensitive' } },
                { extractedModel: { contains: search, mode: 'insensitive' } }
            ];
        }

        const [items, total, counts] = await Promise.all([
            prisma.vehicleImport.findMany({
                where,
                include: {
                    publishedListing: {
                        select: { id: true, title: true, status: true, visibility: true }
                    }
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma.vehicleImport.count({ where }),
            prisma.vehicleImport.groupBy({
                by: ['status'],
                _count: true
            })
        ]);

        const statusCounts = counts.reduce((acc, c) => {
            acc[c.status] = c._count;
            return acc;
        }, {} as Record<string, number>);

        return NextResponse.json({
            success: true,
            data: items,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
            counts: statusCounts
        });
    } catch (err: any) {
        console.error('[GET /api/admin/imports error]:', err);
        return NextResponse.json({ success: false, error: 'Failed to fetch imports' }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    if (!isVehicleImportEnabled()) {
        return NextResponse.json({ success: false, error: VEHICLE_IMPORT_DISABLED_MESSAGE, code: 'FEATURE_DISABLED' }, { status: 503 });
    }

    const authResult = await requireStrictAdmin(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    try {
        const body = await request.json();
        const { originalText, sourceUrl, groupName, sellerPhone, sellerName, uploadedImages } = body;

        if (!originalText || typeof originalText !== 'string' || originalText.trim().length < 5) {
            return NextResponse.json({ success: false, error: 'Original seller-provided text is required' }, { status: 400 });
        }

        // Run extraction engine
        const extraction = extractVehicleData(originalText);

        const imagesArray = Array.isArray(uploadedImages) ? uploadedImages.map((img: any) => ({
            url: typeof img === 'string' ? img : img.url,
            publicId: typeof img === 'object' ? img.publicId : '',
            selected: true
        })) : [];

        const cleanPhone = sellerPhone?.trim() || extraction.fields.phone.value || null;

        const item = await prisma.vehicleImport.create({
            data: {
                sourceType: 'FACEBOOK_GROUP_MANUAL',
                sourceUrl: sourceUrl?.trim() || null,
                groupName: groupName?.trim() || null,
                originalText: originalText.trim(),
                uploadedImages: imagesArray,
                sellerName: sellerName?.trim() || null,
                sellerPhone: cleanPhone,
                extractedBrand: extraction.fields.brand.value,
                extractedModel: extraction.fields.model.value,
                extractedYear: extraction.fields.year.value,
                extractedPrice: extraction.fields.price.value,
                extractedMileage: extraction.fields.mileage.value,
                extractedFuelType: extraction.fields.fuelType.value,
                extractedTransmission: extraction.fields.transmission.value,
                extractedBodyType: extraction.fields.bodyType.value,
                extractedCondition: extraction.fields.condition.value,
                extractedCityId: extraction.fields.cityId.value,
                extractedDescription: sanitizeListingDescription(extraction.fields.description.value || originalText) || null,
                aiExtractionRaw: extraction.fields as any,
                confidenceScores: Object.fromEntries(Object.entries(extraction.fields).map(([k, v]) => [k, v.confidence])),
                detectedIssues: extraction.detectedIssues,
                status: 'RECEIVED',
                createdById: authResult.user.uid
            }
        });

        // Audit log
        await prisma.auditLog.create({
            data: {
                actorId: authResult.user.uid,
                actorEmail: authResult.user.email,
                action: 'import_created',
                targetType: 'vehicle_import',
                targetId: item.id,
                meta: { sourceUrl: item.sourceUrl, phone: item.sellerPhone }
            }
        });

        return NextResponse.json({ success: true, data: item }, { status: 201 });
    } catch (err: any) {
        console.error('[POST /api/admin/imports error]:', err);
        return NextResponse.json({ success: false, error: err?.message || 'Failed to create import' }, { status: 500 });
    }
}
