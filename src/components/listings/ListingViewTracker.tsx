'use client';

import { useEffect, useRef } from 'react';

interface ListingViewTrackerProps {
    listingId: string;
}

export default function ListingViewTracker({ listingId }: ListingViewTrackerProps) {
    const hasSentRef = useRef(false);

    useEffect(() => {
        if (!listingId || hasSentRef.current) return;

        // Session deduplication to avoid repeated increments on refresh
        const sessionKey = `viewed_listing_${listingId}`;
        try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
                if (window.sessionStorage.getItem(sessionKey)) {
                    return;
                }
                window.sessionStorage.setItem(sessionKey, '1');
            }
        } catch {
            // sessionStorage unavailable (e.g. private mode restriction), continue
        }

        hasSentRef.current = true;

        fetch(`/api/listings/${listingId}/view`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }).catch(() => {
            // Silently ignore network failures
        });
    }, [listingId]);

    return null;
}
