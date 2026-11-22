/**
 * city-seo.ts
 * Centralized Single Source of Truth for City SEO Qualification & Logic.
 *
 * Covers:
 *  - Canonical city slug validation against CITIES catalog
 *  - City inventory qualification rules & thresholds
 *  - Editorial car guide qualification & detection
 *  - City page indexability & robots directives
 *  - Sitemap qualification & dynamic URL generation
 *  - Internal link qualification & curated surface sets
 *  - Localized city page metadata generation
 */

import {
    CITIES,
    City,
    CITY_SLUG_ALIASES,
    getCanonicalCitySlug,
    findCityBySlug,
    filterEligibleCities,
    getCityName,
} from '@/constants/cities';
import { getCityCarGuide } from '@/data/seo-guides/index';

// Re-export core catalog types and utilities so callers have a single unified import
export type { City };
export {
    CITIES,
    CITY_SLUG_ALIASES,
    getCanonicalCitySlug,
    findCityBySlug,
    filterEligibleCities,
    getCityName,
};

// ============================================================================
// Core Policy Constants
// ============================================================================

export const BASE_URL = 'https://www.cayn.ma';
export const LOCALES = ['ar', 'fr'] as const;

/**
 * Minimum approved + public listings required for a city page to qualify as
 * inventory-qualified, indexable, and eligible for sitemap inclusion.
 *
 * Threshold: >= 1 listing (count > 0).
 * Matches existing runtime behavior in cars/city/[city]/page.tsx.
 */
export const CITY_INVENTORY_MIN_LISTINGS = 1;

/**
 * Top curated cities for global Footer links.
 * All 6 are canonical ASCII slugs in CITIES, with editorial guides and high inventory.
 * Explicitly excludes 'sale' in accordance with Phase 3A policy.
 */
export const CITY_FOOTER_CITIES = [
    'casablanca',
    'rabat',
    'marrakech',
    'tanger',
    'agadir',
    'fes',
] as const;

/**
 * Top curated cities for InternalLinks component.
 * Replaces the legacy 13-city uncurated list from data.ts with canonical CITIES entries.
 */
export const CITY_INTERNAL_LINKS_CITIES = [
    'casablanca',
    'rabat',
    'marrakech',
    'tanger',
    'agadir',
    'fes',
    'meknes',
    'oujda',
] as const;

/**
 * Curated cities for brand landing pages and model landing pages ("browse by city").
 */
export const CITY_BRAND_PAGE_CITIES = [
    'casablanca',
    'marrakech',
    'agadir',
    'tanger',
    'rabat',
] as const;

/**
 * The 14 cities in Morocco that have comprehensive, handcrafted bilingual editorial guides.
 */
export const EDITORIAL_GUIDE_CITY_SLUGS = [
    'casablanca',
    'rabat',
    'marrakech',
    'tanger',
    'agadir',
    'fes',
    'meknes',
    'oujda',
    'kelaat-sraghna',
    'beni-mellal',
    'tetouan',
    'kenitra',
    'safi',
    'el-attaouia',
] as const;

// ============================================================================
// Types
// ============================================================================

export interface SitemapUrl {
    url: string;
    lastModified?: Date;
    changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
    priority?: number;
}

export interface CityQualificationSummary {
    slug: string;
    canonicalSlug: string;
    city: City | null;
    count: number;
    hasEditorialGuide: boolean;
    isInventoryQualified: boolean;
    isIndexable: boolean;
    isSitemapEligible: boolean;
    lastModified?: Date;
}

export interface CityPageMeta {
    title: string;
    description: string;
    canonicalUrl: string;
    robots: { index: boolean; follow: boolean } | undefined;
    alternates: {
        canonical: string;
        languages: {
            'ar-MA': string;
            'fr-MA': string;
            'x-default': string;
        };
    };
    openGraph: {
        title: string;
        description: string;
        url: string;
        type: 'website';
        locale: string;
    };
}

// ============================================================================
// Canonical Slug & Catalog Validation
// ============================================================================

/**
 * Validates whether a slug is a valid canonical ASCII city slug in the authoritative CITIES catalog.
 */
export function isValidCitySlug(slug: string | null | undefined): boolean {
    if (!slug || typeof slug !== 'string') return false;
    const clean = slug.toLowerCase().trim();
    return CITIES.some(c => c.slug === clean);
}

