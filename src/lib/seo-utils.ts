import { BRANDS, BODY_TYPES } from '@/constants/data';
import { CITIES, findCityBySlug } from '@/constants/cities';
import { carCatalog } from '@/constants/car-brands-models';
// import { getBrandName, getModelName } from '@/constants/car-brands-models';

/**
 * Checks if a string is a valid listing identifier:
 * - MongoDB ObjectId (24 hex characters)
 * - UUID (36 characters: 8-4-4-4-12 hex format)
 */
export function isValidObjectId(id: string): boolean {
    if (!id || typeof id !== 'string') return false;
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);
    const isUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/i.test(id);
    return isMongoId || isUuid;
}

export interface SeoFilters {
    brand?: string;
    city?: string;
    bodyType?: string;
    isValid: boolean;
    slugsUsed: string[];
}

/**
 * Parses a list of slugs into SEO filters.
 * Returns the detected filters and whether the combination is valid.
 * Enforces that we don't have duplicates (e.g. two cities).
 */
export function parseSeoSlugs(slugs: string[]): SeoFilters {
    const filters: SeoFilters = {
        isValid: true,
        slugsUsed: []
    };

    const usedCategories = new Set<'brand' | 'city' | 'bodyType'>();

    for (const slug of slugs) {
        const lowerSlug = slug.toLowerCase();
        let found = false;

        // 1. Check Brand (Check carCatalog first as it is the comprehensive list)
        const brand = BRANDS.find(b => b.id === lowerSlug) || carCatalog.find(b => b.slug === lowerSlug);
        if (brand) {
            if (usedCategories.has('brand')) {
                filters.isValid = false;
                break;
            }
            // Use 'id' if it exists (BRANDS), otherwise 'slug' (carCatalog)
            filters.brand = (brand as any).id || (brand as any).slug;
            usedCategories.add('brand');
            found = true;
        }

        // 2. Check City (handles ASCII 'sale' and legacy 'salé')
        if (!found) {
            const city = findCityBySlug(lowerSlug) || CITIES.find(c => c.slug === lowerSlug);
            if (city) {
                if (usedCategories.has('city')) {
                    filters.isValid = false;
                    break;
                }
                filters.city = city.slug;
                usedCategories.add('city');
                found = true;
            }
        }

        // 3. Check Body Type
        if (!found) {
            const bodyType = BODY_TYPES.find(b => b.id === lowerSlug);
            if (bodyType) {
                if (usedCategories.has('bodyType')) {
                    filters.isValid = false;
                    break;
                }
                filters.bodyType = bodyType.id;
                usedCategories.add('bodyType');
                found = true;
            }
        }

        if (!found) {
            // Allow specific prefixes to be ignored for better URL structure readability
            // e.g. /cars/brands/toyota or /cars/cities/casablanca
            if (['brands', 'cities', 'body-types'].includes(lowerSlug)) {
                filters.slugsUsed.push(lowerSlug);
                continue;
            }

            filters.isValid = false;
            break;
        }

        filters.slugsUsed.push(lowerSlug);
    }

    return filters;
}

/**
 * Generates a title for the SEO page based on filters
 */
export function getSeoPageTitle(filters: SeoFilters, locale: string): string {
    const parts: string[] = [];

    // Base: "Cars" or "Cars [BodyType]"
    let base = locale === 'ar' ? 'سيارات' : 'Voitures';

    if (filters.bodyType) {
        const bt = BODY_TYPES.find(b => b.id === filters.bodyType);
        if (bt) {
            base = locale === 'ar' ? `سيارات ${bt.ar}` : `Voitures ${bt.fr}`;
        }
    }
    parts.push(base);

    // Brand
    if (filters.brand) {
        const brandFromCatalog = carCatalog.find(b => b.slug === filters.brand);
        const brandFromData = BRANDS.find(b => b.id === filters.brand);

        if (brandFromCatalog) {
            // Use localized name from catalog if available
            parts.push(locale === 'ar' ? brandFromCatalog.ar : brandFromCatalog.fr);
        } else if (brandFromData) {
            parts.push(brandFromData.name);
        } else {
            // Fallback to capitalizing the slug if somehow neither found (unlikely if valid)
            parts.push(filters.brand.charAt(0).toUpperCase() + filters.brand.slice(1));
        }
    }

    // Purpose (defaulting to sale for general SEO pages often, or neutral "for sale")
    parts.push(locale === 'ar' ? 'للبيع' : 'à vendre');

    // City
    if (filters.city) {
        const city = CITIES.find(c => c.slug === filters.city);
        if (city) {
            const cityName = locale === 'ar' ? city.name.ar : city.name.fr;
            parts.push(locale === 'ar' ? `في ${cityName}` : `à ${cityName}`);
        } else {
            parts.push(locale === 'ar' ? `في المغرب` : `au Maroc`);
        }
    } else {
        parts.push(locale === 'ar' ? `في المغرب` : `au Maroc`);
    }

    return parts.join(' ');
}

export function getSeoDescription(filters: SeoFilters, locale: string): string {
    const title = getSeoPageTitle(filters, locale);
    if (locale === 'ar') {
        return `أفضل عروض ${title}. تصفح آلاف الإعلانات الحقيقية مع الصور والأسعار. تواصل مباشرة مع البائعين في المغرب.`;
    }
    return `Meilleures offres de ${title}. Parcourez des milliers d'annonces réelles avec photos et prix. Contactez directement les vendeurs au Maroc.`;
}

/**
 * Generates canonical hreflang alternate language links for Morocco (ar-MA, fr-MA, x-default).
 * Ensures consistency across all indexed landing pages.
 */
export function getAlternateLanguages(pathWithoutLocale: string): Record<string, string> {
    const cleanPath = pathWithoutLocale.startsWith('/') ? pathWithoutLocale : `/${pathWithoutLocale}`;
    const normalizedPath = cleanPath === '/' ? '' : cleanPath;
    return {
        'ar-MA': `https://www.cayn.ma/ar${normalizedPath}`,
        'fr-MA': `https://www.cayn.ma/fr${normalizedPath}`,
        'x-default': `https://www.cayn.ma/ar${normalizedPath}`,
    };
}
