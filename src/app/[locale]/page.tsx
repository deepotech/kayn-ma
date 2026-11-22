import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/Button';
import { Search, BadgeCheck, MessageCircle, Banknote, ChevronDown, Car, RefreshCw, Building2, Key, Shield, Phone, AlertTriangle, Plus, Sparkles } from 'lucide-react';
import { Link } from '@/navigation';

import ListingCard from '@/components/listings/ListingCard';
import { CITIES, getCityName, filterEligibleCities } from '@/constants/cities';
import { isCityInventoryQualified } from '@/lib/city-seo';
import TopAgenciesTeaser from '@/components/home/TopAgenciesTeaser';

const QUICK_CATEGORIES = [
  { key: 'carsForSale', icon: Car, href: '/cars?purpose=sale' },
  { key: 'usedCars', icon: RefreshCw, href: '/cars?condition=used' },
  { key: 'agencies', icon: Building2, href: '/cars?sellerType=agency' },
  { key: 'rental', icon: Key, href: '/cars?purpose=rent' },
];

import LatestListingsTabs from '@/components/home/LatestListingsTabs';
import BodyTypeSection from '@/components/home/BodyTypeSection';
import BrandSection from '@/components/home/BrandSection';

import prisma from '@/lib/db';

export const revalidate = 60; // ISR cache for homepage (60 seconds)

async function getListingsByType(type: 'sale' | 'rent') {
  try {
    const isRent = type === 'rent';
    const query: any = {
      status: 'approved',
      visibility: 'public',
      OR: [
        { purpose: type },
        { adType: isRent ? 'rental' : 'sale' },
      ]
    };

    const listings = await prisma.listing.findMany({
      where: query,
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { city: true }
    });
    return listings.map((l) => ({
      ...l,
      _id: l.id,
      id: l.id,
      brand: { label: l.brandLabel, slug: l.brandSlug },
      carModel: { label: l.carModelLabel, slug: l.carModelSlug },
      city: { label: l.city?.name || '', slug: l.city?.slug || '' }
    }));
  } catch (error) {
    console.error(`Failed to fetch ${type} listings:`, error);
    return [];
  }
}


async function getHomepageQualifiedCities() {
  try {
    const cityGroups = await prisma.listing.groupBy({
      by: ['cityId'],
      where: {
        status: 'approved',
        visibility: 'public'
      },
      _count: { _all: true }
    });

    const activeCityIds = cityGroups.filter(g => isCityInventoryQualified(g._count._all)).map(g => g.cityId);
    if (activeCityIds.length === 0) return [];

    const activeCities = await prisma.city.findMany({
      where: { id: { in: activeCityIds } },
      select: { slug: true }
    });

    const activeSlugs = new Set(activeCities.map(c => c.slug.toLowerCase()));
    return filterEligibleCities(CITIES, activeSlugs);
  } catch (error) {
    console.error('Failed to get qualified cities for homepage:', error);
    return [];
  }
}

import JsonLd from '@/components/seo/JsonLd';

