'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    Car,
    ShieldCheck,
    CheckCircle,
    AlertCircle,
    Phone,
    Lock,
    Key,
    Copy,
    Check,
    Loader2,
    Calendar,
    Tag,
    MapPin,
    ArrowRight
} from 'lucide-react';
import { PublicConsentPayload } from '@/lib/import/types';

export default function SellerConsentPage() {
    const params = useParams();
    const router = useRouter();
    const locale = (params.locale as string) || 'ar';
    const rawToken = params.token as string;
    const isRtl = locale === 'ar';

    const [loading, setLoading] = useState(true);
    const [payload, setPayload] = useState<PublicConsentPayload | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Form inputs
    const [otpCode, setOtpCode] = useState('');
    const [verifyingOtp, setVerifyingOtp] = useState(false);
    const [otpVerified, setOtpVerified] = useState(false);
    const [otpError, setOtpError] = useState<string | null>(null);

    const [permListing, setPermListing] = useState(false);
    const [permImages, setPermImages] = useState(false);
    const [permPhone, setPermPhone] = useState(false);
    const [permWhatsapp, setPermWhatsapp] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [grantSuccess, setGrantSuccess] = useState<{ revocationKey: string; manageUrl: string } | null>(null);
    const [copiedKey, setCopiedKey] = useState(false);

    useEffect(() => {
        async function fetchDetails() {
            try {
                const res = await fetch(`/api/consent/${rawToken}`);
                const data = await res.json();
                if (!res.ok || !data.success) {
                    throw new Error(data.error || 'Failed to load consent details');
                }
                setPayload(data.data);
                if (data.data.phoneVerified) {
                    setOtpVerified(true);
                }
            } catch (err: any) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        }
        if (rawToken) fetchDetails();
    }, [rawToken]);

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setVerifyingOtp(true);
        setOtpError(null);
        try {
            const res = await fetch(`/api/consent/${rawToken}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify_otp', otp: otpCode })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Invalid code');
            setOtpVerified(true);
        } catch (err: any) {
            setOtpError(err.message);
        } finally {
            setVerifyingOtp(false);
        }
    };

    const handleGrantConsent = async () => {
        if (!permListing || !permImages) return;
        setSubmitting(true);
        setError(null);
        try {
            const res = await fetch(`/api/consent/${rawToken}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'grant_consent',
                    permittedListingUsage: Boolean(permListing),
                    permittedImageUsage: Boolean(permImages),
                    permittedPhoneDisplay: Boolean(permPhone),
                    permittedWhatsappContact: Boolean(permWhatsapp),
                    otp: otpVerified ? undefined : otpCode
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to record consent');
            setGrantSuccess({ revocationKey: data.revocationKey, manageUrl: data.manageUrl });
        } catch (err: any) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    const copyManageLink = () => {
        if (!grantSuccess) return;
        navigator.clipboard.writeText(grantSuccess.manageUrl);
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 3000);
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-white">
                <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
            </div>
        );
    }

    if (error && !payload) {
        return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-4">
                    <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
                    <h2 className="text-xl font-bold text-white">
                        {isRtl ? 'رابط غير صالح أو منتهي' : 'Lien invalide ou expiré'}
                    </h2>
                    <p className="text-sm text-zinc-400">{error}</p>
                    <a href={`/${locale}`} className="inline-block px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold rounded-lg">
                        {isRtl ? 'الرجوع للموقع الرئيسي' : 'Retour à l\'accueil'}
                    </a>
                </div>
            </div>
        );
    }

    if (grantSuccess) {
        return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
                <div className="max-w-lg w-full bg-zinc-900 border border-emerald-800/80 rounded-2xl p-8 space-y-6 text-center shadow-2xl">
                    <div className="w-16 h-16 rounded-full bg-emerald-950 border border-emerald-500/50 flex items-center justify-center mx-auto text-emerald-400">
                        <CheckCircle className="w-8 h-8" />
                    </div>

                    <h2 className="text-2xl font-bold text-white">
                        {isRtl ? 'تم تسجيل موافقتك وتفويضك بنجاح!' : 'Votre mandat a été validé avec succès !'}
                    </h2>

                    <p className="text-sm text-zinc-300 leading-relaxed">
                        {isRtl
                            ? 'سيقوم فريق إدارة Cayn.ma بمراجعة ونشر إعلان سيارتك في أقرب وقت. شكراً لثقتكم.'
                            : 'L\'équipe de modération Cayn.ma va finaliser et publier votre annonce très prochainement.'}
                    </p>

                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-start space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                            <Key className="w-4 h-4" />
                            <span>{isRtl ? 'رابط إدارة الإعلان الدائم (هام جداً):' : 'Lien permanent de gestion (Important) :'}</span>
                        </div>
                        <p className="text-xs text-zinc-400">
                            {isRtl
                                ? 'احفظ هذا الرابط الخاص؛ يمكنك من خلاله في أي وقت سحب موافقتك وحذف الإعلان فوراً وبشكل دائم حتى بعد انتهاء صلاحية هذا الرابط الأولي.'
                                : 'Conservez ce lien pour retirer votre consentement ou masquer votre annonce à tout moment dans le futur.'}
                        </p>
                        <div className="flex items-center gap-2 pt-2">
                            <input
                                readOnly
                                value={grantSuccess.manageUrl}
                                className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-200 font-mono select-all"
                            />
                            <button
                                onClick={copyManageLink}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                            >
                                {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                {copiedKey ? (isRtl ? 'تم النسخ!' : 'Copié !') : (isRtl ? 'نسخ' : 'Copier')}
                            </button>
                        </div>
                    </div>

                    <a
                        href={grantSuccess.manageUrl}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400 hover:underline"
                    >
                        <span>{isRtl ? 'الانتقال إلى لوحة إدارة الإعلان' : 'Accéder à la page de gestion'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-zinc-950 py-10 px-4 sm:px-6">
            <div className="max-w-2xl mx-auto space-y-8">
                {/* Header */}
                <div className="text-center space-y-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-950/60 border border-blue-800 text-blue-400 text-xs font-medium">
                        <ShieldCheck className="w-4 h-4" />
                        <span>{isRtl ? 'منصة Cayn.ma الرسمية' : 'Plateforme officielle Cayn.ma'}</span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                        {isRtl ? 'تفويض وموافقة نشر إعلان سيارتك' : 'Mandat de publication de votre véhicule'}
                    </h1>
                    <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                        {isRtl
                            ? 'يرجى مراجعة تفاصيل سيارتك بدقة وتأكيد موافقتك الصريحة على النشر لضمان حماية بياناتك وفق القانون المغربي 09-08.'
                            : 'Veuillez vérifier les informations de votre véhicule et confirmer vos consentements explicites avant diffusion publique.'}
                    </p>
                </div>

                {/* Vehicle Details Card */}
                {payload && (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
                        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                            <h2 className="text-lg font-bold text-white flex items-center gap-2">
                                <Car className="w-5 h-5 text-blue-400" />
                                <span>{payload.brand} {payload.model} {payload.year}</span>
                            </h2>
                            {payload.price && (
                                <span className="text-base font-bold text-emerald-400 font-mono">
                                    {payload.price} DH
                                </span>
                            )}
                        </div>

                        {/* Specs Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                            {payload.city && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'المدينة' : 'Ville'}</span>
                                    <span className="text-zinc-200 font-semibold">{payload.city}</span>
                                </div>
                            )}
                            {payload.fuelType && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'الوقود' : 'Carburant'}</span>
                                    <span className="text-zinc-200 font-semibold">{payload.fuelType}</span>
                                </div>
                            )}
                            {payload.transmission && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'ناقل الحركة' : 'Boîte'}</span>
                                    <span className="text-zinc-200 font-semibold">{payload.transmission}</span>
                                </div>
                            )}
                            {payload.mileage && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'الكيلومتراج' : 'Kilométrage'}</span>
                                    <span className="text-zinc-200 font-mono">{payload.mileage} km</span>
                                </div>
                            )}
                            {payload.condition && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'الحالة' : 'État'}</span>
                                    <span className="text-zinc-200 font-semibold">{payload.condition}</span>
                                </div>
                            )}
                            <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                <span className="text-zinc-500 block mb-0.5">{isRtl ? 'رقم الهاتف' : 'Tél vérifié'}</span>
                                <span className="text-zinc-200 font-mono">{payload.maskedPhone}</span>
                            </div>
                            {payload.maskedWhatsapp && (
                                <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
                                    <span className="text-zinc-500 block mb-0.5">{isRtl ? 'رقم الواتساب' : 'WhatsApp'}</span>
                                    <span className="text-zinc-200 font-mono">{payload.maskedWhatsapp}</span>
                                </div>
                            )}
                        </div>

                        {/* Public Description */}
                        {payload.description && (
                            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80 space-y-1">
                                <span className="text-zinc-400 block text-xs font-semibold">
                                    {isRtl ? 'وصف الإعلان المعتمد للنشر (بدون أي أرقام أو بيانات اتصال):' : 'Description publique de l\'annonce (exempte de tout contact privé) :'}
                                </span>
                                <p className="text-xs text-zinc-300 whitespace-pre-line leading-relaxed">
                                    {payload.description}
                                </p>
                            </div>
                        )}

                        {/* Photos */}
                        {payload.images && payload.images.filter(img => img && (img as any).selected !== false).length > 0 && (
                            <div>
                                <span className="text-xs font-medium text-zinc-400 block mb-2">
                                    {isRtl ? 'الصور المعروضة للنشر:' : 'Photos autorisées à être diffusées :'}
                                </span>
                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                                    {payload.images.filter(img => img && (img as any).selected !== false).map((img, idx) => (
                                        <div key={idx} className="aspect-square rounded-lg overflow-hidden border border-zinc-800">
                                            <img src={img.url} alt="" className="w-full h-full object-cover" />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Step 1: Phone Verification */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">1</span>
                            <h3 className="text-sm font-bold text-white">
                                {isRtl ? 'تأكيد ملكية رقم الهاتف' : 'Vérification de la détention du numéro'}
                            </h3>
                        </div>
                        {otpVerified && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-800 px-2.5 py-0.5 rounded-full">
                                <CheckCircle className="w-3.5 h-3.5" />
                                {isRtl ? 'محقق' : 'Vérifié'}
                            </span>
                        )}
                    </div>

                    {!otpVerified ? (
                        <form onSubmit={handleVerifyOtp} className="space-y-3">
                            <p className="text-xs text-zinc-400">
                                {isRtl
                                    ? 'أدخل رمز التحقق (OTP) المكون من 6 أرقام والمتوصل به في محادثتك مع فريق Cayn.ma عبر الواتساب لتأكيد ملكيتك لهذا الرقم:'
                                    : 'Saisissez le code de vérification à 6 chiffres reçu sur votre WhatsApp pour confirmer que vous êtes bien le propriétaire de cette ligne :'}
                            </p>
                            {otpError && (
                                <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-xs">
                                    {otpError}
                                </div>
                            )}
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    required
                                    maxLength={6}
                                    value={otpCode}
                                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                                    placeholder="123456"
                                    className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-center text-lg font-mono tracking-widest text-white focus:outline-none focus:border-blue-500"
                                />
                                <button
                                    type="submit"
                                    disabled={verifyingOtp || otpCode.length < 6}
                                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center gap-2"
                                >
                                    {verifyingOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    {isRtl ? 'تأكيد الرمز' : 'Valider'}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <p className="text-xs text-emerald-400">
                            {isRtl ? 'تم التحقق من حيازة رقم الهاتف بنجاح.' : 'La détention du numéro a été confirmée avec succès.'}
                        </p>
                    )}
                </div>

                {/* Step 2: Granular Consent Checkboxes */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
                    <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">2</span>
                        <h3 className="text-sm font-bold text-white">
                            {isRtl ? 'الموافقات الصريحة المنفصلة' : 'Consentements explicites distincts'}
                        </h3>
                    </div>

                    <div className="space-y-3 pt-2 text-xs">
                        <label className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors">
                            <input
                                type="checkbox"
                                checked={permListing}
                                onChange={e => setPermListing(e.target.checked)}
                                className="mt-0.5 rounded border-zinc-700 text-blue-600 focus:ring-0"
                            />
                            <span className="text-zinc-200">
                                <strong className="text-white block mb-0.5">
                                    {isRtl ? '1. نشر تفاصيل الإعلان' : '1. Publication de l\'annonce'}
                                </strong>
                                {isRtl
                                    ? 'أوافق صراحة على نشر مواصفات وتفاصيل سيارتي وسعرها المعلن على منصة Cayn.ma للعموم.'
                                    : 'J\'autorise expressément la publication des caractéristiques et du prix de mon véhicule sur Cayn.ma.'}
                            </span>
                        </label>

                        <label className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors">
                            <input
                                type="checkbox"
                                checked={permImages}
                                onChange={e => setPermImages(e.target.checked)}
                                className="mt-0.5 rounded border-zinc-700 text-blue-600 focus:ring-0"
                            />
                            <span className="text-zinc-200">
                                <strong className="text-white block mb-0.5">
                                    {isRtl ? '2. نشر صور السيارة' : '2. Affichage des photos'}
                                </strong>
                                {isRtl
                                    ? 'أوافق صراحة على استخدام ونشر صور سيارتي المرفقة والمعروضة أعلاه ضمن الإعلان.'
                                    : 'J\'autorise expressément l\'utilisation et la publication des photos jointes de mon véhicule.'}
                            </span>
                        </label>

                        <label className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors">
                            <input
                                type="checkbox"
                                checked={permPhone}
                                onChange={e => setPermPhone(e.target.checked)}
                                className="mt-0.5 rounded border-zinc-700 text-blue-600 focus:ring-0"
                            />
                            <span className="text-zinc-200">
                                <strong className="text-white block mb-0.5">
                                    {isRtl ? '3. عرض رقم الهاتف للاتصال المباشر (اختياري)' : '3. Affichage public du numéro d\'appel (Optionnel)'}
                                </strong>
                                {isRtl
                                    ? `أوافق على إظهار رقم هاتفي (${payload?.maskedPhone || 'الهاتف المعتمد'}) للمشترين للاتصال بي هاتفياً.`
                                    : `J'autorise l'affichage de mon numéro de téléphone (${payload?.maskedPhone || 'numéro vérifié'}) pour les appels directs des acheteurs.`}
                            </span>
                        </label>

                        <label className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors">
                            <input
                                type="checkbox"
                                checked={permWhatsapp}
                                onChange={e => setPermWhatsapp(e.target.checked)}
                                className="mt-0.5 rounded border-zinc-700 text-blue-600 focus:ring-0"
                            />
                            <span className="text-zinc-200">
                                <strong className="text-white block mb-0.5">
                                    {isRtl ? '4. السماح بالتواصل عبر واتساب (اختياري)' : '4. Autoriser le contact via WhatsApp (Optionnel)'}
                                </strong>
                                {isRtl
                                    ? `أوافق على استقبال استفسارات المشترين عبر تطبيق واتساب (${payload?.maskedWhatsapp || payload?.maskedPhone || 'واتساب المعتمد'}).`
                                    : `J'autorise les acheteurs à me contacter via WhatsApp (${payload?.maskedWhatsapp || payload?.maskedPhone || 'WhatsApp vérifié'}).`}
                            </span>
                        </label>
                    </div>
                </div>

                {/* Submit Button */}
                <button
                    onClick={handleGrantConsent}
                    disabled={submitting || !otpVerified || !permListing || !permImages}
                    className="w-full py-3.5 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm shadow-xl shadow-emerald-950/50 flex items-center justify-center gap-2 transition-all"
                >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isRtl ? 'تأكيد الموافقة وتفويض النشر على Cayn.ma' : 'Valider le mandat et autoriser la publication'}</span>
                </button>
            </div>
        </div>
    );
}