/**
 * Resolves any raw slug (canonical, accented alias, or percent-encoded) to its canonical ASCII slug.
 * Returns null if the slug cannot be resolved to any city in CITIES.
 */
export function resolveCanonicalCitySlug(slug: string | null | undefined): string | null {
    if (!slug || typeof slug !== 'string') return null;
    let clean = slug.toLowerCase().trim();
    try {
        clean = decodeURIComponent(clean);
    } catch {}

    // Check alias mapping first
    const aliased = getCanonicalCitySlug(clean);
    if (aliased && isValidCitySlug(aliased)) {
        return aliased;
    }

    // Check direct canonical match
    if (isValidCitySlug(clean)) {
        return clean;
    }

    return null;
}

/**
 * Returns the canonical City catalog object, or null if invalid.
 */
export function getCityBySlug(slug: string | null | undefined): City | null {
    const canonical = resolveCanonicalCitySlug(slug);
    if (!canonical) return null;
    return CITIES.find(c => c.slug === canonical) ?? null;
}

// ============================================================================
// Editorial Guide Qualification
// ============================================================================

/**
 * Determines whether a city has a handcrafted, non-templated editorial car guide.
 */
export function isCityEditoriallyQualified(slug: string | null | undefined): boolean {
    const canonical = resolveCanonicalCitySlug(slug);
    if (!canonical) return false;
    return getCityCarGuide(canonical) !== null;
}

/**
 * Returns all canonical city slugs that possess an editorial car guide.
 */
export function getEditorialGuideCitySlugs(): string[] {
    return CITIES.filter(c => getCityCarGuide(c.slug) !== null).map(c => c.slug);
}

// ============================================================================
// Inventory Qualification
// ============================================================================

/**
 * Determines whether the active listing count satisfies the inventory qualification threshold.
 * Threshold: count >= 1 approved + public listing.
 */
export function isCityInventoryQualified(count: number): boolean {
    return typeof count === 'number' && !isNaN(count) && count >= CITY_INVENTORY_MIN_LISTINGS;
}

// ============================================================================
// Indexability & Robots Directives
// ============================================================================

/**
 * Evaluates whether a city page is indexable.
 *
 * Rules:
 * - Empty inventory (0 listings) emits noindex, follow to prevent soft-404 / thin content penalties.
 * - Inventory-qualified pages (>= 1 listing) are indexable.
 */
export function isCityIndexable(count: number): boolean {
    return isCityInventoryQualified(count);
}

/**
 * Returns the robots directive for a city page based on listing inventory.
 * - 0 listings: { index: false, follow: true }
 * - 1+ listings: undefined (defaults to index, follow in Next.js)
 */
export function getCityRobots(count: number): { index: boolean; follow: boolean } | undefined {
    return isCityIndexable(count) ? undefined : { index: false, follow: true };
}

// ============================================================================
// Sitemap Qualification (Dynamic & DB-Driven)
// ============================================================================

/**
 * Evaluates whether a city page is eligible for inclusion in the sitemap.
 *
 * Absolute Invariants:
 * 1. Must be a valid canonical city in CITIES.
 * 2. Must be indexable (count >= 1).
 * 3. Never in sitemap if noindex (no sitemap/robots contradictions).
 * 4. Empty city pages (0 listings) are strictly excluded.
 * 5. Accented aliases or invalid slugs are strictly excluded.
 */
export function isCitySitemapEligible(count: number, slug: string): boolean {
    if (!isValidCitySlug(slug)) return false;
    return isCityIndexable(count);
}

/**
 * Pure function: filters and aggregates raw city inventory counts to produce
 * a sorted, deduplicated list of sitemap-eligible city records.
 */
