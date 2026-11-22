import { generateOtpForImport, verifyOtpForImport } from './consent-service';

export interface OtpProvider {
    name: string;
    requestVerification(importId: string, phone: string): Promise<{ success: boolean; rawOtp?: string; error?: string }>;
    confirmVerification(importId: string, submittedCode: string): Promise<{ success: boolean; error?: string }>;
}

/**
 * Baseline Provider: Direct WhatsApp Handshake Verification ($0 cost)
 * Server generates secure HMAC OTP; Admin delivers it in verified WhatsApp thread.
 */
export class DirectWhatsAppHandshakeProvider implements OtpProvider {
    name = 'DIRECT_WHATSAPP_HANDSHAKE';

    async requestVerification(importId: string, _phone: string) {
        try {
            const { rawOtp } = await generateOtpForImport(importId);
            return { success: true, rawOtp };
        } catch (err: any) {
            return { success: false, error: err?.message || 'Failed to generate verification code' };
        }
    }

    async confirmVerification(importId: string, submittedCode: string) {
        return await verifyOtpForImport(importId, submittedCode);
    }
}

let activeProvider: OtpProvider = new DirectWhatsAppHandshakeProvider();

export function getActiveOtpProvider(): OtpProvider {
    return activeProvider;
}

export function setActiveOtpProvider(provider: OtpProvider): void {
    activeProvider = provider;
}
