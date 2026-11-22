/**
 * brand-city-seo.ts
 * Centralized Single Source of Truth for Brand-City SEO Qualification & Policies.
 *
 * Covers:
 *  - Minimum qualifying listing threshold (BRAND_CITY_INDEX_MIN_LISTINGS = 3)
 *  - Indexability policy and robots directives (3+ -> index, follow; 0-2 -> noindex, follow)
 *  - Brand & City canonical slug validation
 *  - Internal-link qualification for brand landing pages
 *  - Dynamic sitemap qualification and URL generation
 */

import * as React from 'react';
import { carCatalog } from '@/constants/car-brands-models';
import { BRANDS } from '@/constants/data';
import { resolveCanonicalCitySlug, isValidCitySlug } from '@/lib/city-seo';

const serverCache = typeof (React as any).cache === 'function'
    ? (React as any).cache
    : <T extends (...args: any[]) => any>(fn: T): T => fn;

export const BASE_URL = 'https://www.cayn.ma';
export const LOCALES = ['ar', 'fr'] as const;

/**
 * Minimum approved + public listings required for a brand-city page to be indexable
 * and eligible for internal links and sitemap inclusion.
 *
 * Threshold: >= 3 listings.
 * - 0, 1, or 2 listings: noindex, follow (protects against thin content and index volatility).
 * - 3 or more listings: index, follow (represents a meaningful selection for car buyers).
 */
export const BRAND_CITY_INDEX_MIN_LISTINGS = 3;

/**
 * Validates a brand slug against the authoritative brand catalogs (carCatalog and BRANDS).
 * Returns the canonical lowercase brand slug, or null if unrecognized.
 */
export function validateBrandSlug(brandSlug: string | null | undefined): string | null {
    if (!brandSlug || typeof brandSlug !== 'string') return null;
    const lower = brandSlug.toLowerCase().trim();
    const fromCatalog = carCatalog.find(b => b.slug.toLowerCase() === lower);
    if (fromCatalog) return fromCatalog.slug;
    const fromBrands = BRANDS.find(b => b.id.toLowerCase() === lower);
    if (fromBrands) return fromBrands.id.toLowerCase();
    return null;
}

/**
 * Validates a city slug and resolves any aliases to the canonical ASCII city slug.
 * Returns the canonical slug, or null if unrecognized.
 */
export function validateCitySlug(citySlug: string | null | undefined): string | null {
    return resolveCanonicalCitySlug(citySlug);
}

/**
 * Whether a brand-city inventory count satisfies the minimum threshold.
 * Safe against negative numbers, NaN, null, and non-number types.
 */
export function isBrandCityInventoryQualified(count: number | null | undefined): boolean {
    if (typeof count !== 'number' || isNaN(count)) return false;
    return count >= BRAND_CITY_INDEX_MIN_LISTINGS;
}

/**
 * Evaluates whether a brand-city page qualifies for indexation.
 *
 * Rules:
 *  - >= 3 listings -> true (indexable)
 *  - < 3 listings (including 0, 1, 2, or negative) -> false (noindex)
 */
export function isBrandCityIndexable(count: number | null | undefined): boolean {
    return isBrandCityInventoryQualified(count);
}

/**
 * Returns the robots directive for a brand-city page based on listing inventory.
 *
 * - >= 3 listings: undefined (defaults to index, follow in Next.js App Router)
 * - 0, 1, or 2 listings: { index: false, follow: true }
 */
export function getBrandCityRobots(
    count: number | null | undefined
): { index: boolean; follow: boolean } | undefined {
    return isBrandCityIndexable(count) ? undefined : { index: false, follow: true };
}

/**
 * Whether a brand-city page qualifies for dynamic sitemap inclusion.
 * Strict invariant: Sitemap eligibility exactly equals indexability (count >= 3).
 * Zero noindex pages may ever enter the sitemap.
 */