export function filterSitemapEligibleCities(
    inventory: Map<string, { count: number; lastModified?: Date }> | Record<string, { count: number; lastModified?: Date }>
): Array<{ slug: string; count: number; lastModified?: Date; isEditorial: boolean }> {
    const canonicalMap = new Map<string, { count: number; lastModified?: Date }>();

    const entries = inventory instanceof Map
        ? Array.from(inventory.entries())
        : Object.entries(inventory);

    for (const [rawSlug, data] of entries) {
        const canonical = resolveCanonicalCitySlug(rawSlug);
        if (!canonical) continue;

        const existing = canonicalMap.get(canonical);
        const newCount = (existing?.count ?? 0) + data.count;
        let latestDate = existing?.lastModified;
        if (data.lastModified) {
            if (!latestDate || data.lastModified > latestDate) {
                latestDate = data.lastModified;
            }
        }

        canonicalMap.set(canonical, { count: newCount, lastModified: latestDate });
    }

    const eligible: Array<{ slug: string; count: number; lastModified?: Date; isEditorial: boolean }> = [];

    for (const [slug, data] of Array.from(canonicalMap.entries())) {
        if (isCitySitemapEligible(data.count, slug)) {
            eligible.push({
                slug,
                count: data.count,
                lastModified: data.lastModified,
                isEditorial: isCityEditoriallyQualified(slug),
            });
        }
    }

    // Sort: Editorial cities first, then by count desc, then slug asc
    eligible.sort((a, b) => {
        if (a.isEditorial !== b.isEditorial) return a.isEditorial ? -1 : 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.slug.localeCompare(b.slug);
    });

    return eligible;
}

/**
 * Pure function: converts an array of qualified city slugs/records into full localized SitemapUrl entries.
 * Generates canonical URLs across all configured locales (ar, fr).
 * Guaranteed: zero duplicates, canonical slugs only, valid priorities and changeFrequency.
 */
export function getCitySitemapUrlsFromQualifiedCities(
    qualifiedCities: Array<{ slug: string; lastModified?: Date }>,
    baseUrl: string = BASE_URL,
    locales: readonly string[] = LOCALES
): SitemapUrl[] {
    const urls: SitemapUrl[] = [];
    const seenUrls = new Set<string>();

    for (const item of qualifiedCities) {
        const canonicalSlug = resolveCanonicalCitySlug(item.slug);
        if (!canonicalSlug) continue;

        const isEditorial = isCityEditoriallyQualified(canonicalSlug);
        // Editorial cities have comprehensive guides; both get standard daily landing priority
        const priority = isEditorial ? 0.85 : 0.80;

        for (const locale of locales) {
            const url = `${baseUrl}/${locale}/cars/city/${canonicalSlug}`;
            if (seenUrls.has(url)) continue;
            seenUrls.add(url);

            urls.push({
                url,
                changeFrequency: 'daily',
                priority,
                lastModified: item.lastModified ?? new Date(),
            });
        }
    }

    return urls;
}

/**
 * Database-backed function to retrieve dynamic sitemap URLs for all qualifying cities.
 *
 * Optimization details:
 *  - Issues exactly 2 grouped queries (Listing.groupBy + City.findMany) to avoid N+1.
 *  - Uses index @@index([cityId, status, visibility]) on Listing.
 *  - Includes max(updatedAt) for accurate lastModified dates.
 *  - Safe fallback if DB is unreachable (e.g. during offline test runs).
 */
export async function getCitySitemapUrls(db?: any): Promise<SitemapUrl[]> {
    try {
        const prisma = db ?? (await import('@/lib/db')).default;

        // Query 1: Group listings by cityId for active public listings
        const groups = await prisma.listing.groupBy({
            by: ['cityId'],
            where: {
                status: 'approved',
                visibility: 'public',
            },
            _count: { _all: true },
            _max: { updatedAt: true },
        });

        if (!groups || groups.length === 0) {
            return [];
        }

        const cityIds = groups.filter((g: any) => g._count._all > 0).map((g: any) => g.cityId);
        if (cityIds.length === 0) {
            return [];
        }

        // Query 2: Resolve slugs for active city IDs
        const cities = await prisma.city.findMany({
            where: { id: { in: cityIds } },
            select: { id: true, slug: true },
        });

        const idToSlug = new Map<string, string>();
        for (const c of cities) {
            idToSlug.set(c.id, c.slug);
        }

        // Aggregate counts by resolved slug
        const inventoryMap = new Map<string, { count: number; lastModified?: Date }>();

        for (const g of groups) {
            const rawSlug = idToSlug.get(g.cityId);
            if (!rawSlug) continue;

            const existing = inventoryMap.get(rawSlug);
            const count = (existing?.count ?? 0) + g._count._all;
            const lastMod = g._max?.updatedAt
                ? new Date(g._max.updatedAt)
                : existing?.lastModified;

            inventoryMap.set(rawSlug, { count, lastModified: lastMod });
        }

        const eligible = filterSitemapEligibleCities(inventoryMap);
        return getCitySitemapUrlsFromQualifiedCities(eligible);
    } catch (error) {
        console.warn('getCitySitemapUrls: database query failed or offline, returning empty array:', error);
        return [];
    }
}

