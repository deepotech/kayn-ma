-- ==============================================================================
-- Cayn.ma - Review-Only Standard Migration SQL: VehicleImport & Seller Consent
-- TARGET: PostgreSQL / Supabase
-- STATUS: DRAFT FOR CODE REVIEW ONLY (DO NOT APPLY AUTOMATICALLY)
-- ==============================================================================

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM (
    'RECEIVED',
    'PROCESSING',
    'AWAITING_CONSENT',
    'PENDING_REVIEW',
    'APPROVED',
    'REJECTED',
    'PUBLISHED',
    'EXPIRED'
);

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM (
    'PENDING',
    'GRANTED',
    'REVOKED'
);

-- CreateEnum
CREATE TYPE "ConsentMethod" AS ENUM (
    'DIRECT_SUBMISSION',
    'WHATSAPP_HANDSHAKE',
    'SELLER_CONFIRMATION_LINK',
    'WRITTEN_AUTHORIZATION'
);

-- AlterTable: Safely adjust Listing columns (preserve missing data, allow null phone for unpermitted contact)
ALTER TABLE "Listing" ALTER COLUMN "mileage" DROP DEFAULT;
ALTER TABLE "Listing" ALTER COLUMN "mileage" DROP NOT NULL;
ALTER TABLE "Listing" ALTER COLUMN "phone" DROP NOT NULL;

-- CreateTable: VehicleImport table
CREATE TABLE "VehicleImport" (
    "id" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'FACEBOOK_GROUP_MANUAL',
    "sourceUrl" TEXT,
    "groupName" TEXT,
    "originalText" TEXT NOT NULL,
    "uploadedImages" JSONB NOT NULL,

    -- Seller Contact & Verification
    "sellerName" TEXT,
    "sellerPhone" TEXT,
    "sellerWhatsapp" TEXT,
    "verifiedPhone" TEXT,
    "phoneVerifiedAt" TIMESTAMP(3),
    "phoneVerificationMethod" TEXT,

    -- Fail-Secure OTP Security
    "otpHash" TEXT,
    "otpSalt" TEXT,
    "otpExpiresAt" TIMESTAMP(3),
    "otpAttempts" INTEGER NOT NULL DEFAULT 0,

    -- Granular Consent & Permanent Revocation
    "consentStatus" "ConsentStatus" NOT NULL DEFAULT 'PENDING',
    "consentMethod" "ConsentMethod",
    "consentTokenHash" TEXT,
    "consentExpiresAt" TIMESTAMP(3),
    "tokenInvalidatedAt" TIMESTAMP(3),
    "tokenInvalidationReason" TEXT,
    "consentGrantedAt" TIMESTAMP(3),
    "revocationKeyHash" TEXT,
    "consentRevokedAt" TIMESTAMP(3),
    "consentRevocationReason" TEXT,
    "consentTextVersion" TEXT DEFAULT 'v1.0_ar_fr',
    "consentDataHash" TEXT,
    "permittedListingUsage" BOOLEAN NOT NULL DEFAULT false,
    "permittedImageUsage" BOOLEAN NOT NULL DEFAULT false,
    "permittedPhoneDisplay" BOOLEAN NOT NULL DEFAULT false,
    "permittedWhatsappContact" BOOLEAN NOT NULL DEFAULT false,
    "consentNotes" TEXT,

    -- Extracted Vehicle Fields
    "extractedBrand" TEXT,
    "extractedModel" TEXT,
    "extractedYear" INTEGER,
    "extractedPrice" DOUBLE PRECISION,
    "extractedMileage" INTEGER,
    "extractedFuelType" TEXT,
    "extractedTransmission" TEXT,
    "extractedBodyType" TEXT,
    "extractedCondition" TEXT,
    "extractedCityId" TEXT,
    "extractedDescription" TEXT,

    -- Metadata & Auditing
    "aiExtractionRaw" JSONB,
    "confidenceScores" JSONB,
    "detectedIssues" JSONB,
    "duplicateWarningId" TEXT,

    -- Lifecycle Status
    "status" "ImportStatus" NOT NULL DEFAULT 'RECEIVED',
    "adminNotes" TEXT,
    "rejectionReason" TEXT,

    -- 1:1 Relation with Published Listing
    "publishedListingId" TEXT,
    "publishedAt" TIMESTAMP(3),

    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VehicleImport_consentTokenHash_key" ON "VehicleImport"("consentTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleImport_revocationKeyHash_key" ON "VehicleImport"("revocationKeyHash");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleImport_publishedListingId_key" ON "VehicleImport"("publishedListingId");

-- CreateIndex
CREATE INDEX "VehicleImport_status_idx" ON "VehicleImport"("status");

-- CreateIndex
CREATE INDEX "VehicleImport_consentStatus_idx" ON "VehicleImport"("consentStatus");

-- CreateIndex
CREATE INDEX "VehicleImport_sellerPhone_idx" ON "VehicleImport"("sellerPhone");

-- CreateIndex
CREATE INDEX "VehicleImport_createdAt_idx" ON "VehicleImport"("createdAt" DESC);

-- AddForeignKey
ALTER TABLE "VehicleImport" ADD CONSTRAINT "VehicleImport_publishedListingId_fkey" FOREIGN KEY ("publishedListingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
