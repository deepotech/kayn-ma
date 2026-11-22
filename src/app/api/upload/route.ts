import { NextRequest, NextResponse } from 'next/server';
import cloudinary from '@/lib/cloudinary';
import { verifyAuth } from '@/lib/auth';
import prisma from '@/lib/db';
import {
    MAX_IMAGES_PER_LISTING,
    MAX_TOTAL_REQUEST_SIZE_BYTES,
    MAX_TOTAL_DECODED_IMAGES_BYTES,
    parseImagePayload,
    validateImageBufferAsync
} from '@/lib/listings/image-validation';

export const dynamic = 'force-dynamic';

/**
 * Safely stream-reads the request body up to maxBytes without unbounded buffering.
 * If incoming stream exceeds maxBytes, immediately cancels the reader and returns PAYLOAD_TOO_LARGE.
 */
async function readLimitedRequestBody(
    request: NextRequest,
    maxBytes: number
): Promise<{ success: true; buffer: Buffer } | { success: false; error: 'PAYLOAD_TOO_LARGE' | 'STREAM_ERROR' }> {
    if (!request.body) {
        return { success: true, buffer: Buffer.alloc(0) };
    }

    try {
        const reader = request.body.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
                totalBytes += value.length;
                if (totalBytes > maxBytes) {
                    try { await reader.cancel(); } catch { }
                    return { success: false, error: 'PAYLOAD_TOO_LARGE' };
                }
                chunks.push(value);
            }
        }

        return { success: true, buffer: Buffer.concat(chunks) };
    } catch {
        return { success: false, error: 'STREAM_ERROR' };
    }
}

