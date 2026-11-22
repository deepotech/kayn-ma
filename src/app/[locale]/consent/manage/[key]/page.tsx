'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
    Shield,
    CheckCircle,
    AlertTriangle,
    Eye,
    XCircle,
    ExternalLink,
    Car,
    Clock,
    Loader2
} from 'lucide-react';
import { SellerManagedView } from '@/lib/import/revocation-service';

export default function SellerManagePage() {
    const params = useParams();
    const locale = (params.locale as string) || 'ar';
    const rawKey = params.key as string;
    const isRtl = locale === 'ar';

    const [loading, setLoading] = useState(true);
    const [view, setView] = useState<SellerManagedView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [revoking, setRevoking] = useState(false);
    const [revokeSuccess, setRevokeSuccess] = useState(false);
    const [revokeReason, setRevokeReason] = useState('');

    const fetchDetails = async () => {
        try {
            const res = await fetch(`/api/consent/manage/${rawKey}`);
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to load listing status');
            }
            setView(data.data);
            if (data.data.sellerFacingStatus === 'REVOKED') {
                setRevokeSuccess(true);
            }
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (rawKey) fetchDetails();
    }, [rawKey]);

    const handleRevoke = async () => {
        if (!confirm(isRtl ? 'هل أنت متأكد من رغبتك في سحب الموافقة وحذف الإعلان فوراً؟' : 'Êtes-vous sûr de vouloir retirer votre consentement et masquer l\'annonce immédiatement ?')) {
            return;
        }

        setRevoking(true);
        setError(null);
        try {
            const res = await fetch(`/api/consent/manage/${rawKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason: revokeReason.trim() || undefined })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to revoke consent');
            setRevokeSuccess(true);
            await fetchDetails();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setRevoking(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-white">
                <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
            </div>
        );
    }

    if (error && !view) {
        return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-4">
                    <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto" />
                    <h2 className="text-xl font-bold text-white">
                        {isRtl ? 'جلسة غير موجودة' : 'Session introuvable'}
                    </h2>
                    <p className="text-sm text-zinc-400">{error}</p>
                </div>
            </div>
        );
    }

    const statusBadge = () => {
        if (!view) return null;
        switch (view.sellerFacingStatus) {
            case 'PUBLISHED':
                return <span className="px-3 py-1 bg-emerald-950/80 border border-emerald-500 text-emerald-300 rounded-full text-xs font-bold">{isRtl ? 'منشور ونشط للعموم' : 'Publié et actif'}</span>;
            case 'UNDER_REVIEW':
                return <span className="px-3 py-1 bg-amber-950/80 border border-amber-500 text-amber-300 rounded-full text-xs font-bold">{isRtl ? 'قيد مراجعة المشرف' : 'En cours de modération'}</span>;
            case 'PAUSED':
                return <span className="px-3 py-1 bg-zinc-800 border border-zinc-700 text-zinc-300 rounded-full text-xs font-bold">{isRtl ? 'موقف مؤقتاً' : 'Suspendu temporairement'}</span>;
            case 'REVOKED':
                return <span className="px-3 py-1 bg-red-950/80 border border-red-500 text-red-300 rounded-full text-xs font-bold">{isRtl ? 'تم سحب الموافقة ومحذوف' : 'Consentement révoqué / Supprimé'}</span>;
            default:
                return <span className="px-3 py-1 bg-zinc-800 text-zinc-400 rounded-full text-xs">{view.sellerFacingStatus}</span>;
        }
    };

    return (
        <div className="min-h-screen bg-zinc-950 py-10 px-4 sm:px-6">
            <div className="max-w-xl mx-auto space-y-6">
                {/* Header */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Shield className="w-5 h-5 text-blue-400" />
                            <h1 className="text-lg font-bold text-white">
                                {isRtl ? 'إدارة تفويض إعلان سيارتك' : 'Gestion de mandat de votre véhicule'}
                            </h1>
                        </div>
                        {statusBadge()}
                    </div>

                    {/* Summary */}
                    {view && (
                        <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3 text-sm">
                            <div className="flex justify-between items-center">
                                <span className="font-bold text-white text-base">
                                    {view.brand} {view.model} {view.year}
                                </span>
                                {view.price && (
                                    <span className="font-mono font-bold text-emerald-400 text-sm">
                                        {view.price} DH
                                    </span>
                                )}
                            </div>
                            <div className="flex justify-between text-xs text-zinc-400">
                                <span>{isRtl ? 'المدينة:' : 'Ville :'} {view.city || 'N/A'}</span>
                                <span>{isRtl ? 'رقم الهاتف المعلن:' : 'Tél :'} {view.maskedPhone}</span>
                            </div>

                            {view.isPublished && view.publishedListingId && (
                                <div className="pt-2 border-t border-zinc-800 flex justify-between items-center text-xs">
                                    <span className="text-zinc-400">{isRtl ? 'رابط الإعلان المباشر:' : 'Lien direct :'}</span>
                                    <a
                                        href={`/${locale}/cars/${view.publishedListingId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-blue-400 hover:underline flex items-center gap-1 font-semibold"
                                    >
                                        <span>{isRtl ? 'مشاهدة الإعلان على الموقع' : 'Voir l\'annonce'}</span>
                                        <ExternalLink className="w-3 h-3" />
                                    </a>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Revocation Section */}
                {revokeSuccess ? (
                    <div className="bg-zinc-900 border border-red-800/80 rounded-2xl p-6 text-center space-y-3 shadow-xl">
                        <XCircle className="w-12 h-12 text-red-500 mx-auto" />
                        <h2 className="text-lg font-bold text-white">
                            {isRtl ? 'تم سحب الموافقة وإخفاء الإعلان فوراً' : 'Consentement révoqué et annonce masquée'}
                        </h2>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                            {isRtl
                                ? 'تم حذف إعلانك وإخفاء رقم هاتفك بالكامل من منصة Cayn.ma. لا يمكن للعموم الوصول إليه بعد الآن.'
                                : 'Votre annonce et vos coordonnées ont été immédiatement retirées de la plateforme publique Cayn.ma.'}
                        </p>
                    </div>
                ) : (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-400" />
                            <span>{isRtl ? 'سحب الموافقة وإلغاء الإعلان' : 'Retirer le consentement et supprimer l\'annonce'}</span>
                        </h2>

                        <p className="text-xs text-zinc-400 leading-relaxed">
                            {isRtl
                                ? 'إذا تم بيع السيارة أو لم تعد ترغب في نشرها، يمكنك سحب تفويضك بنقرة واحدة. سيؤدي هذا الإجراء فوراً إلى إخفاء الإعلان ورقم هاتفك من الموقع.'
                                : 'Si le véhicule a été vendu ou si vous ne souhaitez plus le diffuser, retirez votre mandat en un clic. L\'annonce sera immédiatement retirée de Cayn.ma.'}
                        </p>

                        <div>
                            <label className="block text-xs font-medium text-zinc-400 mb-1">
                                {isRtl ? 'سبب الإلغاء (اختياري)' : 'Motif de suppression (Optionnel)'}
                            </label>
                            <input
                                type="text"
                                value={revokeReason}
                                onChange={e => setRevokeReason(e.target.value)}
                                placeholder={isRtl ? 'مثال: تم بيع السيارة بحمد الله' : 'ex: Véhicule vendu'}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                            />
                        </div>

                        <button
                            onClick={handleRevoke}
                            disabled={revoking}
                            className="w-full py-3 px-4 rounded-xl bg-red-950/60 hover:bg-red-900/80 border border-red-800 text-red-200 font-bold text-xs flex items-center justify-center gap-2 transition-all"
                        >
                            {revoking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>{isRtl ? 'سحب الموافقة وحذف الإعلان فوراً' : 'Retirer mon consentement et masquer l\'annonce'}</span>
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
