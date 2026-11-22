import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import prisma from '@/lib/db';
import { Link } from '@/navigation';
import { MapPin, Eye, ArrowLeft, Share2, Heart, Shield } from 'lucide-react';
import ImageGallery from '@/components/listings/ImageGallery';
import SpecsGrid from '@/components/listings/SpecsGrid';
import SellerCard from '@/components/listings/SellerCard';
import StickyContactCTA from '@/components/listings/StickyContactCTA';
import ReportButton from '@/components/listings/ReportButton';
import ListingContactButtons from '@/components/listings/ListingContactButtons';
import { getRelativeTime, formatViews } from '@/lib/timeUtils';

interface ImageItem {
    url: string;
    publicId?: string;
}

interface ListingViewData {
    id: string;
    brand: string;
    carModel: string;
    year: number;
    mileage: number | null;
    fuelType: string;
    transmission: string;
    price: number;
    pricePeriod?: string | null;
    purpose?: string | null;
    adType?: string | null;
    description?: string | null;
    city?: string;
    phone?: string | null;
    whatsapp?: string | null;
    createdAt?: Date | string | null;
    sellerName?: string | null;
    sellerType?: string | null;
    status?: string | null;
    images?: ImageItem[];
    views?: number;
}

async function getListing(id: string): Promise<ListingViewData | null> {
    try {
        const row = await prisma.listing.findUnique({
            where: { id },
            include: { city: true },
        });
        if (!row) return null;
        const images = Array.isArray(row.images) ? (row.images as unknown as ImageItem[]) : [];
        return {
            id: row.id,
            brand: row.brandLabel || '',
            carModel: row.carModelLabel || '',
            year: row.year,
            mileage: row.mileage,
            fuelType: row.fuelType,
            transmission: row.transmission,
            price: row.price,
            pricePeriod: row.pricePeriod,
            purpose: row.purpose,
            adType: row.adType,
            description: row.description,
            city: row.city?.name || row.city?.slug || '',
            phone: row.phone,
            whatsapp: row.whatsapp,
            createdAt: row.createdAt,
            sellerName: row.sellerName,
            sellerType: row.sellerType,
            status: row.status,
            images,
        };
    } catch {
        return null;
    }
}

