/**
 * model-seo.ts
 * Single source of truth for model landing page logic.
 *
 * Covers:
 *  - Supported initial models (Phase 2A whitelist)
 *  - Brand/model slug validation against carCatalog
 *  - Localized metadata generation
 *  - Indexing policy (inventory thresholds)
 *  - Sitemap qualification
 *  - Internal linking qualification
 */

import { carCatalog, CarBrand, CarModel } from '@/constants/car-brands-models';

// Re-export BASE_URL so callers don't need to import sitemap-utils separately.
// Keep in sync with sitemap-utils.ts.
export const BASE_URL = 'https://www.cayn.ma';

// ---------------------------------------------------------------------------
// Phase 2A: controlled whitelist.  Only these brand+model combos generate pages.
// Add more here when inventory qualifies.
// ---------------------------------------------------------------------------
export const SUPPORTED_MODEL_SLUGS: Record<string, string[]> = {
    dacia: ['logan', 'sandero', 'duster'],
    renault: ['clio', 'megane'],
    peugeot: ['208'],
    volkswagen: ['golf', 'polo'],
};

// ---------------------------------------------------------------------------
// Indexing thresholds (business rules, not Google requirements)
// ---------------------------------------------------------------------------
export const INDEX_MIN_LISTINGS = 5; // listings needed before marking indexable

// ---------------------------------------------------------------------------
// Catalog lookups (pure functions, no DB)
// ---------------------------------------------------------------------------

/** Returns the brand entry from carCatalog, or null if not found */
export function getBrandFromCatalog(brandSlug: string): CarBrand | null {
    return carCatalog.find(b => b.slug === brandSlug.toLowerCase()) ?? null;
}

/** Returns the model entry for the given brand, or null */
export function getModelFromCatalog(brandSlug: string, modelSlug: string): CarModel | null {
    const brand = getBrandFromCatalog(brandSlug);
    if (!brand) return null;
    return brand.models.find(m => m.slug === modelSlug.toLowerCase()) ?? null;
}

/**
 * Validates that a brand+model combination:
 *  1. Exists in carCatalog
 *  2. Is in the Phase 2A whitelist
 *
 * Returns `{ brand, model }` on success, null on failure.
 */
export function validateModelPage(brandSlug: string, modelSlug: string): {
    brand: CarBrand;
    model: CarModel;
} | null {
    const lowerBrand = brandSlug.toLowerCase();
    const lowerModel = modelSlug.toLowerCase();

    const brand = getBrandFromCatalog(lowerBrand);
    if (!brand) return null;

    const model = getModelFromCatalog(lowerBrand, lowerModel);
    if (!model) return null;

    const allowedModels = SUPPORTED_MODEL_SLUGS[lowerBrand];
    if (!allowedModels || !allowedModels.includes(lowerModel)) return null;

    return { brand, model };
}

// ---------------------------------------------------------------------------
// Indexing policy
// ---------------------------------------------------------------------------

/**
 * Returns the robots directive based on inventory count.
 * - 0–4 listings: noindex, follow
 * - 5+ listings: index, follow (default Next.js behaviour, return undefined)
 */
export function getModelRobots(count: number): { index: boolean; follow: boolean } | undefined {
    if (count < INDEX_MIN_LISTINGS) {
        return { index: false, follow: true };
    }
    return undefined; // Let Next.js emit index,follow by default
}

/**
 * Whether a model has enough inventory to qualify for indexation, sitemap, and internal linking.
 * Threshold: >= INDEX_MIN_LISTINGS (5).
 */
export function isModelInventoryQualified(count: number): boolean {
    return count >= INDEX_MIN_LISTINGS;
}

/**
 * Whether a model page qualifies for sitemap inclusion.
 * Must have >= INDEX_MIN_LISTINGS public approved listings.
 */
export function isModelPageSitemapEligible(count: number): boolean {
    return isModelInventoryQualified(count);
}

