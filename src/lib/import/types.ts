import { ImportStatus, ConsentStatus, ConsentMethod } from '@prisma/client';
import { z } from 'zod';

export type { ImportStatus, ConsentStatus, ConsentMethod };

export type SellerFacingStatus = 
  | 'REVOKED'
  | 'AWAITING_CONSENT'
  | 'REJECTED'
  | 'EXPIRED'
  | 'PUBLISHED'
  | 'PAUSED'
  | 'UNDER_REVIEW';

export function deriveSellerFacingStatus(
    consentStatus: 'PENDING' | 'GRANTED' | 'REVOKED' | string,
    importStatus: string,
    listing?: { status: string; visibility: string } | null
): SellerFacingStatus {
    if (consentStatus === 'REVOKED') {
        return 'REVOKED';
    }

    if (consentStatus === 'PENDING') {
        return 'AWAITING_CONSENT';
    }

    if (importStatus === 'REJECTED') return 'REJECTED';
    if (importStatus === 'EXPIRED') return 'EXPIRED';

    if (importStatus === 'PUBLISHED') {
        if (listing && listing.status === 'approved' && listing.visibility === 'public') {
            return 'PUBLISHED';
        }
        return 'PAUSED';
    }

    return 'UNDER_REVIEW';
}

export const ExtractedFieldsSchema = z.object({
    brand: z.string().nullable().optional(),
    model: z.string().nullable().optional(),
    year: z.number().int().min(1980).max(new Date().getFullYear() + 1).nullable().optional(),
    price: z.number().positive().nullable().optional(),
    mileage: z.number().nonnegative().nullable().optional(),
    fuelType: z.enum(['Diesel', 'Petrol', 'Hybrid', 'Electric']).nullable().optional(),
    transmission: z.enum(['Manual', 'Automatic']).nullable().optional(),
    bodyType: z.string().nullable().optional(),
    condition: z.enum(['used', 'new']).nullable().optional(),
    city: z.string().nullable().optional(),
    cityId: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    whatsapp: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
});

export type ExtractedFields = z.infer<typeof ExtractedFieldsSchema>;

export interface FieldConfidence {
    value: any;
    confidence: number; // 0.0 to 1.0
    sourcePhrase?: string;
    isContradictory?: boolean;
    contradictionReason?: string;
}

export interface ExtractionResult {
    fields: Record<keyof ExtractedFields, FieldConfidence>;
    rawText: string;
    detectedIssues: string[];
    isPublishable: boolean;
    missingMandatoryFields: string[];
}

export interface PublicConsentPayload {
    importId: string;
    brand: string | null;
    model: string | null;
    year: number | null;
    price: number | null;
    city: string | null;
    mileage: number | null;
    fuelType: string | null;
    transmission: string | null;
    bodyType: string | null;
    condition: string | null;
    description: string | null;
    maskedPhone: string;
    maskedWhatsapp: string | null;
    hasPhone: boolean;
    hasWhatsapp: boolean;
    images: Array<{ url: string; publicId?: string; selected?: boolean }>;
    consentStatus: ConsentStatus;
    phoneVerified: boolean;
    expiresAt: string | null;
}

export interface ConsentGrantInput {
    permittedListingUsage: boolean;
    permittedImageUsage: boolean;
    permittedPhoneDisplay: boolean;
    permittedWhatsappContact: boolean;
    otp?: string;
}
