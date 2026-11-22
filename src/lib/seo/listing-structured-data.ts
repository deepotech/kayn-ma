/**
 * Authoritative Structured Data Generator for Listing Detail Pages
 * Ensures Schema.org semantic validity, accurate availability mapping,
 * rental metadata preservation, and complete exclusion of private/unpublished listings.
 */

export interface ListingJsonLdInput {
    id?: string;
    _id?: string;
    brand?: { label?: string; name?: string; slug?: string } | string;
    brandLabel?: string;
    carModel?: { label?: string; name?: string; slug?: string } | string;
    carModelLabel?: string;
    year?: number;
    price: number;
    pricePeriod?: string | null;
    currency?: string;
    condition?: 'new' | 'used' | string;
    purpose?: 'sale' | 'rent' | string;
    adType?: 'sale' | 'rental' | string;
    description?: string | null;
    images?: Array<{ url: string; publicId?: string } | string>;
    status?: string | null;
    visibility?: string | null;
    mileage?: number | null;
    fuelType?: string | null;
    transmission?: string | null;
    sellerType?: 'individual' | 'agency' | string;
    sellerName?: string | null;
    agencyName?: string | null;
}

/**
 * Maps listing lifecycle status and visibility to Schema.org ItemAvailability URI.
 *
 * Requirements:
 * - Approved & public -> InStock
 * - Paused (single-unit vehicle temporarily off-market) -> OutOfStock (NOT LimitedAvailability)
 * - Sold -> SoldOut
 * - Rented -> OutOfStock
 * - Expired -> Discontinued
 * - Unpublished (pending, pending_review, rejected, deleted, hidden) -> null (must not emit public structured data)
 * - Unknown statuses -> fail safely by returning null
 */
export function getListingAvailability(
    status: string | null | undefined,
    visibility: string | null | undefined = 'public'
): string | null {
    // 1. Guard against missing status or non-public visibility
    if (!status || typeof status !== 'string') {
        return null;
    }
    if (visibility !== 'public') {
        return null;
    }

    const normalized = status.toLowerCase().trim();

    switch (normalized) {
        case 'approved':
        case 'active':
        case 'published':
            return 'https://schema.org/InStock';

        case 'paused':
            // Single-unit vehicle ad paused by user or system
            return 'https://schema.org/OutOfStock';

        case 'sold':
            return 'https://schema.org/SoldOut';

        case 'rented':
            return 'https://schema.org/OutOfStock';

        case 'expired':
            return 'https://schema.org/Discontinued';

        // Explicitly private / unpublished statuses must never emit structured data
        case 'pending':
        case 'pending_review':
        case 'rejected':
        case 'deleted':
        case 'hidden':
        case 'draft':
            return null;

        // Fail safely on any unknown or unrecognized status
        default:
            return null;
    }
}

/**
 * Checks if a listing is eligible to emit public structured data.
 */
export function shouldEmitStructuredData(listing: ListingJsonLdInput | null | undefined): boolean {
    if (!listing) return false;
    const visibility = listing.visibility ?? 'public';
    return getListingAvailability(listing.status, visibility) !== null;
}

/**
 * Generates the single authoritative Schema.org structured data object for a listing.
 * Returns null if the listing is private, unpublished, or has an unknown status.
 */
export function generateListingJsonLd(
    listing: ListingJsonLdInput | null | undefined,
    locale: string = 'fr'
): Record<string, any> | null {
    if (!listing) return null;

    const visibility = listing.visibility ?? 'public';
    const availability = getListingAvailability(listing.status, visibility);

    // Private and unpublished listings must NOT emit structured data
    if (!availability) {
        return null;
    }

    const id = listing.id || listing._id || '';
    const brandLabel = (
        typeof listing.brand === 'object'
            ? (listing.brand?.label || listing.brand?.name)
            : listing.brand
    ) || listing.brandLabel || '';

    const modelLabel = (
        typeof listing.carModel === 'object'
            ? (listing.carModel?.label || listing.carModel?.name)
            : listing.carModel
    ) || listing.carModelLabel || '';

    const year = listing.year ? Number(listing.year) : undefined;
    const isRent = listing.purpose === 'rent' || listing.adType === 'rental';

    const images: string[] = Array.isArray(listing.images)
        ? listing.images
              .map(img => (typeof img === 'string' ? img : img?.url))
              .filter((url): url is string => Boolean(url))
        : [];

    const itemCondition = listing.condition === 'new'
        ? 'https://schema.org/NewCondition'
        : 'https://schema.org/UsedCondition';

    const sellerName = listing.sellerType === 'agency'
        ? (listing.agencyName || listing.sellerName || 'Cayn.ma Agence')
        : (listing.sellerName || 'Cayn.ma Particulier');

    const canonicalUrl = `https://www.cayn.ma/${locale}/cars/${id}`;

    // Base Offer object
    const offer: Record<string, any> = {
        '@type': 'Offer',
        url: canonicalUrl,
        priceCurrency: listing.currency || 'MAD',
        price: Number(listing.price),
        availability,
        itemCondition,
        seller: {
            '@type': listing.sellerType === 'agency' ? 'Organization' : 'Person',
            name: sellerName
        }
    };

    // Rental vs Sale specific businessFunction and priceSpecification
    if (isRent) {
        offer.businessFunction = 'http://purl.org/goodrelations/v1#LeaseOut';
        if (listing.pricePeriod) {
            offer.priceSpecification = {
                '@type': 'UnitPriceSpecification',
                price: Number(listing.price),
                priceCurrency: listing.currency || 'MAD',
                unitText: listing.pricePeriod
            };
        }
    } else {
        offer.businessFunction = 'http://purl.org/goodrelations/v1#Sell';
    }

    const schema: Record<string, any> = {
        '@context': 'https://schema.org',
        '@type': isRent ? 'Product' : 'Vehicle',
        name: `${brandLabel} ${modelLabel} ${year || ''}`.trim(),
        description: listing.description || '',
        image: images,
        offers: offer
    };

    if (brandLabel) {
        schema.brand = {
            '@type': 'Brand',
            name: brandLabel
        };
    }

    if (modelLabel) {
        schema.model = modelLabel;
    }

    if (year) {
        schema.vehicleModelDate = year;
        schema.productionDate = String(year);
    }

    if (listing.fuelType) {
        schema.fuelType = listing.fuelType;
    }

    if (listing.transmission) {
        schema.vehicleTransmission = listing.transmission;
    }

    if (typeof listing.mileage === 'number' && listing.mileage >= 0) {
        schema.mileageFromOdometer = {
            '@type': 'QuantitativeValue',
            value: listing.mileage,
            unitCode: 'KMT'
        };
    }

    return schema;
}
