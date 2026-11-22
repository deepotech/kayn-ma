import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import prisma from '@/lib/db';
import ListingCard from '@/components/listings/ListingCard';
import SearchFilters from '@/components/search/SearchFilters';

const PAGE_SIZE = 12;

async function getListings(searchParams: any) {
    const rawPage = parseInt((searchParams?.page as string) || '1', 10);
    const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
    const limit = PAGE_SIZE;
    const skip = (page - 1) * limit;

    const where: any = { status: 'approved', visibility: 'public' };
    if (searchParams?.city) where.city = { slug: searchParams.city };
    if (searchParams?.brand) where.brandSlug = searchParams.brand;
    if (searchParams?.model) where.carModelSlug = searchParams.model;
    if (searchParams?.bodyType) where.bodyTypeSlug = searchParams.bodyType;
    if (searchParams?.fuelType) where.fuelType = searchParams.fuelType;
    if (searchParams?.transmission) where.transmission = searchParams.transmission;

    if (searchParams?.q && typeof searchParams.q === 'string') {
        const searchTerm = searchParams.q.trim().slice(0, 100);
        if (searchTerm.length > 0) {
            where.OR = [
                { title: { contains: searchTerm, mode: 'insensitive' } },
                { description: { contains: searchTerm, mode: 'insensitive' } },
                { brandLabel: { contains: searchTerm, mode: 'insensitive' } },
                { carModelLabel: { contains: searchTerm, mode: 'insensitive' } },
            ];
        }
    }

    if (searchParams?.minPrice || searchParams?.maxPrice) {
        where.price = {};
        if (searchParams.minPrice) {
            const minP = Number(searchParams.minPrice);
            if (!Number.isNaN(minP) && Number.isFinite(minP)) {
                where.price.gte = minP;
            }
        }
        if (searchParams.maxPrice) {
            const maxP = Number(searchParams.maxPrice);
            if (!Number.isNaN(maxP) && Number.isFinite(maxP)) {
                where.price.lte = maxP;
            }
        }
        if (Object.keys(where.price).length === 0) {
            delete where.price;
        }
    }
    if (searchParams?.minYear || searchParams?.maxYear) {
        where.year = {};
        if (searchParams.minYear) {
            const minYearNum = Number(searchParams.minYear);
            if (!Number.isNaN(minYearNum) && Number.isFinite(minYearNum)) {
                where.year.gte = Math.floor(minYearNum);
            }
        }
        if (searchParams.maxYear) {
            const maxYearNum = Number(searchParams.maxYear);
            if (!Number.isNaN(maxYearNum) && Number.isFinite(maxYearNum)) {
                where.year.lte = Math.floor(maxYearNum);
            }
        }
        if (Object.keys(where.year).length === 0) {
            delete where.year;
        }
    }

    // Sorting support
    let orderBy: any = { createdAt: 'desc' };
    if (searchParams?.sort === 'price_asc') {
        orderBy = { price: 'asc' };
    } else if (searchParams?.sort === 'price_desc') {
        orderBy = { price: 'desc' };
    } else if (searchParams?.sort === 'year_desc') {
        orderBy = { year: 'desc' };
    }

    const [total, listings] = await Promise.all([
        prisma.listing.count({ where }),
        prisma.listing.findMany({
            where,
            orderBy,
            skip,
            take: limit,
            include: { city: true }
        })
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
        listings,
        total,
        page,
        totalPages,
        limit
    };
}

export async function generateMetadata({ params }: { params: { locale: string } }) {
    const locale = params?.locale || 'ar';
    return {
        title: locale === 'ar' ? 'بحث عن سيارات | Cayn.ma' : 'Recherche de voitures | Cayn.ma',
        robots: {
            index: false,
            follow: true,
        },
        alternates: {
            canonical: `https://www.cayn.ma/${locale}/search`,
        }
    };
}

export default async function SearchPage({
    params,
    searchParams
}: {
    params?: { locale?: string };
    searchParams: { [key: string]: string | string[] | undefined }
}) {
    const locale = params?.locale || 'ar';
    const isAr = locale === 'ar';
    const t = await getTranslations('Common');
    const { listings, total, page, totalPages } = await getListings(searchParams);

    // Helper for pagination links preserving existing filters
    const getPageUrl = (targetPage: number) => {
        const queryParams = new URLSearchParams();
        Object.entries(searchParams || {}).forEach(([k, v]) => {
            if (k !== 'page' && typeof v === 'string') {
                queryParams.set(k, v);
            }
        });
        if (targetPage > 1) {
            queryParams.set('page', String(targetPage));
        }
        const q = queryParams.toString();
        return `/${locale}/search${q ? `?${q}` : ''}`;
    };

    // Calculate a visible page window (max 5 pages) to prevent UI overflow
    const maxVisible = 5;
    let startPage = Math.max(1, page - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage + 1 < maxVisible) {
        startPage = Math.max(1, endPage - maxVisible + 1);
    }
    const visiblePages = Array.from({ length: endPage - startPage + 1 }, (_, i) => startPage + i);

    return (
        <div className="container mx-auto py-8 px-4">
            <div className="flex flex-col md:flex-row gap-8">

                {/* Filters */}
                <SearchFilters totalResults={total} />

                {/* Results Grid */}
                <div className="flex-1">
                    <h1 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">
                        {total} {total === 1 ? (isAr ? 'نتيجة' : 'Résultat') : (isAr ? 'نتائج' : 'Résultats')}
                    </h1>

                    {listings.length > 0 ? (
                        <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                {listings.map((l: any, idx: number) => (
                                    <ListingCard key={l.id} listing={l} priority={idx < 4} />
                                ))}
                            </div>

                            {/* Pagination Controls */}
                            {totalPages > 1 && (
                                <nav aria-label="Pagination" className="mt-12 flex justify-center items-center gap-2 flex-wrap">
                                    {page > 1 && (
                                        <Link
                                            href={getPageUrl(page - 1)}
                                            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 flex items-center gap-1 transition-colors"
                                        >
                                            {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                                            {isAr ? 'السابق' : 'Précédent'}
                                        </Link>
                                    )}

                                    {startPage > 1 && (
                                        <>
                                            <Link
                                                href={getPageUrl(1)}
                                                className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors"
                                            >
                                                1
                                            </Link>
                                            {startPage > 2 && <span className="px-1 text-gray-400">...</span>}
                                        </>
                                    )}

                                    {visiblePages.map((p) => {
                                        const isCurrent = p === page;
                                        return (
                                            <Link
                                                key={p}
                                                href={getPageUrl(p)}
                                                className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold transition-colors ${
                                                    isCurrent
                                                        ? 'bg-blue-600 text-white shadow-sm'
                                                        : 'bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800'
                                                }`}
                                                aria-current={isCurrent ? 'page' : undefined}
                                            >
                                                {p}
                                            </Link>
                                        );
                                    })}

                                    {endPage < totalPages && (
                                        <>
                                            {endPage < totalPages - 1 && <span className="px-1 text-gray-400">...</span>}
                                            <Link
                                                href={getPageUrl(totalPages)}
                                                className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors"
                                            >
                                                {totalPages}
                                            </Link>
                                        </>
                                    )}

                                    {page < totalPages && (
                                        <Link
                                            href={getPageUrl(page + 1)}
                                            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 flex items-center gap-1 transition-colors"
                                        >
                                            {isAr ? 'التالي' : 'Suivant'}
                                            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                        </Link>
                                    )}
                                </nav>
                            )}
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 bg-gray-50 rounded-2xl dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800">
                            <span className="text-4xl mb-4">🔍</span>
                            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                                {isAr ? 'لا توجد نتائج' : 'Aucune annonce trouvée'}
                            </h3>
                            <p className="text-gray-500 dark:text-gray-400">
                                {isAr ? 'حاول تعديل معايير البحث' : 'Essayez de modifier vos critères de recherche'}
                            </p>
                        </div>
                    )}
                </div>

            </div>
        </div>
    );
}