export async function POST(request: NextRequest) {
    try {
        // 1. Strict Server-Side Authentication Guard
        const authUser = await verifyAuth(request);
        if (!authUser) {
            return NextResponse.json(
                { success: false, error: 'Authentication required. Please sign in to upload images.' },
                { status: 401 }
            );
        }

        if (authUser.isBanned) {
            return NextResponse.json(
                { success: false, error: 'Your account has been suspended' },
                { status: 403 }
            );
        }

        // 2. Early Content-Length Check (preventing oversized payloads before streaming)
        const contentLengthHeader = request.headers.get('content-length');
        if (contentLengthHeader) {
            const contentLength = parseInt(contentLengthHeader, 10);
            if (!isNaN(contentLength) && contentLength > MAX_TOTAL_REQUEST_SIZE_BYTES) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Request payload exceeds maximum allowed size of 25MB',
                        code: 'PAYLOAD_TOO_LARGE'
                    },
                    { status: 413 }
                );
            }
        }

        // 3. Safe Streamed Body Reading with Chunk-Level Size Enforcement
        const bodyReadResult = await readLimitedRequestBody(request, MAX_TOTAL_REQUEST_SIZE_BYTES);
        if (!bodyReadResult.success) {
            if (bodyReadResult.error === 'PAYLOAD_TOO_LARGE') {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Request payload exceeds maximum allowed size of 25MB',
                        code: 'PAYLOAD_TOO_LARGE'
                    },
                    { status: 413 }
                );
            }
            return NextResponse.json(
                { success: false, error: 'Failed to read request payload' },
                { status: 400 }
            );
        }

        const rawBodyBuffer = bodyReadResult.buffer;
        const contentType = request.headers.get('content-type') || '';
        let rawImages: unknown[] = [];
        let listingId: string | undefined;

        if (contentType.includes('multipart/form-data')) {
            let formData: FormData;
            try {
                const dummyResponse = new Response(new Uint8Array(rawBodyBuffer), {
                    headers: { 'content-type': contentType }
                });
                formData = await dummyResponse.formData();
            } catch {
                return NextResponse.json(
                    { success: false, error: 'Malformed multipart form data request' },
                    { status: 400 }
                );
            }

            const listingIdField = formData.get('listingId');
            if (typeof listingIdField === 'string' && listingIdField.trim()) {
                listingId = listingIdField.trim();
            }

            const files = formData.getAll('images');
            if (files.length === 0) {
                const singleFile = formData.get('file') || formData.get('image');
                if (singleFile) files.push(singleFile);
            }
            rawImages = files;
        } else {
            let body: any;
            try {
                const text = rawBodyBuffer.toString('utf-8');
                body = JSON.parse(text);
            } catch {
                return NextResponse.json(
                    { success: false, error: 'Malformed JSON request' },
                    { status: 400 }
                );
            }

            if (!body || typeof body !== 'object') {
                return NextResponse.json(
                    { success: false, error: 'Invalid request body' },
                    { status: 400 }
                );
            }

            if (typeof body.listingId === 'string' && body.listingId.trim()) {
                listingId = body.listingId.trim();
            }

            rawImages = body.images;
        }

        // 4. Ownership Verification (if upload is associated with a listing)
        // Never trust client-supplied user IDs; identity is strictly derived from authUser
        if (listingId) {
            const existingListing = await prisma.listing.findUnique({
                where: { id: listingId }
            });

            if (!existingListing) {
                return NextResponse.json(
                    { success: false, error: 'Listing not found' },
                    { status: 404 }
                );
            }

            const isOwner =
                existingListing.userId === authUser.uid ||
                existingListing.userId === authUser.dbUserId;
            const isAdmin = authUser.role === 'admin';

            if (!isOwner && !isAdmin) {
                return NextResponse.json(
                    { success: false, error: 'Forbidden: You are not authorized to modify this listing' },
                    { status: 403 }
                );
            }
        }

        // 5. Image Count & Array Validation
        if (!rawImages || !Array.isArray(rawImages) || rawImages.length === 0) {
            return NextResponse.json(
                { success: false, error: 'No images provided' },
                { status: 400 }
            );
        }

        if (rawImages.length > MAX_IMAGES_PER_LISTING) {
            return NextResponse.json(
                { success: false, error: `Maximum ${MAX_IMAGES_PER_LISTING} images allowed` },
                { status: 400 }
            );
        }

        // 6. Per-Image Content, MIME, Size, Magic Bytes, and Full Sharp Decode Validation
        const validatedImages: { buffer: Buffer; dataUri?: string; mimeType: string }[] = [];
        let totalDecodedBytes = 0;

        for (let i = 0; i < rawImages.length; i++) {
            const parsed = await parseImagePayload(rawImages[i]);
            if (!parsed.valid) {
                return NextResponse.json(
                    { success: false, error: `Image ${i + 1}: ${parsed.error}` },
                    { status: 400 }
                );
            }

            totalDecodedBytes += parsed.buffer.length;
            if (totalDecodedBytes > MAX_TOTAL_DECODED_IMAGES_BYTES) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Total decoded image data exceeds maximum limit of 20MB',
                        code: 'PAYLOAD_TOO_LARGE'
                    },
                    { status: 413 }
                );
            }

            const validation = await validateImageBufferAsync(parsed.buffer, parsed.declaredMime);
            if (!validation.valid) {
                return NextResponse.json(
                    { success: false, error: `Image ${i + 1}: ${validation.error}` },
                    { status: 400 }
                );
            }

            validatedImages.push({
                buffer: parsed.buffer,
                dataUri: parsed.dataUri,
                mimeType: validation.detectedMime!
            });
        }

        // 7. External Storage Guard: Controlled Check Without Exposing Credentials
        const isCloudinaryConfigured = Boolean(
            process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET
        );

        if (!isCloudinaryConfigured) {
            console.error('[Upload API] External storage (Cloudinary) is not configured');
            return NextResponse.json(
                {
                    success: false,
                    error: 'External image storage service is not configured',
                    code: 'STORAGE_NOT_CONFIGURED'
                },
                { status: 503 }
            );
        }

        // 8. Upload to Cloudinary External Storage
        const uploadPromises = validatedImages.map(async (img, index) => {
            try {
                const uploadSource = img.dataUri || `data:${img.mimeType};base64,${img.buffer.toString('base64')}`;

                const result = await cloudinary.uploader.upload(uploadSource, {
                    folder: 'cayn/listings',
                    transformation: [
                        { width: 1200, height: 900, crop: 'limit' },
                        { quality: 'auto:good' },
                        { fetch_format: 'auto' }
                    ]
                });

                return {
                    url: result.secure_url,
                    publicId: result.public_id,
                    index
                };
            } catch (err: unknown) {
                const errMsg = err instanceof Error ? err.message : String(err);
                console.error(`[Upload API] Storage upload failed for image ${index + 1}:`, errMsg);
                return null;
            }
        });

        const results = await Promise.all(uploadPromises);
        const successfulUploads = results.filter((r): r is NonNullable<typeof r> => r !== null);

        if (successfulUploads.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: 'Failed to upload images to storage provider',
                    code: 'STORAGE_UPLOAD_FAILED'
                },
                { status: 502 }
            );
        }

        successfulUploads.sort((a, b) => a.index - b.index);

        const uploadedImages = successfulUploads.map(r => ({
            url: r.url,
            publicId: r.publicId
        }));

        const isPartial = successfulUploads.length < validatedImages.length;

        return NextResponse.json({
            success: true,
            images: uploadedImages,
            count: uploadedImages.length,
            partial: isPartial,
            totalRequested: validatedImages.length,
            failedCount: validatedImages.length - uploadedImages.length,
            ...(isPartial ? { warning: `${validatedImages.length - uploadedImages.length} image(s) failed to upload` } : {})
        });
    } catch (error: unknown) {
        console.error('[Upload API] Unexpected error:', error instanceof Error ? error.message : error);
        return NextResponse.json(
            { success: false, error: 'An unexpected error occurred during image upload' },
            { status: 500 }
        );
    }
}