export function isBrandCitySitemapEligible(count: number | null | undefined): boolean {
    return isBrandCityIndexable(count);
}

/**
 * Filter curated brand-page cities based on qualifying inventory counts.
 * Pure function: takes a map of { [citySlug]: count } and returns qualifying canonical slugs.
 */
export function filterQualifyingBrandCities(
    curatedCities: readonly string[],
    cityCounts: Map<string, number> | Record<string, number>
): string[] {
    const getCount = (slug: string): number => {
        if (cityCounts instanceof Map) {
            return cityCounts.get(slug.toLowerCase()) ?? 0;
        }
        return cityCounts[slug.toLowerCase()] ?? 0;
    };

    return curatedCities.filter(slug => isBrandCityIndexable(getCount(slug)));
}

export interface SitemapUrl {
    url: string;
    lastModified?: Date;
    changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
    priority?: number;
}

export interface BrandCitySitemapItem {
    brandSlug: string;
    citySlug: string;
    count: number;
    lastModified?: Date;
}

/**
 * Filters a list of brand-city combinations to only those eligible for the sitemap:
 * - Brand must be a valid canonical brand in catalog
 * - City must be a valid canonical city in catalog
 * - Count must be >= BRAND_CITY_INDEX_MIN_LISTINGS (>= 3)
 * - Merges aliases and prevents duplicates
 */
export function filterSitemapEligibleBrandCities(
    items: BrandCitySitemapItem[]
): BrandCitySitemapItem[] {
    const valid: BrandCitySitemapItem[] = [];
    const seen = new Set<string>();

    for (const item of items) {
        const canonicalBrand = validateBrandSlug(item.brandSlug);
        const canonicalCity = resolveCanonicalCitySlug(item.citySlug);

        if (!canonicalBrand || !canonicalCity) continue;
        if (!isBrandCitySitemapEligible(item.count)) continue;

        const key = `${canonicalBrand}|${canonicalCity}`;
        if (seen.has(key)) continue;
        seen.add(key);

        valid.push({
            brandSlug: canonicalBrand,
            citySlug: canonicalCity,
            count: item.count,
            lastModified: item.lastModified,
        });
    }

    return valid;
}

/**
 * Generates localized sitemap entries from qualified brand-city combinations.
 * Emits alternating ar and fr entries with canonical URL structure.
 */
export function getBrandCitySitemapUrlsFromCombinations(
    combinations: BrandCitySitemapItem[],
    baseUrl: string = BASE_URL,
    locales: readonly string[] = LOCALES
): SitemapUrl[] {
    const urls: SitemapUrl[] = [];
    const seenUrls = new Set<string>();

    for (const item of combinations) {
        for (const locale of locales) {
            const url = `${baseUrl}/${locale}/cars/brand/${item.brandSlug}/city/${item.citySlug}`;
            if (seenUrls.has(url)) continue;
            seenUrls.add(url);

            urls.push({
                url,
                changeFrequency: 'daily',
                priority: 0.75,
                lastModified: item.lastModified ?? new Date(),
            });
        }
    }

    return urls;
}

/**
 * Database-backed function to retrieve dynamic sitemap URLs for all qualifying brand-city combinations.
 *
 * Query optimization:
 *  - Issues exactly 2 grouped/batch queries (Listing.groupBy + City.findMany) to avoid N+1.
 *  - Uses index @@index([brandSlug, status, visibility]) and @@index([cityId, status, visibility]).
 *  - Includes max(updatedAt) for accurate data-driven lastModified dates.
 *  - Resolves city aliases (e.g. Salé) to canonical ASCII slugs.
 *  - Safe fallback if DB is unreachable or offline.
 */