/**
 * Filters models of a given brand to only those that:
 *  1. Are in the Phase 2A whitelist (SUPPORTED_MODEL_SLUGS)
 *  2. Meet the minimum qualifying inventory threshold (>= INDEX_MIN_LISTINGS)
 *
 * Used for brand page internal linking to avoid linking to zero-inventory or noindex model pages.
 */
export function filterQualifyingBrandModels(
    brandSlug: string,
    modelCounts: Record<string, number> | Map<string, number>
): CarModel[] {
    const brand = getBrandFromCatalog(brandSlug);
    if (!brand) return [];

    const allowed = SUPPORTED_MODEL_SLUGS[brandSlug.toLowerCase()] ?? [];
    const getCount = (slug: string): number => {
        if (modelCounts instanceof Map) {
            return modelCounts.get(slug.toLowerCase()) ?? 0;
        }
        return modelCounts[slug.toLowerCase()] ?? 0;
    };

    return brand.models.filter(m => {
        if (!allowed.includes(m.slug)) return false;
        return isModelInventoryQualified(getCount(m.slug));
    });
}

// ---------------------------------------------------------------------------
// Localized metadata
// ---------------------------------------------------------------------------

export interface ModelPageMeta {
    title: string;
    description: string;
    canonicalUrl: string;
    alternates: {
        'ar-MA': string;
        'fr-MA': string;
        'x-default': string;
    };
}

/** Generates unique title/description for a model page, based on locale. */
export function getModelPageMeta(
    brandSlug: string,
    modelSlug: string,
    locale: string
): ModelPageMeta | null {
    const result = validateModelPage(brandSlug, modelSlug);
    if (!result) return null;

    const { brand, model } = result;

    const brandName = locale === 'ar' ? brand.ar : brand.fr;
    const modelName = locale === 'ar' ? model.ar : model.fr;

    const title =
        locale === 'ar'
            ? `سيارات ${brandName} ${modelName} مستعملة للبيع في المغرب | Cayn.ma`
            : `Voitures ${brandName} ${modelName} d'occasion à vendre au Maroc | Cayn.ma`;

    const description =
        locale === 'ar'
            ? `تصفح إعلانات سيارات ${brandName} ${modelName} المستعملة المعروضة للبيع في المغرب. أسعار حقيقية وصور واضحة. تواصل مباشرة مع البائعين على Cayn.ma.`
            : `Découvrez les annonces de ${brandName} ${modelName} d'occasion à vendre au Maroc. Prix réels, photos claires. Contactez directement les vendeurs sur Cayn.ma.`;

    const pathWithoutLocale = `/cars/brand/${brand.slug}/${model.slug}`;
    const canonicalUrl = `${BASE_URL}/${locale}${pathWithoutLocale}`;

    return {
        title,
        description,
        canonicalUrl,
        alternates: {
            'ar-MA': `${BASE_URL}/ar${pathWithoutLocale}`,
            'fr-MA': `${BASE_URL}/fr${pathWithoutLocale}`,
            'x-default': `${BASE_URL}/ar${pathWithoutLocale}`,
        },
    };
}

// ---------------------------------------------------------------------------
// Related models (same brand, also in whitelist, excluding current model)
// ---------------------------------------------------------------------------

export function getRelatedModels(brandSlug: string, currentModelSlug: string): CarModel[] {
    const brand = getBrandFromCatalog(brandSlug);
    if (!brand) return [];

    const allowed = SUPPORTED_MODEL_SLUGS[brandSlug.toLowerCase()] ?? [];
    return brand.models.filter(
        m => m.slug !== currentModelSlug.toLowerCase() && allowed.includes(m.slug)
    );
}

// ---------------------------------------------------------------------------
// City links for model pages (same curated cities used elsewhere)
// ---------------------------------------------------------------------------
export const MODEL_PAGE_CITIES = [
    'casablanca',
    'marrakech',
    'agadir',
    'tanger',
    'rabat',
];
