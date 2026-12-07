import sharp from 'sharp';
import { isIP } from 'node:net';

export const MAX_IMAGES_PER_LISTING = 10;
export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB per image
export const MAX_TOTAL_REQUEST_SIZE_BYTES = 25 * 1024 * 1024; // 25MB total HTTP request
export const MAX_TOTAL_DECODED_IMAGES_BYTES = 20 * 1024 * 1024; // 20MB total decoded image bytes
export const MAX_BASE64_IMAGE_STRING_LENGTH = Math.ceil((MAX_IMAGE_FILE_SIZE_BYTES * 4) / 3) + 64; // ~13.98MB
export const MAX_IMAGE_DIMENSION = 5000; // 5000px max width or height
export const MAX_IMAGE_PIXELS = 16_000_000; // 16 Megapixels max

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const ALLOWED_IMAGE_DOMAINS = [
    'res.cloudinary.com',
    'images.unsplash.com',
    'cayn.ma'
];

const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;
const DATA_URI_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Validates an image URL's hostname against the allowed domain list.
 * Uses exact hostname match OR proper subdomain boundary check.
 */
export function isAllowedImageHostname(hostname: string): boolean {
    const cleanHost = hostname.toLowerCase().trim();
    return ALLOWED_IMAGE_DOMAINS.some(
        (domain) => cleanHost === domain || cleanHost.endsWith('.' + domain)
    );
}

/**
 * Validates whether an image item has a valid structure and permitted storage domain.
 * Requires HTTPS, rejects credentials, verifies hostname boundaries, and validates Data URIs.
 */
export function isValidImageObject(img: any): boolean {
    if (!img || typeof img !== 'object' || typeof img.url !== 'string') return false;
    const urlStr = img.url.trim();
    if (!urlStr) return false;

    // Handle Data URI format
    if (urlStr.startsWith('data:image/')) {
        const match = urlStr.match(DATA_URI_REGEX);
        if (!match) return false;

        const base64Content = match[2];
        if (base64Content.length % 4 !== 0 || base64Content.length > MAX_BASE64_IMAGE_STRING_LENGTH) {
            return false;
        }

        // Validate magic bytes from initial segment
        try {
            const headBuffer = Buffer.from(base64Content.slice(0, 32), 'base64');
            const detectedMime = detectImageMimeFromBuffer(headBuffer);
            return detectedMime !== null;
        } catch {
            return false;
        }
    }

    // Must be a valid URL
    try {
        const parsedUrl = new URL(urlStr);

        // Strict HTTPS enforcement
        if (parsedUrl.protocol !== 'https:') {
            return false;
        }

        // Reject embedded URL credentials (e.g., https://user:pass@evil.com)
        if (parsedUrl.username || parsedUrl.password) {
            return false;
        }

        // Hostname validation against whitelist
        return isAllowedImageHostname(parsedUrl.hostname);
    } catch {
        return false;
    }
}

export const MAX_IMAGE_URL_LENGTH = 2048;

const INTERNAL_HOST_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa'] as const;

function isPrivateOrUnsafeIpv4(ip: string): boolean {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        return true;
    }
    const [a, b, c] = parts;
    if (a === 0) return true; // 0.0.0.0/8 unspecified
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
    return false;
}

function isPrivateOrUnsafeIpv6(ip: string): boolean {
    const clean = ip.toLowerCase().split('%')[0];
    if (clean === '::' || clean === '::1') return true;
    // Reject all-zero expanded forms
    if (/^(0+:){7}0+$/.test(clean) || /^(0+:){7}0*1$/.test(clean)) return true;
    // Reject IPv4-mapped / IPv4-compatible IPv6 (e.g. ::ffff:7f00:1 or ::ffff:127.0.0.1)
    if (clean.includes('::ffff:') || clean.includes(':ffff:')) return true;
    // Reject link-local (fe80::/10 -> fe80..febf), unique-local (fc00::/7 -> fc..fd), multicast (ff00::/8)
    const firstHextet = clean.split(':')[0] || '';
    if (/^fe[89ab][0-9a-f]?$/i.test(firstHextet)) return true;
    if (/^f[cd][0-9a-f]{0,2}$/i.test(firstHextet)) return true;
    if (/^ff[0-9a-f]{0,2}$/i.test(firstHextet)) return true;
    return false;
}