export async function getBrandCitySitemapUrls(db?: any): Promise<SitemapUrl[]> {
    try {
        const prisma = db ?? (await import('@/lib/db')).default;

        // Query 1: Single grouped query across all active public listings by brand and city
        const groups = await prisma.listing.groupBy({
            by: ['brandSlug', 'cityId'],
            where: {
                status: 'approved',
                visibility: 'public',
            },
            _count: { _all: true },
            _max: { updatedAt: true },
        });

        if (!groups || groups.length === 0) return [];

        // Collect unique city IDs
        const uniqueCityIds = Array.from(new Set(groups.map((g: any) => g.cityId).filter(Boolean)));
        if (uniqueCityIds.length === 0) return [];

        // Query 2: Resolve city IDs to slugs in one batch
        const dbCities = await prisma.city.findMany({
            where: { id: { in: uniqueCityIds } },
            select: { id: true, slug: true },
        });

        const idToSlug = new Map<string, string>();
        for (const c of dbCities) {
            idToSlug.set(c.id, c.slug);
        }

        // Aggregate counts by canonical brandSlug and canonical citySlug
        const comboMap = new Map<string, BrandCitySitemapItem>();

        for (const g of groups) {
            const rawBrand = (g.brandSlug || '').toLowerCase().trim();
            const rawCitySlug = idToSlug.get(g.cityId);
            if (!rawBrand || !rawCitySlug) continue;

            const canonicalBrand = validateBrandSlug(rawBrand);
            if (!canonicalBrand) continue;

            const canonicalCity = resolveCanonicalCitySlug(rawCitySlug);
            if (!canonicalCity) continue;

            const key = `${canonicalBrand}|${canonicalCity}`;
            const existing = comboMap.get(key);
            const count = (existing?.count ?? 0) + (g._count?._all ?? 0);
            const lastMod = g._max?.updatedAt
                ? new Date(g._max.updatedAt)
                : existing?.lastModified;

            comboMap.set(key, {
                brandSlug: canonicalBrand,
                citySlug: canonicalCity,
                count,
                lastModified: lastMod,
            });
        }

        const eligible = filterSitemapEligibleBrandCities(Array.from(comboMap.values()));
        return getBrandCitySitemapUrlsFromCombinations(eligible);
    } catch (e) {
        console.warn('getBrandCitySitemapUrls: database query failed or offline, returning empty array:', e);
        return [];
    }
}

/**
 * Re-export alias for sitemap-utils to avoid name collisions in legacy assertions.
 */
export const getBrandCitySitemapEntries = getBrandCitySitemapUrls;

export interface BrandCityQualificationResult {
    isQualified: boolean;
    canonicalBrandSlug: string;
    canonicalCitySlug: string;
    count: number;
}

/**
 * Checks whether a specific brand-city pair meets the centralized inventory threshold
 * (>= 3 approved public listings) for internal link eligibility.
 *
 * - Validates brand and city slugs against canonical catalogs.
 * - Queries database using indexed status & visibility filters.
 * - Wraps in React cache() for request deduplication.
 * - Returns null if brand/city is invalid or missing, or if an error occurs.
 */
export const getBrandCityQualification = serverCache(async (
    brandSlug: string | null | undefined,
    citySlug: string | null | undefined,
    db?: any
): Promise<BrandCityQualificationResult | null> => {
    const canonicalBrand = validateBrandSlug(brandSlug);
    const canonicalCity = validateCitySlug(citySlug);
    if (!canonicalBrand || !canonicalCity) return null;

    try {
        const prisma = db ?? (await import('@/lib/db')).default;
        const count = await prisma.listing.count({
            where: {
                brandSlug: { equals: canonicalBrand, mode: 'insensitive' },
                city: { slug: canonicalCity },
                status: 'approved',
                visibility: 'public',
            },
        });

        return {
            isQualified: isBrandCityIndexable(count),
            canonicalBrandSlug: canonicalBrand,
            canonicalCitySlug: canonicalCity,
            count,
        };
    } catch (e) {
        console.warn('getBrandCityQualification: query failed or offline:', e);
        return null;
    }
});

