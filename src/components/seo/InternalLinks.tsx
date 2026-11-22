'use client';

import { Link } from '@/navigation';
import { BRANDS } from '@/constants/data';
import { getInternalLinkCities, City } from '@/lib/city-seo';
import { useLocale } from 'next-intl';

interface InternalLinksProps {
    qualifiedCities?: City[];
}

export default function InternalLinks({ qualifiedCities }: InternalLinksProps = {}) {
    const locale = useLocale();

    // Top curated & qualified cities from centralized City SEO policy
    const topCities = qualifiedCities && qualifiedCities.length > 0
        ? qualifiedCities.slice(0, 8)
        : getInternalLinkCities();

    // Top 8 Brands
    const topBrands = BRANDS.slice(0, 8);

    const priceRanges = [
        { label: locale === 'ar' ? 'أقل من 50,000 درهم' : 'Moins de 50 000 DH', value: 'under-50000' },
        { label: locale === 'ar' ? 'بين 50,000 و 100,000' : 'Entre 50k et 100k DH', value: '50000-100000' },
        { label: locale === 'ar' ? 'بين 100,000 و 200,000' : 'Entre 100k et 200k DH', value: '100000-200000' },
        { label: locale === 'ar' ? 'أكثر من 200,000 درهم' : 'Plus de 200 000 DH', value: 'over-200000' },
    ];

    return (
        <div className="bg-gray-50 dark:bg-zinc-900/50 py-12 mt-12 border-t border-gray-100 dark:border-zinc-800">
            <div className="container mx-auto px-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">

                    {/* Cities */}
                    <div>
                        <h3 className="font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar' ? 'سيارات حسب المدينة' : 'Voitures par ville'}
                        </h3>
                        <ul className="space-y-2">
                            {topCities.map(city => (
                                <li key={city.slug}>
                                    <Link
                                        href={`/cars/city/${city.slug}`}
                                        className="text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 text-sm transition-colors"
                                    >
                                        {locale === 'ar' ? `سيارات للبيع في ${city.name.ar}` : `Voitures à vendre à ${city.name.fr}`}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Brands */}
                    <div>
                        <h3 className="font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar' ? 'أشهر الماركات' : 'Marques populaires'}
                        </h3>
                        <ul className="space-y-2">
                            {topBrands.map(brand => (
                                <li key={brand.id}>
                                    <Link
                                        href={`/cars/brand/${brand.id}`}
                                        className="text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 text-sm transition-colors"
                                    >
                                        {locale === 'ar' ? `سيارات ${brand.name} للبيع` : `Voitures ${brand.name} occasion`}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Budgets */}
                    <div>
                        <h3 className="font-bold text-gray-900 dark:text-white mb-4">
                            {locale === 'ar' ? 'حسب الميزانية' : 'Par budget'}
                        </h3>
                        <ul className="space-y-2">
                            {priceRanges.map(range => (
                                <li key={range.value}>
                                    <Link
                                        href={`/cars/budget/${range.value}`}
                                        className="text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 text-sm transition-colors"
                                    >
                                        {range.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                </div>
            </div>
        </div>
    );
}
