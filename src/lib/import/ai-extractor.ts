import { carCatalog } from '@/constants/car-brands-models';
import { CITIES, City } from '@/constants/cities';
import { BODY_TYPES } from '@/constants/data';
import { ExtractedFields, ExtractionResult, FieldConfidence } from './types';
import { sanitizeListingDescription } from './sanitize-description';

export function extractVehicleData(text: string): ExtractionResult {
    if (!text || typeof text !== 'string') {
        return {
            fields: createEmptyConfidenceFields(),
            rawText: '',
            detectedIssues: ['Empty text supplied'],
            isPublishable: false,
            missingMandatoryFields: ['brand', 'model', 'year', 'price', 'fuelType', 'transmission', 'bodyType', 'condition', 'city', 'phone']
        };
    }

    const clean = text.trim();
    const lower = clean.toLowerCase();
    const detectedIssues: string[] = [];

    // 1. Extract Brand & Model
    let matchedBrand: { slug: string; name: string } | null = null;
    let matchedModel: { slug: string; name: string } | null = null;
    let brandConfidence = 0;
    let modelConfidence = 0;

    for (const brand of carCatalog) {
        const brandNames = [brand.slug, brand.fr.toLowerCase(), brand.ar];
        const hasBrand = brandNames.some(b => {
            const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(b.toLowerCase())}(?:$|[^\\p{L}\\p{N}])`, 'iu');
            return pattern.test(lower);
        });
        if (hasBrand) {
            matchedBrand = { slug: brand.slug, name: brand.fr };
            brandConfidence = 0.95;

            // Search within this brand's models
            for (const m of brand.models) {
                const modelNames = [m.slug, m.fr.toLowerCase(), m.ar];
                const hasModel = modelNames.some(mn => {
                    const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(mn.toLowerCase())}(?:$|[^\\p{L}\\p{N}])`, 'iu');
                    return pattern.test(lower);
                });
                if (hasModel) {
                    matchedModel = { slug: m.slug, name: m.fr };
                    modelConfidence = 0.95;
                    break;
                }
            }
            break;
        }
    }

    // Fallback model search across all brands if brand was not found first
    if (!matchedBrand) {
        for (const brand of carCatalog) {
            for (const m of brand.models) {
                if (m.slug.length < 3) continue; // skip tiny slugs like i10 or 3
                const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(m.fr.toLowerCase())}(?:$|[^\\p{L}\\p{N}])`, 'iu');
                if (pattern.test(lower)) {
                    matchedBrand = { slug: brand.slug, name: brand.fr };
                    matchedModel = { slug: m.slug, name: m.fr };
                    brandConfidence = 0.8;
                    modelConfidence = 0.85;
                    break;
                }
            }
            if (matchedBrand) break;
        }
    }

    // 2. Extract Year (1980 - current+1)
    let extractedYear: number | null = null;
    let yearConfidence = 0;
    const yearMatches = clean.match(/\b(19\d{2}|20[0-2]\d)\b/g);
    if (yearMatches) {
        const currentYear = new Date().getFullYear();
        const validYears = yearMatches
            .map(Number)
            .filter(y => y >= 1980 && y <= currentYear + 1);
        if (validYears.length > 0) {
            // Prioritize year accompanied by keywords: موديل, modele, annee, عام
            const contextMatch = clean.match(/(?:modele|modèle|mod|annee|année|موديل|سنة|عام)\s*[:=-]?\s*(\d{4})/i);
            if (contextMatch && validYears.includes(Number(contextMatch[1]))) {
                extractedYear = Number(contextMatch[1]);
                yearConfidence = 0.98;
            } else {
                extractedYear = validYears[0];
                yearConfidence = 0.85;
            }
        }
    }

    // 3. Extract Price
    let extractedPrice: number | null = null;
    let priceConfidence = 0;

    // Pattern 1: Millions de centimes (مليون / ملايين / مليون سنتيم)
    const millionMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:مليون|ملاين|melyon|mln|million|millions)(?:\s*(?:سنتيم|centimes|d\s*santim))?/i);
    // Pattern 2: Explicit DH / MAD / درهم
    const dhMatch = clean.match(/(\d{1,3}(?:[.,\s]\d{3})*|\d+)\s*(?:dh|mad|درهم|dhs)/i);
    // Pattern 3: Prix: 85000
    const pricePrefixMatch = clean.match(/(?:prix|thaman|taman|ثمن|السعر)\s*[:=-]?\s*(\d+)/i);

    if (millionMatch) {
        const millions = parseFloat(millionMatch[1].replace(',', '.'));
        if (!isNaN(millions) && millions > 0) {
            extractedPrice = Math.round(millions * 10000); // 1 million centimes = 10,000 MAD
            priceConfidence = 0.9;
        }
    } else if (dhMatch) {
        const cleanedNumber = dhMatch[1].replace(/[\s.,]/g, '');
        const val = Number(cleanedNumber);
        if (!isNaN(val) && val >= 1000) {
            extractedPrice = val;
            priceConfidence = 0.95;
        }
    } else if (pricePrefixMatch) {
        const val = Number(pricePrefixMatch[1]);
        if (!isNaN(val) && val >= 1000) {
            extractedPrice = val;
            priceConfidence = 0.85;
        }
    }

    // 4. Extract Fuel Type & Detect Contradictions
    let extractedFuel: 'Diesel' | 'Petrol' | 'Hybrid' | 'Electric' | null = null;
    let fuelConfidence = 0;
    const hasDiesel = /(?:diesel|mazot|مازوط|مازوت|ديزل)/i.test(lower);
    const hasPetrol = /(?:essence|بنزين|ليصانص|ليسانس|petrol)/i.test(lower);
    const hasHybrid = /(?:hybrid|hybride|هجين)/i.test(lower);
    const hasElectric = /(?:electrique|electric|كهربائية|الكتريك)/i.test(lower);

    const fuelTypesFound = [
        hasDiesel && 'Diesel',
        hasPetrol && 'Petrol',
        hasHybrid && 'Hybrid',
        hasElectric && 'Electric'
    ].filter(Boolean) as ('Diesel' | 'Petrol' | 'Hybrid' | 'Electric')[];

    if (fuelTypesFound.length > 1) {
        detectedIssues.push(`Contradictory fuel types detected: text mentions ${fuelTypesFound.join(' and ')}`);
    } else if (fuelTypesFound.length === 1) {
        extractedFuel = fuelTypesFound[0];
        fuelConfidence = 0.98;
    }

    // 5. Extract Transmission & Detect Contradictions
    let extractedTrans: 'Manual' | 'Automatic' | null = null;
    let transConfidence = 0;
    const hasAuto = /(?:automatique|automatic|auto|اوتوماتيك|أوتوماتيك|بواط اوطو)/i.test(lower);
    const hasManual = /(?:manuelle|manual|manuel|مانويل|عادي|بواط مانييل)/i.test(lower);

    if (hasAuto && hasManual) {
        detectedIssues.push('Contradictory transmission types detected: text mentions both manual and automatic');
    } else if (hasAuto) {
        extractedTrans = 'Automatic';
        transConfidence = 0.98;
    } else if (hasManual) {
        extractedTrans = 'Manual';
        transConfidence = 0.98;
    }

    // 6. Extract Condition
    let extractedCondition: 'new' | 'used' | null = null;
    let conditionConfidence = 0;
    if (/(?:neuf|neuve|جديدة|زيرو كلم|0\s*km|0km|في ميكتها)/i.test(lower)) {
        extractedCondition = 'new';
        conditionConfidence = 0.95;
    } else if (/(?:occasion|مستعملة|مستعمل|deja servi|اول يد|premiere main|1ere main)/i.test(lower)) {
        extractedCondition = 'used';
        conditionConfidence = 0.95;
    }

    // 7. Extract Mileage
    let extractedMileage: number | null = null;
    let mileageConfidence = 0;
    const kmMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:k|kilo|km|كلم|كيلومتر|كيلو|الف كلم|ألف كلم)/i);
    if (kmMatch) {
        let numStr = kmMatch[1].replace(',', '.');
        let km = parseFloat(numStr);
        if (lower.includes('الف') || lower.includes('ألف') || kmMatch[0].toLowerCase().includes('k')) {
            if (km < 1000) km *= 1000;
        }
        if (!isNaN(km) && km > 0 && km < 1000000) {
            extractedMileage = Math.round(km);
            mileageConfidence = 0.9;
        }
    }

    // 8. Extract City (Strict matching against official Moroccan cities)
    let matchedCity: City | null = null;
    let cityConfidence = 0;
    for (const city of CITIES) {
        const names = [city.slug, city.name.fr.toLowerCase(), city.name.ar];
        const matchesCity = names.some(n => {
            const regex = new RegExp(`\\b${escapeRegex(n)}\\b`, 'i');
            return regex.test(clean) || lower.includes(n.toLowerCase());
        });
        if (matchesCity) {
            matchedCity = city;
            cityConfidence = 0.95;
            break;
        }
    }
    // Also check Darija common slang
    if (!matchedCity) {
        if (/(?:كازا|البيضاء|casa|casablanca)/i.test(lower)) {
            matchedCity = CITIES.find(c => c.slug === 'casablanca') || null;
            cityConfidence = 0.95;
        } else if (/(?:كش|مراكش|kech)/i.test(lower)) {
            matchedCity = CITIES.find(c => c.slug === 'marrakech') || null;
            cityConfidence = 0.95;
        } else if (/(?:عطاوية|العطاوية|attaouia)/i.test(lower)) {
            matchedCity = CITIES.find(c => c.slug === 'el-attaouia') || null;
            cityConfidence = 0.98;
        }
    }

    // 9. Extract BodyType
    let matchedBodyType: string | null = null;
    let bodyTypeConfidence = 0;
    for (const bt of BODY_TYPES) {
        const aliases = [bt.id, bt.fr.toLowerCase(), bt.ar];
        if (aliases.some(a => lower.includes(a.toLowerCase()))) {
            matchedBodyType = bt.id;
            bodyTypeConfidence = 0.9;
            break;
        }
    }

    // 10. Extract Phone
    let extractedPhone: string | null = null;
    let phoneConfidence = 0;
    // Moroccan phone numbers: 06, 07, 05 followed by 8 digits
    const phoneMatch = clean.match(/(?:(?:\+|00)212|0)[5-7](?:[\s.-]*\d){8}\b/);
    if (phoneMatch) {
        let rawDigits = phoneMatch[0].replace(/[\s.-]/g, '');
        if (rawDigits.startsWith('+212')) rawDigits = '0' + rawDigits.slice(4);
        if (rawDigits.startsWith('00212')) rawDigits = '0' + rawDigits.slice(5);
        if (/^0[5-7]\d{8}$/.test(rawDigits)) {
            extractedPhone = rawDigits;
            phoneConfidence = 0.98;
        }
    }

    // Contradiction checks
    if (extractedYear && extractedPrice && extractedPrice < 15000 && extractedYear >= 2018) {
        detectedIssues.push(`Suspiciously low price (${extractedPrice} MAD) for recent year (${extractedYear})`);
    }

    const mandatoryCheck = [
        { name: 'brand', val: matchedBrand },
        { name: 'model', val: matchedModel },
        { name: 'year', val: extractedYear },
        { name: 'price', val: extractedPrice },
        { name: 'fuelType', val: extractedFuel },
        { name: 'transmission', val: extractedTrans },
        { name: 'bodyType', val: matchedBodyType },
        { name: 'condition', val: extractedCondition },
        { name: 'city', val: matchedCity },
        { name: 'phone', val: extractedPhone },
    ];

    const missingMandatoryFields = mandatoryCheck.filter(m => !m.val).map(m => m.name);
    const isPublishable = missingMandatoryFields.length === 0;

    return {
        fields: {
            brand: { value: matchedBrand?.name || null, confidence: brandConfidence },
            model: { value: matchedModel?.name || null, confidence: modelConfidence },
            year: { value: extractedYear, confidence: yearConfidence },
            price: { value: extractedPrice, confidence: priceConfidence },
            mileage: { value: extractedMileage, confidence: mileageConfidence },
            fuelType: { value: extractedFuel, confidence: fuelConfidence },
            transmission: { value: extractedTrans, confidence: transConfidence },
            bodyType: { value: matchedBodyType, confidence: bodyTypeConfidence },
            condition: { value: extractedCondition, confidence: conditionConfidence },
            city: { value: matchedCity?.name.fr || null, confidence: cityConfidence },
            cityId: { value: matchedCity?.slug || null, confidence: cityConfidence },
            phone: { value: extractedPhone, confidence: phoneConfidence },
            whatsapp: { value: extractedPhone, confidence: phoneConfidence * 0.9 },
            description: {
                value: clean.length >= 20 ? sanitizeListingDescription(clean) || null : null,
                confidence: clean.length >= 20 ? 0.9 : 0
            },
        },
        rawText: clean,
        detectedIssues,
        isPublishable,
        missingMandatoryFields
    };
}

function escapeRegex(string: string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createEmptyConfidenceFields(): Record<keyof ExtractedFields, FieldConfidence> {
    return {
        brand: { value: null, confidence: 0 },
        model: { value: null, confidence: 0 },
        year: { value: null, confidence: 0 },
        price: { value: null, confidence: 0 },
        mileage: { value: null, confidence: 0 },
        fuelType: { value: null, confidence: 0 },
        transmission: { value: null, confidence: 0 },
        bodyType: { value: null, confidence: 0 },
        condition: { value: null, confidence: 0 },
        city: { value: null, confidence: 0 },
        cityId: { value: null, confidence: 0 },
        phone: { value: null, confidence: 0 },
        whatsapp: { value: null, confidence: 0 },
        description: { value: null, confidence: 0 },
    };
}
