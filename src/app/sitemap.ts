import { MetadataRoute } from 'next';
import prisma from '@/lib/db';
import { getAllIntents } from '@/lib/rent-agencies/seo-intents';
import { VALID_BUDGET_RANGES, parseBudgetRange } from '@/lib/seo/budget-seo';

import {
    BASE_URL,
    LOCALES,
    SITEMAP_CHUNK_SIZE,
    getTotalListingsCount,
    getListingBatch,
    getSeoLandingUrls,
    getModelLandingUrls,
    getBrandCityLandingUrls,
} from '@/lib/sitemap-utils';

export const revalidate = 3600; // Cache for 1 hour; background revalidation for search crawlers

// Simplified single sitemap function (no generateSitemaps) for better stability
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const sitemapEntries: MetadataRoute.Sitemap = [];



    // 1. Static Pages
    LOCALES.forEach(locale => {
        // Homepage
        sitemapEntries.push({
            url: `${BASE_URL}/${locale}`,
            lastModified: new Date(),
            changeFrequency: 'daily',
            priority: 1.0,
        });

        // Listings Index
        sitemapEntries.push({
            url: `${BASE_URL}/${locale}/cars`,
            lastModified: new Date(),
            changeFrequency: 'hourly',
            priority: 0.9,
        });

        // Direct Listings (Peer-to-Peer)
        sitemapEntries.push({
            url: `${BASE_URL}/${locale}/cars/direct`,
            lastModified: new Date(),
            changeFrequency: 'daily',
            priority: 0.85,
        });

        // Agencies Index
        sitemapEntries.push({
            url: `${BASE_URL}/${locale}/rent-agencies`,
            lastModified: new Date(),
            changeFrequency: 'weekly',
            priority: 0.8,
        });

        // Legal & Info pages
        const infoPages = ['about', 'terms', 'privacy', 'contact'];
        infoPages.forEach(page => {
            sitemapEntries.push({
                url: `${BASE_URL}/${locale}/${page}`,
                lastModified: new Date(),
                changeFrequency: 'yearly',
                priority: 0.3,
            });
        });
    });

    // 2. Agencies & Intent Pages
    try {
        const { getSupportedCities } = await import('@/lib/rent-agencies/getAgenciesByCity');
        const supportedCities = getSupportedCities();

        // Single optimized query for all active agencies across supported cities with their fleet vehicles
        const businesses = await prisma.business.findMany({
            where: {
                city: { slug: { in: supportedCities } }
            },
            select: {
                slug: true,
                city: { select: { slug: true } },
                vehicles: {
                    where: { status: { not: 'HIDDEN' } },
                    select: { slug: true, updatedAt: true, status: true }
                }
            }
        });

        const intents = getAllIntents();
        // Use getSupportedCities() as single source of truth
        const allCities = supportedCities;

        // City Pages & Intent Pages
        allCities.forEach(city => {
            if (!city) return;

            LOCALES.forEach(locale => {
                // Agency City Page
                sitemapEntries.push({
                    url: `${BASE_URL}/${locale}/rent-agencies/${city}`,
                    lastModified: new Date(),
                    changeFrequency: 'daily',
                    priority: 0.85,
                });

                // Intent Pages
                intents.forEach(intent => {
                    sitemapEntries.push({
                        url: `${BASE_URL}/${locale}/rent-agencies/${city}/${intent.slug}`,
                        lastModified: new Date(),
                        changeFrequency: 'weekly',
                        priority: 0.8,
                    });
                });
            });
        });

        // Agency Detail Pages & Fleet Vehicles
        businesses.forEach(agency => {
            const citySlug = agency.city?.slug;
            if (!citySlug || !agency.slug) return;

            LOCALES.forEach(locale => {
                sitemapEntries.push({
                    url: `${BASE_URL}/${locale}/rent-agencies/${citySlug}/${agency.slug}`,
                    lastModified: new Date(),
                    changeFrequency: 'weekly',
                    priority: 0.7,
                });

                // Active vehicles for this agency
                if (agency.vehicles && agency.vehicles.length > 0) {
                    agency.vehicles.forEach((vehicle: any) => {
                        if (vehicle.status !== 'HIDDEN' && vehicle.slug) {
                            sitemapEntries.push({
                                url: `${BASE_URL}/${locale}/rent-agencies/${citySlug}/${agency.slug}/${vehicle.slug}`,
                                lastModified: vehicle.updatedAt ? new Date(vehicle.updatedAt) : new Date(),
                                changeFrequency: 'daily',
                                priority: 0.75,
                            });
                        }
                    });
                }
            });
        });
    } catch (e) {
        console.warn('Sitemap: skipping agency pages (DB unavailable):', e);
    }

    // 3. SEO Landing Pages (Programmatic Car Pages)
    try {
        const seoLandingUrls = await getSeoLandingUrls();
        seoLandingUrls.forEach(url => { sitemapEntries.push(url as any); });
    } catch (e) {
        console.warn('Sitemap: skipping SEO landing pages (DB unavailable):', e);
    }

    // 3c. Model Landing Pages (Phase 2A — only qualifying inventory)
    try {
        const modelLandingUrls = await getModelLandingUrls();
        modelLandingUrls.forEach(url => { sitemapEntries.push(url as any); });
    } catch (e) {
        console.warn('Sitemap: skipping model landing pages (DB unavailable):', e);
    }

    // 3d. Brand-City Landing Pages (Phase 3C.2 — only qualifying inventory >= 3)
    try {
        const brandCityLandingUrls = await getBrandCityLandingUrls();
        brandCityLandingUrls.forEach(url => { sitemapEntries.push(url as any); });
    } catch (e) {
        console.warn('Sitemap: skipping brand-city landing pages (DB unavailable):', e);
    }

    // 3b. Budget Landing Pages (Only valid ranges with active approved inventory)
    try {
        for (const range of VALID_BUDGET_RANGES) {
            const priceFilter = parseBudgetRange(range);
            if (priceFilter) {
                const count = await prisma.listing.count({
                    where: {
                        price: priceFilter,
                        status: 'approved',
                        visibility: 'public'
                    }
                });
                if (count > 0) {
                    LOCALES.forEach(locale => {
                        sitemapEntries.push({
                            url: `${BASE_URL}/${locale}/cars/budget/${range}`,
                            lastModified: new Date(),
                            changeFrequency: 'daily',
                            priority: 0.75,
                        });
                    });
                }
            }
        }
    } catch (e) {
        console.warn('Sitemap: skipping budget pages (DB unavailable):', e);
    }

    // 4. Listings
    try {
        const totalListings = await getTotalListingsCount();
        const batchSize = 1000;
        const batches = Math.ceil(totalListings / batchSize);
        for (let i = 0; i < batches; i++) {
            const listings = await getListingBatch(i, batchSize);
            listings.forEach((listing: any) => {
                LOCALES.forEach(locale => {
                    sitemapEntries.push({
                        url: `${BASE_URL}/${locale}/cars/${listing.id}`,
                        lastModified: listing.updatedAt ? new Date(listing.updatedAt) : new Date(),
                        changeFrequency: 'weekly',
                        priority: 0.65,
                    });
                });
            });
        }
    } catch (e) {
        console.warn('Sitemap: skipping listings (DB unavailable):', e);
    }


    return sitemapEntries;
}
