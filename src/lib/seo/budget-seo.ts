/**
 * Budget Landing Pages SEO Helper
 * Provides authoritative definitions, parsing, metadata, and hreflang for /cars/budget/[range]
 */

import { getAlternateLanguages } from '@/lib/seo-utils';

export const VALID_BUDGET_RANGES = [
    'under-50000',
    '50000-100000',
    '100000-200000',
    'over-200000',
] as const;

export type ValidBudgetRange = typeof VALID_BUDGET_RANGES[number];

export function isValidBudgetRange(range: string): range is ValidBudgetRange {
    return VALID_BUDGET_RANGES.includes(range as ValidBudgetRange);
}

/**
 * Parses range slug into Prisma price filter query.
 * Returns null for invalid ranges.
 */
export function parseBudgetRange(range: string): { lt?: number; gte?: number; lte?: number; gt?: number } | null {
    if (range === 'under-50000') return { lt: 50000 };
    if (range === '50000-100000') return { gte: 50000, lte: 100000 };
    if (range === '100000-200000') return { gte: 100000, lte: 200000 };
    if (range === 'over-200000') return { gt: 200000 };
    return null;
}

export function getBudgetTitle(range: string, locale: string): string {
    const isAr = locale === 'ar';
    switch (range) {
        case 'under-50000':
            return isAr
                ? 'سيارات مستعملة للبيع بأقل من 50,000 درهم في المغرب | Cayn.ma'
                : "Voitures d'occasion à moins de 50 000 DH au Maroc | Cayn.ma";
        case '50000-100000':
            return isAr
                ? 'سيارات مستعملة للبيع بين 50,000 و 100,000 درهم في المغرب | Cayn.ma'
                : "Voitures d'occasion entre 50 000 et 100 000 DH au Maroc | Cayn.ma";
        case '100000-200000':
            return isAr
                ? 'سيارات مستعملة للبيع بين 100,000 و 200,000 درهم في المغرب | Cayn.ma'
                : "Voitures d'occasion entre 100 000 et 200 000 DH au Maroc | Cayn.ma";
        case 'over-200000':
            return isAr
                ? 'سيارات فاخرة للبيع بأكثر من 200,000 درهم في المغرب | Cayn.ma'
                : "Voitures haut de gamme à plus de 200 000 DH au Maroc | Cayn.ma";
        default:
            return isAr ? 'سيارات حسب الميزانية | Cayn.ma' : 'Voitures par budget | Cayn.ma';
    }
}

export function getBudgetDescription(range: string, locale: string): string {
    const isAr = locale === 'ar';
    switch (range) {
        case 'under-50000':
            return isAr
                ? 'تصفح سيارات مستعملة رخيصة للبيع بأقل من 50,000 درهم (5 ملايين سنتيم) في المغرب. عروض ممتازة وتواصل مباشر مع البائعين على Cayn.ma.'
                : "Découvrez les voitures d'occasion à vendre à moins de 50 000 DH au Maroc. Petits prix, annonces vérifiées et contact direct avec les vendeurs sur Cayn.ma.";
        case '50000-100000':
            return isAr
                ? 'تصفح سيارات مستعملة للبيع بأسعار بين 50,000 و 100,000 درهم (5 إلى 10 ملايين) في المغرب. خيارات متنوعة وتواصل مباشر مع البائعين على Cayn.ma.'
                : "Découvrez les voitures d'occasion à vendre entre 50 000 DH et 100 000 DH au Maroc. Large choix, bon état et contact direct sur Cayn.ma.";
        case '100000-200000':
            return isAr
                ? 'تصفح سيارات مستعملة حديثة للبيع بأسعار بين 100,000 و 200,000 درهم (10 إلى 20 مليون) في المغرب. سيارات عائلية ونقية على Cayn.ma.'
                : "Découvrez les voitures d'occasion à vendre entre 100 000 DH et 200 000 DH au Maroc. Véhicules récents, SUV et berlines sur Cayn.ma.";
        case 'over-200000':
            return isAr
                ? 'تصفح سيارات فاخرة وممتازة للبيع بأكثر من 200,000 درهم (أكثر من 20 مليون) في المغرب. سيارات بريميوم وتواصل مباشر على Cayn.ma.'
                : "Découvrez les voitures haut de gamme et de prestige à plus de 200 000 DH au Maroc. Véhicules premium avec contact direct sur Cayn.ma.";
        default:
            return isAr
                ? 'تصفح سيارات مستعملة للبيع في المغرب حسب ميزانيتك على Cayn.ma.'
                : "Trouvez votre prochaine voiture d'occasion selon votre budget au Maroc sur Cayn.ma.";
    }
}

export function getBudgetCanonicalUrl(range: string, locale: string): string {
    return `https://www.cayn.ma/${locale}/cars/budget/${range}`;
}

export function getBudgetHreflang(range: string): Record<string, string> {
    return getAlternateLanguages(`/cars/budget/${range}`);
}

/**
 * Maps a listing price to its corresponding canonical budget range slug.
 * Mutually exclusive ranges:
 *  - price < 50,000 DH: 'under-50000'
 *  - 50,000 DH <= price < 100,000 DH: '50000-100000'
 *  - 100,000 DH <= price < 200,000 DH: '100000-200000'
 *  - price >= 200,000 DH: 'over-200000'
 * 
 * Returns null if price is missing, non-numeric, zero, or negative.
 * Pure mapping function with zero database overhead.
 */
export function getBudgetRangeForPrice(price: number | null | undefined): ValidBudgetRange | null {
    if (typeof price !== 'number' || isNaN(price) || price <= 0) {
        return null;
    }
    if (price < 50000) return 'under-50000';
    if (price < 100000) return '50000-100000';
    if (price < 200000) return '100000-200000';
    return 'over-200000';
}

/**
 * Returns a concise localized label for a budget range, suitable for contextual links.
 */
export function getBudgetShortLabel(range: ValidBudgetRange, locale: string): string {
    const isAr = locale === 'ar';
    switch (range) {
        case 'under-50000':
            return isAr ? 'أقل من 50,000 درهم' : 'Moins de 50 000 DH';
        case '50000-100000':
            return isAr ? 'بين 50,000 و 100,000 درهم' : 'Entre 50k et 100k DH';
        case '100000-200000':
            return isAr ? 'بين 100,000 و 200,000 درهم' : 'Entre 100k et 200k DH';
        case 'over-200000':
            return isAr ? 'أكثر من 200,000 درهم' : 'Plus de 200 000 DH';
    }
}