/**
 * Validates an external or CDN image URL (such as agency logo or coverPhoto).
 * Enforces HTTPS, rejects embedded credentials, javascript:/data: schemes,
 * control characters, localhost, internal hostnames, private/loopback/link-local IPs,
 * and excessive length, while allowing legitimate HTTPS hosts including Cloudinary.
 */
export function isValidHttpsImageUrl(value: unknown, maxLength = MAX_IMAGE_URL_LENGTH): value is string {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength) return false;
    if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return false;

    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:') return false;
        if (parsed.username || parsed.password) return false;

        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
        if (!host || host === 'localhost') return false;

        const ipVersion = isIP(host);
        if (ipVersion === 4) {
            return !isPrivateOrUnsafeIpv4(host);
        }
        if (ipVersion === 6) {
            return !isPrivateOrUnsafeIpv6(host);
        }

        if (!host.includes('.')) return false;
        if (INTERNAL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
            return false;
        }

        return true;
    } catch {
        return false;
    }
}

/**
 * Inspect magic bytes of a buffer to detect actual image MIME type.
 * - JPEG: FF D8 FF
 * - PNG: 89 50 4E 47 0D 0A 1A 0A
 * - WEBP: starts with "RIFF" and bytes 8-12 are "WEBP"
 */
export function detectImageMimeFromBuffer(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
    if (!buffer || buffer.length < 3) {
        return null;
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
        return 'image/jpeg';
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4E &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0D &&
        buffer[5] === 0x0A &&
        buffer[6] === 0x1A &&
        buffer[7] === 0x0A
    ) {
        return 'image/png';
    }

    // WEBP: RIFF....WEBP (requires at least 12 bytes)
    if (
        buffer.length >= 12 &&
        buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && // "RIFF"
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50 // "WEBP"
    ) {
        return 'image/webp';
    }

    return null;
}

export interface ImageBufferValidationResult {
    valid: boolean;
    error?: string;
    detectedMime?: 'image/jpeg' | 'image/png' | 'image/webp';
    width?: number;
    height?: number;
}

/**
 * Synchronous magic byte and size validator.
 */
export function validateImageBuffer(
    buffer: Buffer,
    declaredMime?: string | null
): ImageBufferValidationResult {
    if (!buffer || buffer.length === 0) {
        return { valid: false, error: 'Empty image file' };
    }

    if (buffer.length > MAX_IMAGE_FILE_SIZE_BYTES) {
        return { valid: false, error: 'Image file exceeds maximum allowed size of 10MB' };
    }

    const detectedMime = detectImageMimeFromBuffer(buffer);
    if (!detectedMime) {
        return {
            valid: false,
            error: 'Invalid image format: actual file contents do not match an allowed image type (JPEG, PNG, WEBP)'
        };
    }

    if (declaredMime) {
        const normalizedDeclared = declaredMime.toLowerCase().trim();
        const effectiveDeclared = normalizedDeclared === 'image/jpg' ? 'image/jpeg' : normalizedDeclared;
        if (!ALLOWED_IMAGE_MIME_TYPES.includes(effectiveDeclared as any)) {
            return {
                valid: false,
                error: `Unsupported MIME type '${declaredMime}'. Allowed types: JPEG, PNG, WEBP`
            };
        }
        if (effectiveDeclared !== detectedMime) {
            return {
                valid: false,
                error: `MIME type mismatch: declared '${declaredMime}' but file content is '${detectedMime}'`
            };
        }
    }

    return { valid: true, detectedMime };
}

/**
 * Full asynchronous image validation using Sharp:
 * 1. Checks magic bytes and size
 * 2. Checks declared MIME type consistency
 * 3. Fully decodes pixels via Sharp to detect corruption, truncated files, or decompression bombs
 * 4. Enforces strict dimension and pixel count limits (max 5000x5000 / 16MP)
 */
