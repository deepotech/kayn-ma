import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Metadata } from 'next';
import prisma from '@/lib/db';
import ListingCard from '@/components/listings/ListingCard';
import SeoHeader from '@/components/seo/SeoHeader';
import InternalLinks from '@/components/seo/InternalLinks';
import {
    VALID_BUDGET_RANGES,
    isValidBudgetRange,
    parseBudgetRange,
    getBudgetTitle,
    getBudgetDescription,
    getBudgetCanonicalUrl,
    getBudgetHreflang
} from '@/lib/seo/budget-seo';

export const VALID_RANGES = VALID_BUDGET_RANGES;
export const parseRange = parseBudgetRange;
export { getBudgetTitle, getBudgetDescription };

export const getBudgetListings = cache(async (range: string) => {
    const priceQuery = parseBudgetRange(range);
    if (!priceQuery) return [];
    try {
        const listings = await prisma.listing.findMany({
            where: {
                price: priceQuery,
                status: 'approved',
                visibility: 'public'
            },
            orderBy: {
                price: 'asc'
            },
            take: 30
        });
        return JSON.parse(JSON.stringify(listings));
    } catch {
        return [];
    }
});

export async function generateStaticParams() {
    return VALID_BUDGET_RANGES.map((range) => ({
        range,
    }));
}

export async function generateMetadata({ params: { range, locale } }: { params: { range: string; locale: string } }): Promise<Metadata> {
    if (!isValidBudgetRange(range)) {
        return {};
    }

    const listings = await getBudgetListings(range);
    const hasListings = listings.length > 0;
    const title = getBudgetTitle(range, locale);
    const description = getBudgetDescription(range, locale);
    const canonicalUrl = getBudgetCanonicalUrl(range, locale);

    return {
        title: {
            absolute: title,
        },
        description: description.substring(0, 160),
        robots: hasListings ? undefined : { index: false, follow: true },
        alternates: {
            canonical: canonicalUrl,
            languages: getBudgetHreflang(range),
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

export default async function BudgetPage({ params: { range, locale } }: { params: { range: string; locale: string } }) {
    if (!isValidBudgetRange(range)) notFound();

    const priceQuery = parseBudgetRange(range);
    if (!priceQuery) notFound();

    const listings = await getBudgetListings(range);
    const count = listings.length;

    // Content Generation for Visible UI
    let title = '';
    let description = '';

    if (locale === 'ar') {
        if (range === 'under-50000') title = 'سيارات رخيصة أقل من 5 ملايين (50,000 درهم)';
        else if (range === '50000-100000') title = 'سيارات متوسطة بين 5 و 10 مليون';
        else if (range === '100000-200000') title = 'سيارات بين 10 و 20 مليون';
        else title = 'سيارات فاخرة أكثر من 20 مليون';

        description = `تصفح ${count} سيارة للبيع في المغرب حسب ميزانيتك. عروض حصرية ${title}.`;
    } else {
        if (range === 'under-50000') title = 'Voitures pas chères moins de 50 000 DH';
        else if (range === '50000-100000') title = 'Voitures entre 50k et 100k DH';
        else if (range === '100000-200000') title = 'Voitures entre 100k et 200k DH';
        else title = 'Voitures de luxe plus de 200k DH';

        description = `Trouvez une voiture selon votre budget. ${count} annonces disponibles pour ${title}.`;
    }

    const breadcrumbs = [
        { label: locale === 'ar' ? 'الرئيسية' : 'Accueil', href: '/' },
        { label: locale === 'ar' ? 'الميزانية' : 'Budget', href: '#' },
        { label: title, href: `/cars/budget/${range}` },
    ];

    return (
        <>
            <SeoHeader
                title={title}
                description={description}
                breadcrumbs={breadcrumbs}
            />

            <div className="container mx-auto px-4 pb-16">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {listings.map((l: any) => (
                        <ListingCard key={l.id || l._id} listing={l} />
                    ))}
                </div>
                <InternalLinks />
            </div>
        </>
    );
}
