/**
 * VehicleImport Feature Guard
 * 
 * Safely isolates the VehicleImport feature and seller consent workflow until
 * the PostgreSQL database schema migration is verified and applied.
 * 
 * When disabled (default), core listing features (view, create, edit, delete, status)
 * operate completely independently of the VehicleImport table.
 */

export function isVehicleImportEnabled(): boolean {
    return process.env.ENABLE_VEHICLE_IMPORT === 'true';
}

export const VEHICLE_IMPORT_DISABLED_MESSAGE =
    'Vehicle import feature is temporarily disabled pending database schema verification.';

import prisma from '@/lib/db';

export async function checkImportedLock(listingId: string): Promise<{ locked: boolean; error?: string }> {
    if (!isVehicleImportEnabled()) {
        // Vehicle import feature is isolated/disabled; regular listing management proceeds without querying VehicleImport
        return { locked: false };
    }

    try {
        const importRecord = await prisma.vehicleImport.findUnique({
            where: { publishedListingId: listingId },
            select: { id: true }
        });
        if (importRecord) {
            return { locked: true };
        }
        return { locked: false };
    } catch (err) {
        console.error('[checkImportedLock error]:', err);
        // Fail-safe: if import is enabled in configuration but table query fails, prevent unauthorized modification
        return {
            locked: true,
            error: 'Unable to verify import status securely. Action blocked.'
        };
    }
}