export async function validateImageBufferAsync(
    buffer: Buffer,
    declaredMime?: string | null
): Promise<ImageBufferValidationResult> {
    const basicCheck = validateImageBuffer(buffer, declaredMime);
    if (!basicCheck.valid) {
        return basicCheck;
    }

    try {
        const s = sharp(buffer, {
            failOn: 'error',
            limitInputPixels: MAX_IMAGE_PIXELS
        });

        const meta = await s.metadata();

        if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) {
            return {
                valid: false,
                error: `Unsupported image format '${meta.format}'. Allowed formats: JPEG, PNG, WEBP`
            };
        }

        const width = meta.width || 0;
        const height = meta.height || 0;

        if (width <= 0 || height <= 0) {
            return {
                valid: false,
                error: 'Invalid image dimensions'
            };
        }

        if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || (width * height) > MAX_IMAGE_PIXELS) {
            return {
                valid: false,
                error: `Image dimensions (${width}x${height}) exceed maximum permitted limit (max ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels)`
            };
        }

        // Full pixel decode validation (safely catches truncated streams and corrupted blocks)
        await s.stats();

        return {
            valid: true,
            detectedMime: basicCheck.detectedMime,
            width,
            height
        };
    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes('pixel limit') || errMsg.includes('exceeds')) {
            return {
                valid: false,
                error: 'Image dimensions or pixel count exceed maximum safe limit'
            };
        }
        return {
            valid: false,
            error: 'Corrupted image file: unable to decode image pixels'
        };
    }
}

export type ParsedImagePayload =
    | { valid: true; buffer: Buffer; declaredMime?: string; dataUri?: string }
    | { valid: false; error: string };

/**
 * Safely parses a base64 string, data URI, or File/Blob into a Buffer.
 * - Rejects malformed Base64 characters, improper padding, and invalid lengths before buffer allocation.
 * - Enforces length boundaries prior to decoding.
 */
export async function parseImagePayload(
    raw: unknown
): Promise<ParsedImagePayload> {
    if (!raw) {
        return { valid: false, error: 'Empty image payload' };
    }

    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) {
            return { valid: false, error: 'Empty image payload' };
        }

        let declaredMime: string | undefined;
        let base64Content: string;
        let dataUri: string | undefined;

        if (trimmed.startsWith('data:')) {
            const dataUriMatch = trimmed.match(DATA_URI_REGEX);
            if (!dataUriMatch) {
                return { valid: false, error: 'Malformed or unsupported Data URI format' };
            }
            declaredMime = dataUriMatch[1];
            base64Content = dataUriMatch[2];
            dataUri = trimmed;
        } else {
            // Raw Base64 string
            if (!STRICT_BASE64_REGEX.test(trimmed)) {
                return { valid: false, error: 'Malformed Base64 data: contains invalid characters or padding' };
            }
            base64Content = trimmed;
        }

        // Length validation before memory allocation
        if (base64Content.length > MAX_BASE64_IMAGE_STRING_LENGTH) {
            return { valid: false, error: 'Image file exceeds maximum allowed size of 10MB' };
        }

        if (base64Content.length === 0) {
            return { valid: false, error: 'Empty image data' };
        }

        // Base64 length must be a multiple of 4
        if (base64Content.length % 4 !== 0) {
            return { valid: false, error: 'Malformed Base64 data: length must be a multiple of 4' };
        }

        // Validate padding '=' position
        const firstEquals = base64Content.indexOf('=');
        if (firstEquals !== -1 && firstEquals < base64Content.length - 2) {
            return { valid: false, error: 'Malformed Base64 data: invalid padding placement' };
        }

        try {
            const buffer = Buffer.from(base64Content, 'base64');
            if (buffer.length === 0) {
                return { valid: false, error: 'Empty image file' };
            }
            if (buffer.length > MAX_IMAGE_FILE_SIZE_BYTES) {
                return { valid: false, error: 'Image file exceeds maximum allowed size of 10MB' };
            }
            return { valid: true, buffer, declaredMime, dataUri };
        } catch {
            return { valid: false, error: 'Failed to decode Base64 data' };
        }
    }

    // If File/Blob
    if (raw && typeof (raw as any).arrayBuffer === 'function') {
        const file = raw as File;
        if (file.size === 0) {
            return { valid: false, error: 'Empty image file' };
        }
        if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
            return { valid: false, error: 'Image file exceeds maximum allowed size of 10MB' };
        }
        try {
            const ab = await file.arrayBuffer();
            const buffer = Buffer.from(ab);
            if (buffer.length === 0) {
                return { valid: false, error: 'Empty image file' };
            }
            if (buffer.length > MAX_IMAGE_FILE_SIZE_BYTES) {
                return { valid: false, error: 'Image file exceeds maximum allowed size of 10MB' };
            }
            return { valid: true, buffer, declaredMime: file.type || undefined };
        } catch {
            return { valid: false, error: 'Failed to read image file data' };
        }
    }

    return { valid: false, error: 'Unsupported image payload format' };
}
