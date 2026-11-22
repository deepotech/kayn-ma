/**
 * /[locale]/cars/brand/[brand]/[model]/page.tsx
 *
 * SEO model landing page – Phase 2A.
 *
 * URL: /ar/cars/brand/dacia/logan
 *      /fr/cars/brand/dacia/logan
 *
 * Rules:
 *  - Only supports the Phase 2A whitelist in SUPPORTED_MODEL_SLUGS.
 *  - Invalid brand/model → real 404.
 *  - Inventory: 0–4 listings → noindex, follow; 5+ → index, follow.
 *  - Only approved + public listings are shown.
 *  - No synthetic content, no AI text.
 */

import { notFound } from 'next/navigation';
import { cache } from 'react';
import Link from 'next/link';
import prisma from '@/lib/db';
import ListingCard from '@/components/listings/ListingCard';
import SeoHeader from '@/components/seo/SeoHeader';
import InternalLinks from '@/components/seo/InternalLinks';
import { CITIES } from '@/constants/cities';
import { isBrandCityIndexable } from '@/lib/brand-city-seo';
import {
    validateModelPage,
    getModelPageMeta,
    getModelRobots,
    getRelatedModels,
    MODEL_PAGE_CITIES,
} from '@/lib/model-seo';

export const dynamic = 'force-dynamic';

// ---------------------------------------------------------------------------
// Cached DB query – deduplicates between generateMetadata and page render
// ---------------------------------------------------------------------------
const getModelListings = cache(async (brandSlug: string, modelSlug: string) => {
    const listings = await prisma.listing.findMany({
        where: {
            brandSlug: { equals: brandSlug, mode: 'insensitive' },
            carModelSlug: { equals: modelSlug, mode: 'insensitive' },
            status: 'approved',
            visibility: 'public',
        },
        orderBy: [
            { isFeatured: 'desc' },
            { publishedAt: 'desc' },
            { createdAt: 'desc' },
        ],
        take: 30,
        include: { city: true },
    });

    // Serialize for the RSC boundary
    return JSON.parse(JSON.stringify(listings)) as any[];
});

