import { notFound } from 'next/navigation';
import { cache } from 'react';
import Link from 'next/link';
import prisma from '@/lib/db';
import ListingCard from '@/components/listings/ListingCard';
import SeoHeader from '@/components/seo/SeoHeader';
import InternalLinks from '@/components/seo/InternalLinks';
import { BRANDS } from '@/constants/data';
import { carCatalog, CarModel } from '@/constants/car-brands-models';
import { CITIES } from '@/constants/cities';
import { CITY_BRAND_PAGE_CITIES } from '@/lib/city-seo';
import { isBrandCityIndexable } from '@/lib/brand-city-seo';
import {
    SUPPORTED_MODEL_SLUGS,
    filterQualifyingBrandModels,
} from '@/lib/model-seo';

export const dynamic = 'force-dynamic';

function getBrandData(brandSlug: string) {
    const lower = brandSlug.toLowerCase();
    const fromData = BRANDS.find(b => b.id.toLowerCase() === lower);
    const fromCatalog = carCatalog.find(b => b.slug.toLowerCase() === lower);
    if (!fromData && !fromCatalog) return null;

    const name = fromCatalog ? fromCatalog.fr : (fromData ? fromData.name : brandSlug);
    const ar = fromCatalog?.ar || name;
    const fr = fromCatalog?.fr || name;

    return { slug: lower, name, ar, fr };
}

const getBrandListings = cache(async (brandSlug: string) => {
    const listings = await prisma.listing.findMany({
        where: {
            brandSlug: { equals: brandSlug, mode: 'insensitive' },
            status: 'approved',
            visibility: 'public'
        },
        orderBy: [
            { isFeatured: 'desc' },
            { publishedAt: 'desc' },
            { createdAt: 'desc' }
        ],
        take: 30,
        include: { city: true }
    });

    return JSON.parse(JSON.stringify(listings));
});

const getQualifyingBrandModels = cache(async (brandSlug: string): Promise<CarModel[]> => {
    const allowedModelSlugs = SUPPORTED_MODEL_SLUGS[brandSlug.toLowerCase()] ?? [];
    if (allowedModelSlugs.length === 0) return [];

    // Single groupBy query to find qualifying approved public listings for whitelisted models
    const modelCounts = await prisma.listing.groupBy({
        by: ['carModelSlug'],
        where: {
            brandSlug: { equals: brandSlug, mode: 'insensitive' },
            carModelSlug: { in: allowedModelSlugs, mode: 'insensitive' },
            status: 'approved',
            visibility: 'public',
        },
        _count: { _all: true },
    });

    const countMap = new Map<string, number>();
    for (const row of modelCounts) {
        if (row.carModelSlug) {
            countMap.set(row.carModelSlug.toLowerCase(), row._count._all);
        }
    }

    return filterQualifyingBrandModels(brandSlug, countMap);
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

    // Resolve cityIds to slugs matching only the curated CITY_BRAND_PAGE_CITIES set
    const cities = await prisma.city.findMany({
        where: {
            id: { in: qualifyingCityIds },
            slug: { in: [...CITY_BRAND_PAGE_CITIES] }
        },
        select: { slug: true }
    });

    const qualifyingSlugSet = new Set(cities.map(c => c.slug.toLowerCase()));

    // Maintain curated display order
    return CITY_BRAND_PAGE_CITIES.filter(slug => qualifyingSlugSet.has(slug.toLowerCase()));
});

export async function generateMetadata({ params: { brand, locale } }: { params: { brand: string; locale: string } }) {
    const brandData = getBrandData(brand);
    if (!brandData) return {};

    const listings = await getBrandListings(brandData.slug);
    const hasListings = listings.length > 0;

    const brandName = locale === 'ar' ? brandData.ar : brandData.fr;
    const title = locale === 'ar'
        ? `سيارات ${brandName} مستعملة للبيع في المغرب | Cayn.ma`
        : `Voitures ${brandName} d'occasion à vendre au Maroc | Cayn.ma`;

    const description = locale === 'ar'
        ? `تصفح سيارات ${brandName} مستعملة للبيع في المغرب. إعلانات حقيقية بالصور والمواصفات مع التواصل المباشر مع أصحاب السيارات.`
        : `Découvrez les voitures d'occasion ${brandName} à vendre au Maroc. Annonces réelles avec photos et contact direct avec les propriétaires.`;

    const canonicalUrl = `https://www.cayn.ma/${locale}/cars/brand/${brandData.slug}`;

    return {
        title: {
            absolute: title,
        },
        description,
        robots: hasListings ? undefined : { index: false, follow: true },
        alternates: {
            canonical: canonicalUrl,
            languages: {
                'ar-MA': `https://www.cayn.ma/ar/cars/brand/${brandData.slug}`,
                'fr-MA': `https://www.cayn.ma/fr/cars/brand/${brandData.slug}`,
                'x-default': `https://www.cayn.ma/ar/cars/brand/${brandData.slug}`,
            }
        },
        openGraph: {
            title,
            description,
            url: canonicalUrl,
            type: 'website',
            locale: locale === 'ar' ? 'ar_MA' : 'fr_MA',
        }
    };
}