// ============================================================================
// Internal Linking Qualification
// ============================================================================

/**
 * Returns canonical City objects for the top 8 internal linking cities.
 */
export function getInternalLinkCities(): City[] {
    return CITY_INTERNAL_LINKS_CITIES
        .map(slug => CITIES.find(c => c.slug === slug))
        .filter((c): c is City => c !== undefined);
}

/**
 * Returns canonical City objects for the 6 footer cities.
 */
export function getFooterCities(): City[] {
    return CITY_FOOTER_CITIES
        .map(slug => CITIES.find(c => c.slug === slug))
        .filter((c): c is City => c !== undefined);
}

/**
 * Returns canonical City objects for brand page city links.
 */
export function getBrandPageCities(): City[] {
    return CITY_BRAND_PAGE_CITIES
        .map(slug => CITIES.find(c => c.slug === slug))
        .filter((c): c is City => c !== undefined);
}

/**
 * Shared server helper to query qualifying cities in a single 2-query pattern.
 * Reusable across homepage, sitemap, and navigation components to prevent duplicate queries.
 */
export async function getDatabaseQualifiedCities(db?: any): Promise<City[]> {
    try {
        const prisma = db ?? (await import('@/lib/db')).default;

        const cityGroups = await prisma.listing.groupBy({
            by: ['cityId'],
            where: {
                status: 'approved',
                visibility: 'public',
            },
            _count: { _all: true },
        });

        const activeCityIds = cityGroups
            .filter((g: any) => isCityInventoryQualified(g._count._all))
            .map((g: any) => g.cityId);

        if (activeCityIds.length === 0) return [];

        const activeCities = await prisma.city.findMany({
            where: { id: { in: activeCityIds } },
            select: { slug: true },
        });

        const activeSlugs = new Set<string>(
            activeCities
                .map((c: any) => resolveCanonicalCitySlug(c.slug))
                .filter((s: any): s is string => Boolean(s))
        );

        return filterEligibleCities(CITIES, activeSlugs);
    } catch (error) {
        console.error('getDatabaseQualifiedCities: error fetching cities:', error);
        return [];
    }
}

// ============================================================================
// Localized City Page Metadata Generation
// ============================================================================

/**
 * Generates unified metadata for a city landing page.
 */
export function getCityPageMeta(
    rawCitySlug: string,
    locale: string,
    listingCount: number
): CityPageMeta | null {
    const city = getCityBySlug(rawCitySlug);
    if (!city) return null;

    const cityName = getCityName(city, locale);
    const hasListings = isCityIndexable(listingCount);

    const title = locale === 'ar'
        ? `سيارات مستعملة للبيع في ${cityName} | Cayn.ma`
        : `Voitures d'occasion à vendre à ${cityName} | Cayn.ma`;

    const description = locale === 'ar'
        ? `تصفح السيارات المستعملة للبيع في ${cityName}. عروض حصرية وأثمنة مناسبة مع التواصل المباشر مع أصحاب الإعلانات.`
        : `Trouvez des voitures d'occasion à vendre à ${cityName}. Offres exclusives et bons prix avec contact direct avec les vendeurs.`;

    const canonicalUrl = `${BASE_URL}/${locale}/cars/city/${city.slug}`;

    return {
        title,
        description,
        canonicalUrl,
        robots: hasListings ? undefined : { index: false, follow: true },
        alternates: {
            canonical: canonicalUrl,
            languages: {
                'ar-MA': `${BASE_URL}/ar/cars/city/${city.slug}`,
                'fr-MA': `${BASE_URL}/fr/cars/city/${city.slug}`,
                'x-default': `${BASE_URL}/ar/cars/city/${city.slug}`,
            },
        },
        openGraph: {
            title,
            description,
            url: canonicalUrl,
            type: 'website',
            locale: locale === 'ar' ? 'ar_MA' : 'fr_MA',
        },
    };
}