const getQualifyingBrandCities = cache(async (brandSlug: string): Promise<string[]> => {
    // Single groupBy query to find qualifying approved public listings for curated cities
    const cityCounts = await prisma.listing.groupBy({
        by: ['cityId'],
        where: {
            brandSlug: { equals: brandSlug, mode: 'insensitive' },
            status: 'approved',
            visibility: 'public',
        },
        _count: { _all: true },
    });

    if (!cityCounts || cityCounts.length === 0) return [];

    // Filter cityIds that meet the centralized threshold (>= 3)
    const qualifyingCityIds = cityCounts
        .filter(row => isBrandCityIndexable(row._count._all))
        .map(row => row.cityId);

    if (qualifyingCityIds.length === 0) return [];

    // Resolve cityIds to slugs matching only the curated MODEL_PAGE_CITIES set
    const cities = await prisma.city.findMany({
        where: {
            id: { in: qualifyingCityIds },
            slug: { in: [...MODEL_PAGE_CITIES] }
        },
        select: { slug: true }
    });

    const qualifyingSlugSet = new Set(cities.map(c => c.slug.toLowerCase()));

    // Maintain curated display order
    return MODEL_PAGE_CITIES.filter(slug => qualifyingSlugSet.has(slug.toLowerCase()));
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------
export async function generateMetadata({
    params: { brand, model, locale },
}: {
    params: { brand: string; model: string; locale: string };
}) {
    const validated = validateModelPage(brand, model);
    if (!validated) return {};

    const meta = getModelPageMeta(brand, model, locale);
    if (!meta) return {};

    const listings = await getModelListings(validated.brand.slug, validated.model.slug);
    const robots = getModelRobots(listings.length);

    return {
        title: { absolute: meta.title },
        description: meta.description,
        robots,
        alternates: {
            canonical: meta.canonicalUrl,
            languages: meta.alternates,
        },
        openGraph: {
            title: meta.title,
            description: meta.description,
            url: meta.canonicalUrl,
            type: 'website',
            locale: locale === 'ar' ? 'ar_MA' : 'fr_MA',
        },
    };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default async function ModelCarsPage({
    params: { brand, model, locale },
}: {
    params: { brand: string; model: string; locale: string };
}) {
    // Validate brand+model against whitelist — 404 on failure
    const validated = validateModelPage(brand, model);
    if (!validated) notFound();

    const { brand: brandData, model: modelData } = validated;

    const brandName = locale === 'ar' ? brandData.ar : brandData.fr;
    const modelName = locale === 'ar' ? modelData.ar : modelData.fr;

    const listings = await getModelListings(brandData.slug, modelData.slug);
    const count = listings.length;

    const title =
        locale === 'ar'
            ? `سيارات ${brandName} ${modelName} مستعملة للبيع في المغرب`
            : `Voitures ${brandName} ${modelName} d'occasion à vendre au Maroc`;

    const description =
        locale === 'ar'
            ? `تصفح ${count > 0 ? `${count} إعلان` : 'أحدث إعلانات'} سيارات ${brandName} ${modelName} المستعملة المعروضة للبيع في المغرب على Cayn.ma. أسعار حقيقية وتواصل مباشر مع البائعين.`
            : `${count > 0 ? `${count} annonce${count > 1 ? 's' : ''}` : 'Dernières annonces'} de ${brandName} ${modelName} d'occasion à vendre au Maroc sur Cayn.ma. Prix réels et contact direct.`;

    const breadcrumbs = [
        { label: locale === 'ar' ? 'الرئيسية' : 'Accueil', href: '/' },
        { label: locale === 'ar' ? 'سيارات مستعملة' : "Voitures d'occasion", href: '/cars' },
        { label: brandName, href: `/cars/brand/${brandData.slug}` },
        { label: modelName, href: `/cars/brand/${brandData.slug}/${modelData.slug}` },
    ];

    // Related models (same brand, whitelist, excluding current)
    const relatedModels = getRelatedModels(brandData.slug, modelData.slug);

    // Curated cities for this brand that qualify under the brand-city inventory policy (>= 3 public approved listings)
    const qualifyingCities = await getQualifyingBrandCities(brandData.slug);

    // JSON-LD
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: `https://www.cayn.ma/${locale}/cars/brand/${brandData.slug}/${modelData.slug}`,
        numberOfItems: count,
        mainEntity: {
            '@type': 'ItemList',
            numberOfItems: count,
            itemListElement: listings.map((l: any, index: number) => ({
                '@type': 'ListItem',
                position: index + 1,
                name:
                    l.title ||
                    `${brandName} ${modelName} ${l.year || ''}`.trim(),
                url: `https://www.cayn.ma/${locale}/cars/${l.id}`,
            })),
        },
        breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: breadcrumbs.map((crumb, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: crumb.label,
                item: `https://www.cayn.ma/${locale}${crumb.href === '/' ? '' : crumb.href}`,
            })),
        },
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />

            <SeoHeader
                title={title}
                description={description}
                breadcrumbs={breadcrumbs}
            />

            <div className="container mx-auto px-4 pb-16">
                {/* Heading with count */}
                <div className="flex items-center justify-between mb-6">
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                        {title}
                        <span className="text-gray-500 font-normal text-lg ms-2">
                            ({count})
                        </span>
                    </h1>
                </div>

                {/* Listing grid */}
                {listings.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {listings.map((l: any) => (
                            <ListingCard key={l.id || l._id} listing={l} />
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-12 bg-white dark:bg-zinc-900 rounded-xl border border-gray-100 dark:border-zinc-800">
                        <p className="text-lg text-gray-500 dark:text-gray-400">
                            {locale === 'ar'
                                ? `لا توجد سيارات ${brandName} ${modelName} معروضة حالياً. كن أول من ينشر إعلانه!`
                                : `Aucune voiture ${brandName} ${modelName} disponible actuellement. Soyez le premier à publier !`}
                        </p>
                    </div>
                )}

                {/* Back link to brand page */}
                <div className="mt-8 text-sm">
                    <Link
                        href={`/${locale}/cars/brand/${brandData.slug}`}
                        className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                        ←{' '}
                        {locale === 'ar'
                            ? `كل سيارات ${brandName} في المغرب`
                            : `Toutes les voitures ${brandName} au Maroc`}
                    </Link>
                </div>

                {/* Related models (same brand, whitelist only) */}
                {relatedModels.length > 0 && (
                    <div className="mt-10 p-6 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800">
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar'
                                ? `موديلات ${brandName} الأخرى`
                                : `Autres modèles ${brandName}`}
                        </h2>
                        <div className="flex flex-wrap gap-2">
                            {relatedModels.map(rm => (
                                <Link
                                    key={rm.slug}
                                    href={`/${locale}/cars/brand/${brandData.slug}/${rm.slug}`}
                                    className="px-4 py-2 text-sm bg-gray-50 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 rounded-xl border border-gray-200 dark:border-zinc-700 transition-colors"
                                >
                                    {locale === 'ar' ? rm.ar : rm.fr}
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                {/* City links for this brand (Phase 3C.2: qualifying inventory >= 3 only) */}
                {qualifyingCities.length > 0 && (
                    <div className="mt-6 p-6 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800">
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar'
                                ? `تصفح سيارات ${brandName} حسب المدينة`
                                : `Voitures ${brandName} par ville`}
                        </h2>
                        <div className="flex flex-wrap gap-2">
                            {qualifyingCities.map(citySlug => {
                                const c = CITIES.find(item => item.slug === citySlug);
                                const cityName = c
                                    ? locale === 'ar'
                                        ? c.name.ar
                                        : c.name.fr
                                    : citySlug;
                                return (
                                    <Link
                                        key={citySlug}
                                        href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`}
                                        className="px-4 py-2 text-sm bg-gray-50 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 rounded-xl border border-gray-200 dark:border-zinc-700 transition-colors"
                                    >
                                        {brandName}{' '}
                                        {locale === 'ar' ? `في ${cityName}` : `à ${cityName}`}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                )}

                <InternalLinks />
            </div>
        </>
    );
}
