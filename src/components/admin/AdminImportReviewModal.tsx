'use client';

import { useState } from 'react';
import { carCatalog } from '@/constants/car-brands-models';
import { CITIES } from '@/constants/cities';
import { BODY_TYPES } from '@/constants/data';
import {
    X,
    CheckCircle,
    AlertTriangle,
    Shield,
    Phone,
    Copy,
    Check,
    Send,
    ExternalLink,
    Loader2,
    Calendar,
    Tag,
    MapPin,
    Fuel,
    Gauge
} from 'lucide-react';

interface Props {
    item: any;
    locale: string;
    onClose: () => void;
    onUpdated: () => void;
}

export default function AdminImportReviewModal({ item, locale, onClose, onUpdated }: Props) {
    const isRtl = locale === 'ar';
    const [formData, setFormData] = useState({
        extractedBrand: item.extractedBrand || '',
        extractedModel: item.extractedModel || '',
        extractedYear: item.extractedYear || '',
        extractedPrice: item.extractedPrice || '',
        extractedMileage: item.extractedMileage || '',
        extractedFuelType: item.extractedFuelType || '',
        extractedTransmission: item.extractedTransmission || '',
        extractedBodyType: item.extractedBodyType || '',
        extractedCondition: item.extractedCondition || '',
        extractedCityId: item.extractedCityId || '',
        extractedDescription: item.extractedDescription || item.originalText || '',
        sellerPhone: item.sellerPhone || '',
        adminNotes: item.adminNotes || '',
        status: item.status || 'RECEIVED'
    });

    const [images, setImages] = useState<Array<{ url: string; publicId?: string; selected: boolean }>>(
        (item.uploadedImages as any[]) || []
    );

    const [saving, setSaving] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [actionMsg, setActionMsg] = useState<{ text: string; error?: boolean } | null>(null);
    const [copiedLink, setCopiedLink] = useState(false);
    const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
    const [consentLink, setConsentLink] = useState<string | null>(null);

    const selectedBrandDef = carCatalog.find(
        b => b.slug.toLowerCase() === formData.extractedBrand.toLowerCase() || b.fr.toLowerCase() === formData.extractedBrand.toLowerCase()
    );
    const availableModels = selectedBrandDef ? selectedBrandDef.models : [];

    const handleSave = async (newStatus?: string) => {
        setSaving(true);
        setActionMsg(null);
        try {
            const res = await fetch(`/api/admin/imports/${item.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...formData,
                    uploadedImages: images,
                    status: newStatus || formData.status
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update');
            setActionMsg({ text: isRtl ? 'تم الحفظ بنجاح' : 'Enregistré avec succès' });
            onUpdated();
        } catch (err: any) {
            setActionMsg({ text: err.message, error: true });
        } finally {
            setSaving(false);
        }
    };

    const handlePublish = async () => {
        setPublishing(true);
        setActionMsg(null);
        try {
            // First save any unsaved form edits
            await handleSave('APPROVED');

            const res = await fetch(`/api/admin/imports/${item.id}/publish`, {
                method: 'POST'
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to publish');
            setActionMsg({ text: isRtl ? `تم النشر بنجاح! رقم الإعلان: #${data.listingId}` : `Publié avec succès! ID: #${data.listingId}` });
            onUpdated();
        } catch (err: any) {
            setActionMsg({ text: err.message, error: true });
        } finally {
            setPublishing(false);
        }
    };

    const handleGenerateOtp = async () => {
        try {
            const res = await fetch(`/api/admin/imports/${item.id}/consent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'generate_otp' })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to generate OTP');
            setGeneratedOtp(data.rawOtp);
        } catch (err: any) {
            setActionMsg({ text: err.message, error: true });
        }
    };

    const handleIssueConsentLink = async () => {
        try {
            const res = await fetch(`/api/admin/imports/${item.id}/consent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'issue_link' })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to issue link');
            setConsentLink(data.consentUrl);
            navigator.clipboard.writeText(data.consentUrl);
            setCopiedLink(true);
            setTimeout(() => setCopiedLink(false), 3000);
        } catch (err: any) {
            setActionMsg({ text: err.message, error: true });
        }
    };

    const toggleImage = (idx: number) => {
        setImages(prev => prev.map((img, i) => i === idx ? { ...img, selected: img.selected === false ? true : false } : img));
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
            <div className="relative w-full max-w-5xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-950">
                    <div>
                        <h2 className="text-xl font-bold text-white flex items-center gap-2">
                            <span>{isRtl ? 'مراجعة وتعديل استيراد السيارة' : 'Revue et modération du véhicule importé'}</span>
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-mono bg-zinc-800 text-zinc-300">
                                #{item.id.slice(0, 8)}
                            </span>
                        </h2>
                        {item.groupName && (
                            <p className="text-xs text-zinc-400 mt-0.5">
                                {isRtl ? 'المصدر:' : 'Source:'} {item.groupName}
                            </p>
                        )}
                    </div>
                    <button onClick={onClose} className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* Status Alert Banner */}
                    {actionMsg && (
                        <div className={`p-4 rounded-xl text-sm font-medium flex items-center gap-3 ${
                            actionMsg.error ? 'bg-red-950/60 border border-red-800 text-red-200' : 'bg-emerald-950/60 border border-emerald-800 text-emerald-200'
                        }`}>
                            {actionMsg.error ? <AlertTriangle className="w-5 h-5 shrink-0" /> : <CheckCircle className="w-5 h-5 shrink-0" />}
                            <span>{actionMsg.text}</span>
                        </div>
                    )}

                    {/* Duplicate Warning */}
                    {item.duplicateWarningId && (
                        <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-sm flex items-center gap-3">
                            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                            <div>
                                <span className="font-bold">{isRtl ? 'تنبيه تشابه:' : 'Alerte doublon potentiel:'}</span>{' '}
                                {isRtl ? 'يوجد إعلان منشور سابقاً بنفس رقم الهاتف والموديل.' : 'Une annonce similaire existe déjà avec ce numéro.'}
                                <a href={`/${locale}/cars/${item.duplicateWarningId}`} target="_blank" rel="noopener noreferrer" className="underline ms-2 font-mono">
                                    [#{item.duplicateWarningId.slice(0, 8)}]
                                </a>
                            </div>
                        </div>
                    )}

                    {/* Split View: Original Post vs Extracted Form */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Original Text Column */}
                        <div className="lg:col-span-5 space-y-4">
                            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
                                <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
                                    {isRtl ? 'النص الأصلي من منشور البائع' : 'Texte original soumis par le vendeur'}
                                </h3>
                                <div className="text-sm text-zinc-200 whitespace-pre-wrap font-sans leading-relaxed max-h-60 overflow-y-auto bg-zinc-900/60 p-3 rounded-lg border border-zinc-800/80">
                                    {item.originalText}
                                </div>
                                {item.sourceUrl && (
                                    <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                                        <span>{isRtl ? 'رابط المرجع:' : 'URL référence:'}</span>
                                        <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline flex items-center gap-1">
                                            {isRtl ? 'فتح الرابط' : 'Ouvrir'} <ExternalLink className="w-3 h-3" />
                                        </a>
                                    </div>
                                )}
                            </div>

                            {/* Verification & Consent Box */}
                            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                                <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                                    <Shield className="w-4 h-4 text-emerald-400" />
                                    {isRtl ? 'حالة الموافقة والتحقق من الهاتف' : 'Consentement et vérification téléphone'}
                                </h3>
                                
                                <div className="text-xs space-y-1.5">
                                    <div className="flex justify-between">
                                        <span className="text-zinc-400">{isRtl ? 'حالة الموافقة:' : 'Consentement:'}</span>
                                        <span className={`font-semibold ${item.consentStatus === 'GRANTED' ? 'text-emerald-400' : 'text-amber-400'}`}>
                                            {item.consentStatus}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-zinc-400">{isRtl ? 'الرقم المحقق:' : 'Téléphone vérifié:'}</span>
                                        <span className="font-mono text-zinc-200">
                                            {item.verifiedPhone || (isRtl ? 'غير محقق بعد' : 'Non vérifié')}
                                        </span>
                                    </div>
                                </div>

                                {/* OTP Generator & Sender */}
                                <div className="pt-3 border-t border-zinc-800 space-y-2">
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={handleGenerateOtp}
                                            className="flex-1 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white rounded-lg flex items-center justify-center gap-1.5"
                                        >
                                            <Send className="w-3 h-3" />
                                            {isRtl ? 'توليد كود OTP للواتساب' : 'Générer OTP WhatsApp'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleIssueConsentLink}
                                            className="flex-1 px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5"
                                        >
                                            {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                            {copiedLink ? (isRtl ? 'تم نسخ الرابط!' : 'Lien copié !') : (isRtl ? 'نسخ رابط الموافقة' : 'Copier lien mandat')}
                                        </button>
                                    </div>

                                    {generatedOtp && (
                                        <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/80 text-emerald-300 text-xs">
                                            <span className="font-bold">{isRtl ? 'كود التحقق الخاص بالبائع:' : 'Code OTP pour le vendeur :'}</span>{' '}
                                            <span className="font-mono text-sm font-bold bg-emerald-900/60 px-2 py-0.5 rounded tracking-wider">{generatedOtp}</span>
                                            <p className="text-[11px] text-zinc-400 mt-1">
                                                {isRtl ? 'أرسل هذا الرمز للبائع في محادثة الواتساب ليقوم بإدخاله في رابط الموافقة.' : 'Envoyez ce code au vendeur sur WhatsApp pour valider la détention de la ligne.'}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Extracted Fields Form Column */}
                        <div className="lg:col-span-7 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Brand */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'الماركة *' : 'Marque *'}</label>
                                    <select
                                        value={formData.extractedBrand}
                                        onChange={e => setFormData({ ...formData, extractedBrand: e.target.value, extractedModel: '' })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر الماركة --' : '-- Choisir marque --'}</option>
                                        {carCatalog.map(b => (
                                            <option key={b.slug} value={b.slug}>{b.fr} ({b.ar})</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Model */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'الموديل *' : 'Modèle *'}</label>
                                    <select
                                        value={formData.extractedModel}
                                        onChange={e => setFormData({ ...formData, extractedModel: e.target.value })}
                                        disabled={!availableModels.length}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                                    >
                                        <option value="">{isRtl ? '-- اختر الموديل --' : '-- Choisir modèle --'}</option>
                                        {availableModels.map(m => (
                                            <option key={m.slug} value={m.slug}>{m.fr} ({m.ar})</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Year */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'سنة الصنع *' : 'Année *'}</label>
                                    <input
                                        type="number"
                                        value={formData.extractedYear}
                                        onChange={e => setFormData({ ...formData, extractedYear: e.target.value })}
                                        placeholder="ex: 2020"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 font-mono"
                                    />
                                </div>

                                {/* Price */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'السعر (درهم) *' : 'Prix (MAD) *'}</label>
                                    <input
                                        type="number"
                                        value={formData.extractedPrice}
                                        onChange={e => setFormData({ ...formData, extractedPrice: e.target.value })}
                                        placeholder="ex: 85000"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 font-mono"
                                    />
                                </div>

                                {/* Mileage */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'الكيلومتراج (اختياري)' : 'Kilométrage (Optionnel)'}</label>
                                    <input
                                        type="number"
                                        value={formData.extractedMileage}
                                        onChange={e => setFormData({ ...formData, extractedMileage: e.target.value })}
                                        placeholder="ex: 120000"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 font-mono"
                                    />
                                </div>

                                {/* City */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'المدينة *' : 'Ville *'}</label>
                                    <select
                                        value={formData.extractedCityId}
                                        onChange={e => setFormData({ ...formData, extractedCityId: e.target.value })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر المدينة --' : '-- Choisir ville --'}</option>
                                        {CITIES.map(c => (
                                            <option key={c.slug} value={c.slug}>{c.name.fr} ({c.name.ar})</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Fuel Type */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'نوع الوقود *' : 'Carburant *'}</label>
                                    <select
                                        value={formData.extractedFuelType}
                                        onChange={e => setFormData({ ...formData, extractedFuelType: e.target.value })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر الوقود --' : '-- Choisir carburant --'}</option>
                                        <option value="Diesel">Diesel (مازوت)</option>
                                        <option value="Petrol">Essence (بنزين)</option>
                                        <option value="Hybrid">Hybride (هجين)</option>
                                        <option value="Electric">Electrique (كهرباء)</option>
                                    </select>
                                </div>

                                {/* Transmission */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'ناقل الحركة *' : 'Boîte de vitesses *'}</label>
                                    <select
                                        value={formData.extractedTransmission}
                                        onChange={e => setFormData({ ...formData, extractedTransmission: e.target.value })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر الناقل --' : '-- Choisir boîte --'}</option>
                                        <option value="Manual">Manuelle (يدوي)</option>
                                        <option value="Automatic">Automatique (أوتوماتيك)</option>
                                    </select>
                                </div>

                                {/* Body Type */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'نوع الهيكل *' : 'Carrosserie *'}</label>
                                    <select
                                        value={formData.extractedBodyType}
                                        onChange={e => setFormData({ ...formData, extractedBodyType: e.target.value })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر الهيكل --' : '-- Choisir carrosserie --'}</option>
                                        {BODY_TYPES.map(bt => (
                                            <option key={bt.id} value={bt.id}>{bt.fr} ({bt.ar})</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Condition */}
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">{isRtl ? 'حالة السيارة *' : 'État *'}</label>
                                    <select
                                        value={formData.extractedCondition}
                                        onChange={e => setFormData({ ...formData, extractedCondition: e.target.value })}
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                                    >
                                        <option value="">{isRtl ? '-- اختر الحالة --' : '-- Choisir état --'}</option>
                                        <option value="used">{isRtl ? 'مستعملة (Occasion)' : 'Occasion'}</option>
                                        <option value="new">{isRtl ? 'جديدة (Neuve)' : 'Neuve'}</option>
                                    </select>
                                </div>
                            </div>

                            {/* Description */}
                            <div>
                                <label className="block text-xs font-medium text-zinc-300 mb-1">
                                    {isRtl ? 'وصف الإعلان المعتمد (20 حرفاً على الأقل) *' : 'Description validée (Min 20 caractères) *'}
                                </label>
                                <textarea
                                    rows={3}
                                    value={formData.extractedDescription}
                                    onChange={e => setFormData({ ...formData, extractedDescription: e.target.value })}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-blue-500"
                                />
                            </div>

                            {/* Images Selector */}
                            <div>
                                <label className="block text-xs font-medium text-zinc-300 mb-2">
                                    {isRtl ? 'الصور المرفقة (انقر للاستبعاد أو التضمين) *' : 'Photos attachées (Cliquez pour inclure/exclure) *'}
                                </label>
                                {images.length === 0 ? (
                                    <p className="text-xs text-amber-400 italic">
                                        {isRtl ? 'لا توجد صور مرفوعة بعد. يلزم صورة واحدة على الأقل للنشر.' : 'Aucune photo attachée. Au moins une photo est requise.'}
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
                                        {images.map((img, idx) => (
                                            <div
                                                key={idx}
                                                onClick={() => toggleImage(idx)}
                                                className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer transition-all ${
                                                    img.selected !== false ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-zinc-800 opacity-40 grayscale'
                                                }`}
                                            >
                                                <img src={img.url} alt="" className="w-full h-full object-cover" />
                                                <span className={`absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                                    img.selected !== false ? 'bg-emerald-500 text-black' : 'bg-zinc-800 text-zinc-400'
                                                }`}>
                                                    {img.selected !== false ? '✓' : '✕'}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Buttons */}
                <div className="px-6 py-4 bg-zinc-950 border-t border-zinc-800 flex items-center justify-between">
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => handleSave('REJECTED')}
                            disabled={saving || publishing}
                            className="px-4 py-2 bg-red-950/40 hover:bg-red-900/60 border border-red-800 text-red-200 text-xs font-semibold rounded-lg"
                        >
                            {isRtl ? 'رفض الإعلان' : 'Rejeter'}
                        </button>
                    </div>

                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={() => handleSave()}
                            disabled={saving || publishing}
                            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold rounded-lg flex items-center gap-2"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {isRtl ? 'حفظ التعديلات' : 'Enregistrer'}
                        </button>

                        <button
                            type="button"
                            onClick={handlePublish}
                            disabled={saving || publishing || item.consentStatus !== 'GRANTED' || !item.verifiedPhone}
                            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg flex items-center gap-2 shadow-lg shadow-emerald-950"
                        >
                            {publishing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {isRtl ? 'اعتماد ونشر في Cayn.ma' : 'Valider et publier sur Cayn.ma'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