export async function generateMetadata({ params: { locale } }: { params: { locale: string } }) {
  const title = locale === 'ar'
    ? 'Cayn.ma | بيع وشراء السيارات في المغرب'
    : 'Cayn.ma | Acheter et vendre des voitures au Maroc';

  const description = locale === 'ar'
    ? 'Cayn.ma منصة مغربية لبيع وشراء السيارات. اكتشف سيارات مستعملة وجديدة للبيع في مختلف مدن المغرب وتواصل مباشرة مع البائعين.'
    : 'Cayn.ma est une plateforme marocaine pour acheter et vendre des voitures neuves et d\'occasion dans les différentes villes du Maroc.';

  return {
    title: {
      absolute: title // Override template
    },
    description: description.substring(0, 160),
    alternates: {
      canonical: `https://www.cayn.ma/${locale}`,
      languages: {
        'ar-MA': 'https://www.cayn.ma/ar',
        'fr-MA': 'https://www.cayn.ma/fr',
        'x-default': 'https://www.cayn.ma/ar',
      },
    },
    openGraph: {
      title,
      description,
      url: `https://www.cayn.ma/${locale}`,
      siteName: 'Cayn.ma',
      images: [
        {
          url: 'https://www.cayn.ma/og-image.jpg',
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
      locale: locale,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['https://www.cayn.ma/twitter-image.jpg'],
    },
  };
}

export default async function HomePage({ params: { locale } }: { params: { locale: string } }) {
  const t = await getTranslations({ locale, namespace: 'Hero' });
  const tHome = await getTranslations({ locale, namespace: 'Home' });
  const tCommon = await getTranslations({ locale, namespace: 'Common' });
  const tCategories = await getTranslations({ locale, namespace: 'Categories' });
  const tTrust = await getTranslations({ locale, namespace: 'Trust' });

  // Parallel data fetching for tabs (2 queries instead of 3; 'all' is derived from newest sale + rent)
  const [saleListings, rentListings] = await Promise.all([
    getListingsByType('sale'),
    getListingsByType('rent'),
  ]);
  const qualifyingCities = await getHomepageQualifiedCities();

  // Combine and sort newest top 8 listings for 'all' tab
  const allListings = [...saleListings, ...rentListings]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "name": "Cayn.ma",
        "url": "https://www.cayn.ma",
        "potentialAction": {
          "@type": "SearchAction",
          "target": `https://www.cayn.ma/${locale}/cars?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      },
      {
        "@type": "Organization",
        "name": "Cayn.ma",
        "url": "https://www.cayn.ma",
        "logo": "https://www.cayn.ma/logo.png",
        "sameAs": [
          "https://facebook.com/caynma",
          "https://instagram.com/caynma"
        ]
      }
    ]
  };

  return (
    <div className="flex flex-col min-h-screen">
      <JsonLd data={jsonLd} />
      {/* ========== HERO SECTION ========== */}
      <section className="bg-gradient-to-br from-blue-600 via-blue-700 to-blue-800 text-white py-16 md:py-24 px-4 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 w-40 h-40 bg-white rounded-full blur-3xl"></div>
          <div className="absolute bottom-10 right-10 w-60 h-60 bg-yellow-400 rounded-full blur-3xl"></div>
        </div>

        <div className="container mx-auto text-center max-w-4xl relative z-10">
          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold mb-6 leading-tight">
            {t('title')}
          </h1>

          <p className="text-lg md:text-xl mb-8 opacity-90 max-w-2xl mx-auto">
            {t('subtitle')}
          </p>

          {/* Enhanced Search Bar - Now targets /cars */}
          <form action={`/${locale}/cars`} method="GET" className="bg-white p-2 rounded-2xl shadow-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2 max-w-2xl mx-auto">
            <div className="flex items-center flex-1 px-3">
              <Search className="text-gray-400 h-5 w-5 shrink-0" />
              <input
                type="text"
                name="q"
                placeholder={t('searchPlaceholder')}
                className="w-full px-3 py-3 text-gray-900 focus:outline-none bg-transparent"
              />
            </div>

            <div className="relative border-t sm:border-t-0 sm:border-l border-gray-200 px-3">
              <select
                name="city"
                className="appearance-none w-full sm:w-40 py-3 text-gray-700 focus:outline-none bg-transparent cursor-pointer pr-8"
              >
                <option value="">{t('allCities')}</option>
                {CITIES.map(city => (
                  <option key={city.slug} value={city.slug}>
                    {getCityName(city, locale)}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            </div>

            <Button className="rounded-xl px-8 py-3 font-semibold text-base shrink-0">
              {tCommon('search')}
            </Button>
          </form>

          {/* Trust Indicators */}
          <div className="flex flex-wrap justify-center gap-4 mt-10">
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-4 py-2 rounded-full">
              <BadgeCheck className="h-5 w-5 text-green-400" />
              <span className="text-sm font-medium">{t('freeAds')}</span>
            </div>
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-4 py-2 rounded-full">
              <MessageCircle className="h-5 w-5 text-yellow-400" />
              <span className="text-sm font-medium">{t('directContact')}</span>
            </div>
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-4 py-2 rounded-full">
              <Banknote className="h-5 w-5 text-green-400" />
              <span className="text-sm font-medium">{t('noCommission')}</span>
            </div>
          </div>

          {/* Quick CTA to sell-car */}
          <div className="mt-8 pt-6 border-t border-white/15 max-w-xl mx-auto flex flex-col sm:flex-row items-center justify-center gap-3">
            <div className="text-sm text-white/90 text-center sm:text-start">
              <span className="font-bold">{t('sellCarPrompt')}</span>{' '}
              <span className="opacity-80 block sm:inline text-xs sm:text-sm">{t('sellCarSub')}</span>
            </div>
            <Link
              href="/sell-car"
              className="inline-flex items-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold px-5 py-2.5 rounded-xl text-sm shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-0.5 shrink-0"
            >
              <Sparkles className="h-4 w-4 text-slate-900" />
              <span>{tCommon('sellCar')}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ========== QUICK CATEGORIES ========== */}
      <section className="py-10 bg-gray-50 dark:bg-zinc-900">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {QUICK_CATEGORIES.map(cat => (
              <Link
                key={cat.key}
                href={cat.href}
                className="flex flex-col items-center gap-3 p-6 bg-white dark:bg-zinc-800 rounded-xl border border-gray-100 dark:border-zinc-700 shadow-sm hover:shadow-md hover:border-blue-300 transition-all group"
                aria-label={tCategories(cat.key as any)}
              >
                <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-full group-hover:bg-blue-100 transition-colors">
                  <cat.icon className="h-6 w-6 text-blue-600" />
                </div>
                <span className="font-semibold text-gray-800 dark:text-gray-200 text-center">
                  {tCategories(cat.key as any)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ========== BODY TYPES ========== */}
      <BodyTypeSection />

      {/* ========== BRANDS ========== */}
      <BrandSection />

      {/* ========== RECENT LISTINGS ========== */}
      <section className="py-16 container mx-auto px-4">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            {tHome('latestListings')}
          </h2>
        </div>

        <LatestListingsTabs
          saleListings={saleListings as any}
          rentListings={rentListings as any}
          allListings={allListings as any}
        />
      </section>

      <section className="py-16 container mx-auto px-4">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            {locale === 'ar' ? 'أفضل وكالات كراء السيارات في مراكش' : 'Top Agences de location à Marrakech'}
          </h2>
          <Link href="/rent-agencies/marrakech" className="text-blue-600 hover:underline font-medium">
            {tHome('viewAll')}
          </Link>
        </div>

        {/* We need to fetch agencies here or render a client component that fetches them. 
            For simplicity in this server component, we'll fetch direct DB. 
            But to avoid imports conflict if I add imports at top, I will use a Client Component or just duplicate the fetch logic briefly or assuming we can add imports. 
            I'll add a simple client component wrapper or just plain map if I can fetch data here.
            Wait, I need to add imports for RentAgency model to this file to fetch.
        */}
        <TopAgenciesTeaser />
      </section>

      {/* ========== SEO CITY LINKS ========== */}
      {qualifyingCities.length > 0 && (
        <section className="py-12 bg-gray-50 dark:bg-zinc-900">
          <div className="container mx-auto px-4">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-8 text-center">
              {tHome('carsByCity')}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {qualifyingCities.map(city => (
                <Link
                  key={city.slug}
                  href={`/cars/city/${city.slug}`}
                  className="px-4 py-3 bg-white dark:bg-zinc-800 rounded-lg border border-gray-200 dark:border-zinc-700 text-center hover:border-blue-400 hover:text-blue-600 transition-colors text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  {tHome('carsInCity')} {getCityName(city, locale)}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ========== TRUST SECTION ========== */}
      <section className="py-16 container mx-auto px-4">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-10 text-center">
          {tTrust('title')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
          <div className="flex flex-col items-center text-center p-6">
            <div className="p-4 bg-blue-100 dark:bg-blue-900/30 rounded-full mb-4">
              <Shield className="h-8 w-8 text-blue-600" />
            </div>
            <h3 className="font-bold text-lg mb-2">{tTrust('noMiddleman')}</h3>
          </div>
          <div className="flex flex-col items-center text-center p-6">
            <div className="p-4 bg-green-100 dark:bg-green-900/30 rounded-full mb-4">
              <Phone className="h-8 w-8 text-green-600" />
            </div>
            <h3 className="font-bold text-lg mb-2">{tTrust('directContact')}</h3>
          </div>
          <div className="flex flex-col items-center text-center p-6">
            <div className="p-4 bg-yellow-100 dark:bg-yellow-900/30 rounded-full mb-4">
              <AlertTriangle className="h-8 w-8 text-yellow-600" />
            </div>
            <h3 className="font-bold text-lg mb-2">{tTrust('reportSystem')}</h3>
          </div>
        </div>
      </section>
    </div>
  );
}