export default async function BrandCarsPage({ params: { brand, locale } }: { params: { brand: string; locale: string } }) {
    const brandData = getBrandData(brand);
    if (!brandData) {
        notFound();
    }

    const brandName = locale === 'ar' ? brandData.ar : brandData.fr;
    const listings = await getBrandListings(brandData.slug);
    const count = listings.length;

    // Supported models for this brand that qualify under the inventory policy (>= 5 public approved listings)
    const qualifyingModels = await getQualifyingBrandModels(brandData.slug);

    // Curated cities for this brand that qualify under the brand-city inventory policy (>= 3 public approved listings)
    const qualifyingCities = await getQualifyingBrandCities(brandData.slug);

    const title = locale === 'ar'
        ? `سيارات ${brandName} مستعملة للبيع في المغرب`
        : `Voitures ${brandName} d'occasion à vendre au Maroc`;

    const description = locale === 'ar'
        ? `تصفح قائمة سيارات ${brandName} المستعملة المتوفرة حالياً على منصة Cayn.ma. قارن بين الموديلات والأسعار وتواصل مباشرة مع المعلنين.`
        : `Consultez les annonces de voitures ${brandName} d'occasion actuellement disponibles sur Cayn.ma. Comparez les prix et contactez directement les vendeurs.`;

    const breadcrumbs = [
        { label: locale === 'ar' ? 'الرئيسية' : 'Accueil', href: '/' },
        { label: locale === 'ar' ? 'سيارات مستعملة' : 'Voitures d\'occasion', href: '/cars' },
        { label: brandName, href: `/cars/brand/${brandData.slug}` },
    ];

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: `https://www.cayn.ma/${locale}/cars/brand/${brandData.slug}`,
        numberOfItems: count,
        mainEntity: {
            '@type': 'ItemList',
            numberOfItems: count,
            itemListElement: listings.map((l: any, index: number) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: l.title || `${brandName} ${l.carModelLabel || ''} ${l.year || ''}`.trim(),
                url: `https://www.cayn.ma/${locale}/cars/${l.id}`
            }))
        },
        breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: breadcrumbs.map((crumb, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: crumb.label,
                item: `https://www.cayn.ma/${locale}${crumb.href === '/' ? '' : crumb.href}`
            }))
        }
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
                <div className="flex items-center justify-between mb-6">
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                        {title}
                        <span className="text-gray-500 font-normal text-lg ms-2">
                            ({count})
                        </span>
                    </h1>
                </div>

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
                                ? `لا توجد سيارات ${brandName} معروضة حالياً. كن أول من ينشر إعلانه!`
                                : `Aucune voiture ${brandName} disponible actuellement. Soyez le premier à publier !`}
                        </p>
                    </div>
                )}

                {/* Supported Model Links (Phase 2A whitelist + qualified inventory only) */}
                {qualifyingModels.length > 0 && (
                    <div className="mt-10 p-6 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800">
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar'
                                ? `تصفح حسب الموديل`
                                : `Parcourir par modèle`}
                        </h2>
                        <div className="flex flex-wrap gap-2">
                            {qualifyingModels.map(m => (
                                <Link
                                    key={m.slug}
                                    href={`/${locale}/cars/brand/${brandData.slug}/${m.slug}`}
                                    className="px-4 py-2 text-sm bg-gray-50 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 rounded-xl border border-gray-200 dark:border-zinc-700 transition-colors"
                                >
                                    {brandName} {locale === 'ar' ? m.ar : m.fr}
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                {/* Internal Links for Major Cities (Phase 3C.2: qualifying inventory >= 3 only) */}
                {qualifyingCities.length > 0 && (
                    <div className="mt-12 p-6 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800">
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar' ? `تصفح سيارات ${brandName} حسب المدينة` : `Voitures ${brandName} par ville`}
                        </h2>
                        <div className="flex flex-wrap gap-2">
                            {qualifyingCities.map((citySlug) => {
                                const c = CITIES.find(item => item.slug === citySlug);
                                const cityName = c ? (locale === 'ar' ? c.name.ar : c.name.fr) : citySlug;
                                return (
                                    <Link
                                        key={citySlug}
                                        href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`}
                                        className="px-4 py-2 text-sm bg-gray-50 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 rounded-xl border border-gray-200 dark:border-zinc-700 transition-colors"
                                    >
                                        {brandName} {locale === 'ar' ? `في ${cityName}` : `à ${cityName}`}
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