// Reusable Listing Detail Component - Extracted from cars/[id]/page.tsx
export default async function ListingDetailView({ id, locale }: { id: string, locale: string }) {
    const listing = await getListing(id);
    const t = await getTranslations('ListingPage');
    const tCommon = await getTranslations('Common');
    const format = await getFormatter();

    if (!listing) notFound();

    const phoneNumber = listing.phone ? listing.phone.trim() : null;
    const rawWhatsapp = listing.whatsapp ? listing.whatsapp.trim() : null;
    const whatsappContactNumber = rawWhatsapp || null;

    const whatsappMessage = locale === 'ar'
        ? `مرحبا، أنا مهتم بإعلانك على Cayn.ma: ${listing.brand} ${listing.carModel} ${listing.year}`
        : `Bonjour, je suis intéressé par votre annonce sur Cayn.ma: ${listing.brand} ${listing.carModel} ${listing.year}`;
    const whatsappUrl = whatsappContactNumber
        ? `https://wa.me/212${whatsappContactNumber.replace(/^(\+212|212|0)/, '')}?text=${encodeURIComponent(whatsappMessage)}`
        : null;

    // Time and views
    const timeAgo = listing.createdAt ? getRelativeTime(listing.createdAt, locale) : '';
    const views: number | undefined = typeof listing.views === 'number' ? listing.views : undefined;

    // JSON-LD
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: `${listing.brand} ${listing.carModel} ${listing.year}`,
        image: listing.images?.map((img) => img.url) || [],
        description: listing.description,
        brand: { '@type': 'Brand', name: listing.brand },
        model: listing.carModel,
        productionDate: String(listing.year),
        offers: {
            '@type': 'Offer',
            priceCurrency: 'MAD',
            price: listing.price,
            itemCondition: 'https://schema.org/UsedCondition',
            availability: listing.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            url: `https://www.cayn.ma/${locale}/cars/${id}`,
            seller: {
                '@type': listing.sellerType === 'agency' ? 'Organization' : 'Person',
                name: listing.sellerName || 'Vendeur'
            }
        },
        vehicleTransmission: listing.transmission,
        fuelType: listing.fuelType,
        mileageFromOdometer: {
            '@type': 'QuantitativeValue',
            value: listing.mileage,
            unitCode: 'KMT'
        }
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />

            <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 pb-24 lg:pb-8">
                {/* Top Bar */}
                <div className="sticky top-0 z-40 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-lg border-b border-gray-200 dark:border-zinc-800">
                    <div className="container mx-auto px-4 py-3 flex items-center justify-between">
                        <Link
                            href="/cars"
                            className="flex items-center gap-2 text-gray-600 dark:text-gray-300 hover:text-blue-600 transition-colors"
                        >
                            <ArrowLeft className="h-5 w-5" />
                            <span className="text-sm font-medium">{t('backToListings')}</span>
                        </Link>
                        <div className="flex items-center gap-2">
                            <button className="p-2 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full transition-colors">
                                <Share2 className="h-5 w-5 text-gray-600 dark:text-gray-300" />
                            </button>
                            <button className="p-2 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full transition-colors">
                                <Heart className="h-5 w-5 text-gray-600 dark:text-gray-300" />
                            </button>
                        </div>
                    </div>
                </div>

                <div className="container mx-auto px-4 py-6">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                        {/* Main Content */}
                        <div className="lg:col-span-2 space-y-6">
                            {/* Image Gallery */}
                            <ImageGallery
                                images={listing.images || []}
                                alt={`${listing.brand} ${listing.carModel} ${listing.year}`}
                            />

                            {/* Mobile: Title & Price */}
                            <div className="lg:hidden space-y-3">
                                <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                                    {listing.brand} {listing.carModel} {listing.year}
                                </h1>
                                <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                                    <MapPin className="h-4 w-4 text-blue-500" />
                                    <span>{listing.city}</span>
                                </div>
                                <p className="text-3xl font-extrabold bg-gradient-to-r from-blue-600 to-blue-500 bg-clip-text text-transparent flex items-baseline gap-2">
                                    {format.number(listing.price, { style: 'decimal' })} DH
                                    {(listing.purpose === 'rent' || listing.adType === 'rental') && (
                                        <span className="text-xl font-medium text-gray-500 dark:text-gray-400">
                                            {listing.pricePeriod === 'week' ? tCommon('perWeek') : listing.pricePeriod === 'month' ? tCommon('perMonth') : tCommon('perDay')}
                                        </span>
                                    )}
                                </p>
                                <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400">
                                    {typeof views === 'number' && (
                                        <>
                                            <span className="flex items-center gap-1">
                                                <Eye className="h-4 w-4" />
                                                {formatViews(views, locale)} {t('views')}
                                            </span>
                                            {timeAgo && <span>•</span>}
                                        </>
                                    )}
                                    {timeAgo && <span>{timeAgo}</span>}
                                </div>
                            </div>

                            {/* Specs Grid */}
                            <div>
                                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                    {t('specifications')}
                                </h2>
                                <SpecsGrid
                                    brand={listing.brand}
                                    model={listing.carModel}
                                    year={listing.year}
                                    mileage={listing.mileage}
                                    fuelType={listing.fuelType}
                                    transmission={listing.transmission}
                                />
                            </div>

                            {/* Description */}
                            {listing.description && (
                                <div className="bg-white dark:bg-zinc-900 rounded-xl p-5 border border-gray-100 dark:border-zinc-800">
                                    <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">
                                        {t('description')}
                                    </h2>
                                    <p className="whitespace-pre-wrap text-gray-700 dark:text-gray-300 leading-relaxed">
                                        {listing.description}
                                    </p>
                                </div>
                            )}

                            {/* Mobile: Seller Card */}
                            <div className="lg:hidden">
                                <SellerCard
                                    sellerName={listing.sellerName || undefined}
                                    sellerType={listing.sellerType === 'agency' ? 'agency' : 'individual'}
                                    memberSince={listing.createdAt ? new Date(listing.createdAt).toISOString() : undefined}
                                    isVerified={false}
                                />
                            </div>

                            {/* Trust & Safety */}
                            <div className="bg-white dark:bg-zinc-900 rounded-xl p-5 border border-gray-100 dark:border-zinc-800">
                                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                    <Shield className="h-5 w-5 text-blue-500" />
                                    {t('trustSafety')}
                                </h2>
                                <ReportButton listingId={id} locale={locale} />
                            </div>
                        </div>

                        {/* Desktop Sidebar */}
                        <div className="hidden lg:block">
                            <div className="sticky top-24 space-y-4">
                                {/* Price Card */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 border border-gray-100 dark:border-zinc-800 shadow-lg">
                                    <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
                                        {listing.brand} {listing.carModel} {listing.year}
                                    </h1>
                                    <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 mb-4">
                                        <MapPin className="h-4 w-4 text-blue-500" />
                                        <span>{listing.city}</span>
                                    </div>
                                    <p className="text-3xl font-extrabold bg-gradient-to-r from-blue-600 to-blue-500 bg-clip-text text-transparent mb-3 flex items-baseline gap-2">
                                        {format.number(listing.price, { style: 'decimal' })} DH
                                        {(listing.purpose === 'rent' || listing.adType === 'rental') && (
                                            <span className="text-xl font-medium text-gray-500 dark:text-gray-400">
                                                {listing.pricePeriod === 'week' ? tCommon('perWeek') : listing.pricePeriod === 'month' ? tCommon('perMonth') : tCommon('perDay')}
                                            </span>
                                        )}
                                    </p>
                                    <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 mb-6">
                                        {typeof views === 'number' && (
                                            <>
                                                <span className="flex items-center gap-1">
                                                    <Eye className="h-4 w-4" />
                                                    {formatViews(views, locale)} {t('views')}
                                                </span>
                                                {timeAgo && <span>•</span>}
                                            </>
                                        )}
                                        {timeAgo && <span>{timeAgo}</span>}
                                    </div>

                                    {/* CTA Buttons */}
                                    <ListingContactButtons
                                        phoneNumber={phoneNumber}
                                        whatsappUrl={whatsappUrl}
                                        listingId={id}
                                    />

                                    {/* Safety Warning */}
                                    <p className="text-xs text-center text-amber-600 dark:text-amber-400 mt-4">
                                        {t('safetyWarning')}
                                    </p>
                                </div>

                                {/* Seller Card */}
                                <SellerCard
                                    sellerName={listing.sellerName || undefined}
                                    sellerType={listing.sellerType === 'agency' ? 'agency' : 'individual'}
                                    memberSince={listing.createdAt ? new Date(listing.createdAt).toISOString() : undefined}
                                    isVerified={false}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Mobile Sticky CTA */}
                <StickyContactCTA phoneNumber={phoneNumber} whatsappUrl={whatsappUrl} listingId={id} />
            </div>
        </>
    );
}
