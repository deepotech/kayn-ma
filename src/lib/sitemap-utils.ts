import prisma from '@/lib/db';
import { carCatalog } from '@/constants/car-brands-models';
import { CITIES } from '@/constants/cities';
import {
    SUPPORTED_MODEL_SLUGS,
    isModelPageSitemapEligible,
} from '@/lib/model-seo';
import { getCitySitemapUrls } from '@/lib/city-seo';
import { getBrandCitySitemapEntries } from '@/lib/brand-city-seo';

export { getCitySitemapUrls };

export const BASE_URL = 'https://www.cayn.ma';
export const LOCALES = ['ar', 'fr'];
export const SITEMAP_CHUNK_SIZE = 5000;

export interface SitemapUrl {
    url: string;
    lastModified?: Date;
    changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
    priority?: number;
}

export async function getTotalListingsCount(): Promise<number> {
    return prisma.listing.count({ where: { status: 'approved', visibility: 'public' } });
}

export async function getListingBatch(page: number, limit: number): Promise<any[]> {
    return prisma.listing.findMany({
        where: { status: 'approved', visibility: 'public' },
        select: { id: true, updatedAt: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: page * limit,
        take: limit,
    });
}

async function getExistingData() {
    // Group by brandSlug and cityId to find active combinations
    const grouped = await prisma.listing.groupBy({
        by: ['brandSlug', 'cityId'],
        where: { status: 'approved', visibility: 'public' },
    });

    // Fetch city slugs for the cityIds
    const cityIds = Array.from(new Set(grouped.map(g => g.cityId)));
    const cities = await prisma.city.findMany({
        where: { id: { in: cityIds } },
        select: { id: true, slug: true }
    });
    const citySlugMap = new Map(cities.map(c => [c.id, c.slug]));

    const activeBrands = new Set<string>();
    const activeCities = new Set<string>();
    const activeCombinations = new Set<string>();

    grouped.forEach(g => {
        const brand = g.brandSlug?.toLowerCase();
        const city = citySlugMap.get(g.cityId)?.toLowerCase();
        if (brand) activeBrands.add(brand);
        if (city) activeCities.add(city);
        if (brand && city) activeCombinations.add(`${brand}|${city}`);
    });

    return { activeBrands, activeCities, activeCombinations };
}

export async function getSeoLandingUrls(): Promise<SitemapUrl[]> {
    const urls: SitemapUrl[] = [];

    // Dynamically qualified cities from centralized city SEO module
    try {
        const cityUrls = await getCitySitemapUrls(prisma);
        urls.push(...cityUrls);
    } catch (e) {
        console.warn('Sitemap: skipping dynamic city URLs (DB unavailable):', e);
    }

    // Top qualified brands with sufficient real listings (>= 3 active listings)
    const QUALIFIED_BRANDS = ['volkswagen', 'hyundai', 'ford', 'dacia', 'bmw', 'peugeot', 'honda'];

    QUALIFIED_BRANDS.forEach(brandSlug => {
        LOCALES.forEach(locale => {
            urls.push({
                url: `${BASE_URL}/${locale}/cars/brand/${brandSlug}`,
                changeFrequency: 'weekly',
                priority: 0.8,
                lastModified: new Date()
            });
        });
    });

    return urls;
}

/**
 * Returns sitemap URLs for qualifying model landing pages (Phase 2A).
 *
 * Qualification:
 *  - Brand+model must be in SUPPORTED_MODEL_SLUGS whitelist
 *  - Must have >= INDEX_MIN_LISTINGS approved + public listings
 *
 * Uses a single groupBy query to avoid N+1 per model.
 */
export async function getModelLandingUrls(): Promise<SitemapUrl[]> {
    const urls: SitemapUrl[] = [];

    // Collect all whitelisted brand+model pairs
    type ModelPair = { brandSlug: string; modelSlug: string };
    const pairs: ModelPair[] = [];
    for (const [brandSlug, models] of Object.entries(SUPPORTED_MODEL_SLUGS)) {
        for (const modelSlug of models) {
            pairs.push({ brandSlug, modelSlug });
        }
    }

    if (pairs.length === 0) return urls;

    // Single grouped query across all whitelisted brand+model pairs
    const counts = await prisma.listing.groupBy({
        by: ['brandSlug', 'carModelSlug'],
        where: {
            status: 'approved',
            visibility: 'public',
            OR: pairs.map(p => ({
                brandSlug: { equals: p.brandSlug, mode: 'insensitive' as const },
                carModelSlug: { equals: p.modelSlug, mode: 'insensitive' as const },
            })),
        },
        _count: { _all: true },
    });

    // Build a lookup map: "brand|model" -> count
    const countMap = new Map<string, number>();
    for (const row of counts) {
        const key = `${row.brandSlug.toLowerCase()}|${row.carModelSlug.toLowerCase()}`;
        countMap.set(key, row._count._all);
    }

    // Emit URLs for pairs that meet threshold
    for (const { brandSlug, modelSlug } of pairs) {
        const key = `${brandSlug.toLowerCase()}|${modelSlug.toLowerCase()}`;
        const count = countMap.get(key) ?? 0;
        if (!isModelPageSitemapEligible(count)) continue;

        LOCALES.forEach(locale => {
            urls.push({
                url: `${BASE_URL}/${locale}/cars/brand/${brandSlug}/${modelSlug}`,
                changeFrequency: 'daily',
                priority: 0.8,
                lastModified: new Date(),
            });
        });
    }

    return urls;
}

/**
 * Returns sitemap URLs for qualifying brand-city landing pages (Phase 3C.2).
 *
 * Qualification:
 *  - Must have >= BRAND_CITY_INDEX_MIN_LISTINGS (3) approved + public listings
 *  - Canonical brand and city slugs only
 */
export async function getBrandCityLandingUrls(): Promise<SitemapUrl[]> {
    try {
        return await getBrandCitySitemapEntries(prisma);
    } catch (e) {
        console.warn('Sitemap: skipping dynamic brand-city URLs (DB unavailable):', e);
        return [];
    }
}
