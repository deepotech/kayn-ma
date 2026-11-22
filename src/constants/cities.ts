/**
 * Moroccan Cities Configuration
 * Single source of truth for city data across the app
 */

export interface City {
    slug: string;
    name: {
        ar: string;
        fr: string;
    };
}

export const CITIES: City[] = [
    { slug: 'casablanca', name: { ar: 'الدار البيضاء', fr: 'Casablanca' } },
    { slug: 'rabat', name: { ar: 'الرباط', fr: 'Rabat' } },
    { slug: 'sale', name: { ar: 'سلا', fr: 'Salé' } },
    { slug: 'marrakech', name: { ar: 'مراكش', fr: 'Marrakech' } },
    { slug: 'tanger', name: { ar: 'طنجة', fr: 'Tanger' } },
    { slug: 'agadir', name: { ar: 'أكادير', fr: 'Agadir' } },
    { slug: 'fes', name: { ar: 'فاس', fr: 'Fès' } },
    { slug: 'meknes', name: { ar: 'مكناس', fr: 'Meknès' } },
    { slug: 'oujda', name: { ar: 'وجدة', fr: 'Oujda' } },
    { slug: 'kenitra', name: { ar: 'القنيطرة', fr: 'Kénitra' } },
    { slug: 'tetouan', name: { ar: 'تطوان', fr: 'Tétouan' } },
    { slug: 'temara', name: { ar: 'تمارة', fr: 'Témara' } },
    { slug: 'safi', name: { ar: 'آسفي', fr: 'Safi' } },
    { slug: 'mohammedia', name: { ar: 'المحمدية', fr: 'Mohammedia' } },
    { slug: 'kouribga', name: { ar: 'خريبكة', fr: 'Khouribga' } },
    { slug: 'el-jadida', name: { ar: 'الجديدة', fr: 'El Jadida' } },
    { slug: 'beni-mellal', name: { ar: 'بني ملال', fr: 'Béni Mellal' } },
    { slug: 'nador', name: { ar: 'الناظور', fr: 'Nador' } },
    { slug: 'taza', name: { ar: 'تازة', fr: 'Taza' } },
    { slug: 'settat', name: { ar: 'سطات', fr: 'Settat' } },
    { slug: 'berrechid', name: { ar: 'برشيد', fr: 'Berrechid' } },
    { slug: 'khemisset', name: { ar: 'الخميسات', fr: 'Khémisset' } },
    { slug: 'berkane', name: { ar: 'بركان', fr: 'Berkane' } },
    { slug: 'guelmim', name: { ar: 'كلميم', fr: 'Guelmim' } },
    { slug: 'larache', name: { ar: 'العرائش', fr: 'Larache' } },
    { slug: 'khanifra', name: { ar: 'خنيفرة', fr: 'Khénifra' } },
    { slug: 'essaouira', name: { ar: 'الصويرة', fr: 'Essaouira' } },
    { slug: 'al-hoceima', name: { ar: 'الحسيمة', fr: 'Al Hoceïma' } },
    { slug: 'ouarzazate', name: { ar: 'ورزازات', fr: 'Ouarzazate' } },
    { slug: 'tiznit', name: { ar: 'تيزنيت', fr: 'Tiznit' } },
    { slug: 'errachidia', name: { ar: 'الرشيدية', fr: 'Errachidia' } },
    { slug: 'taroudant', name: { ar: 'تارودانت', fr: 'Taroudannt' } },
    { slug: 'dakhla', name: { ar: 'الداخلة', fr: 'Dakhla' } },
    { slug: 'laayoune', name: { ar: 'العيون', fr: 'Laâyoune' } },
    { slug: 'chefchaouen', name: { ar: 'شفشاون', fr: 'Chefchaouen' } },
    { slug: 'fnideq', name: { ar: 'الفنيدق', fr: 'Fnideq' } },
    { slug: 'martil', name: { ar: 'مرتيل', fr: 'Martil' } },
    { slug: 'sidi-kacem', name: { ar: 'سيدي قاسم', fr: 'Sidi Kacem' } },
    { slug: 'sidi-slimane', name: { ar: 'سيدي سليمان', fr: 'Sidi Slimane' } },
    { slug: 'ifrane', name: { ar: 'إفران', fr: 'Ifrane' } },
    { slug: 'asilah', name: { ar: 'أصيلة', fr: 'Asilah' } },
    { slug: 'azrou', name: { ar: 'أزرو', fr: 'Azrou' } },
    { slug: 'midelt', name: { ar: 'ميدلت', fr: 'Midelt' } },
    { slug: 'kelaat-sraghna', name: { ar: 'قلعة السراغنة', fr: 'Kelaat Sraghna' } },
    { slug: 'el-attaouia', name: { ar: 'العطاوية', fr: 'El Attaouia' } }
];

/**
 * Get city name by locale
 */
export function getCityName(city: City, locale: string): string {
    return locale === 'ar' ? city.name.ar : city.name.fr;
}

/**
 * Known accented and legacy city slug aliases mapped to their canonical ASCII slug.
 */
export const CITY_SLUG_ALIASES: Record<string, string> = {
    'salé': 'sale',
    'fès': 'fes',
    'tétouan': 'tetouan',
    'kénitra': 'kenitra',
    'béni-mellal': 'beni-mellal',
    'meknès': 'meknes',
    'témara': 'temara',
    'khémisset': 'khemisset',
    'khénifra': 'khanifra',
    'al-hoceïma': 'al-hoceima',
    'laâyoune': 'laayoune',
};

/**
 * Returns the canonical ASCII slug if the provided slug is a confirmed alias or accented variant.
 * Returns null if the slug is already canonical or not recognized in the city catalog.
 */
export function getCanonicalCitySlug(slug: string | null | undefined): string | null {
    if (!slug || typeof slug !== 'string') return null;
    let clean = slug.toLowerCase().trim();
    try {
        clean = decodeURIComponent(clean);
    } catch {}

    // 1. Direct alias dictionary lookup
    if (CITY_SLUG_ALIASES[clean]) {
        return CITY_SLUG_ALIASES[clean];
    }

    // 2. Diacritic-stripped normalization (e.g. fès -> fes, béni-mellal -> beni-mellal)
    const stripped = clean.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (stripped !== clean && CITIES.some(c => c.slug === stripped)) {
        return stripped;
    }

    return null;
}

/**
 * Find city by slug (supports ASCII and legacy accented forms)
 */
export function findCityBySlug(slug: string | null | undefined): City | undefined {
    if (!slug || typeof slug !== 'string') return undefined;
    let clean = slug.toLowerCase().trim();
    try {
        clean = decodeURIComponent(clean);
    } catch {}
    const canonical = getCanonicalCitySlug(clean);
    const targetSlug = canonical || clean;
    return CITIES.find(c => c.slug === targetSlug);
}

/**
 * Filters a list of cities to only those that have qualifying/active inventory.
 * Used for qualifying internal links (e.g. homepage, footer).
 */
export function filterEligibleCities(
    cities: City[],
    activeCitySlugs: Set<string> | string[]
): City[] {
    const slugSet = activeCitySlugs instanceof Set
        ? activeCitySlugs
        : new Set(activeCitySlugs.map(s => s.toLowerCase()));
    return cities.filter(city => slugSet.has(city.slug.toLowerCase()));
}

/**
 * Get all city slugs (for validation)
 */
export function getCitySlugs(): string[] {
    return CITIES.map(c => c.slug);
}
