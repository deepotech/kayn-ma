/**
 * Safely validates redirect target against Open Redirect vulnerabilities.
 * Allows only relative paths on the current origin.
 * Extracts explicit locale if path starts with /ar or /fr.
 */
export function getSafeRedirect(
    rawRedirect: string | null | undefined,
    defaultPath: string = '/'
): { path: string; locale?: 'ar' | 'fr' } {
    if (!rawRedirect || typeof rawRedirect !== 'string') {
        return { path: defaultPath };
    }
    const trimmed = rawRedirect.trim();

    // Must start with a single '/' and not with '//' (protocol-relative) or '/\'
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
        return { path: defaultPath };
    }

    // Disallow backslashes and explicit URI schemes (e.g. javascript:, http:, https:, data:)
    if (trimmed.includes('\\') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        return { path: defaultPath };
    }

    try {
        const parsed = new URL(trimmed, 'http://localhost');
        if (parsed.origin !== 'http://localhost') {
            return { path: defaultPath };
        }

        const pathname = parsed.pathname;
        const search = parsed.search;
        const hash = parsed.hash;

        // Check if path explicitly starts with a supported locale (/ar or /fr)
        const segments = pathname.split('/').filter(Boolean);
        let targetLocale: 'ar' | 'fr' | undefined = undefined;
        let targetPath = pathname;

        if (segments.length > 0 && (segments[0] === 'ar' || segments[0] === 'fr')) {
            targetLocale = segments[0] as 'ar' | 'fr';
            targetPath = '/' + segments.slice(1).join('/');
        }

        // Prevent infinite redirect loops back to login
        if (targetPath === '/login' || targetPath.startsWith('/login/')) {
            return { path: defaultPath };
        }

        const fullPath = (targetPath || '/') + search + hash;
        return {
            path: fullPath,
            locale: targetLocale
        };
    } catch {
        return { path: defaultPath };
    }
}
