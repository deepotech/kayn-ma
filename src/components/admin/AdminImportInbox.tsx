'use client';

import { useState } from 'react';
import {
    Plus,
    Search,
    Car,
    Clock,
    CheckCircle2,
    XCircle,
    AlertCircle,
    Eye,
    ExternalLink,
    Filter,
    ShieldAlert,
    Loader2
} from 'lucide-react';
import AdminImportReviewModal from './AdminImportReviewModal';

interface Props {
    initialItems: any[];
    initialCounts: Record<string, number>;
    locale: string;
}

const STATUS_CONFIG: Record<string, { labelAr: string; labelFr: string; color: string }> = {
    ALL: { labelAr: 'الكل', labelFr: 'Tous', color: 'bg-zinc-800 text-zinc-300' },
    RECEIVED: { labelAr: 'مستلم', labelFr: 'Reçu', color: 'bg-blue-900/40 text-blue-300 border-blue-800' },
    PROCESSING: { labelAr: 'قيد المعالجة', labelFr: 'En cours', color: 'bg-purple-900/40 text-purple-300 border-purple-800' },
    AWAITING_CONSENT: { labelAr: 'بانتظار الموافقة', labelFr: 'Attente mandat', color: 'bg-amber-900/40 text-amber-300 border-amber-800' },
    PENDING_REVIEW: { labelAr: 'جاهز للمراجعة', labelFr: 'À réviser', color: 'bg-yellow-900/40 text-yellow-300 border-yellow-800' },
    APPROVED: { labelAr: 'معتمد', labelFr: 'Validé', color: 'bg-emerald-900/40 text-emerald-300 border-emerald-800' },
    PUBLISHED: { labelAr: 'منشور', labelFr: 'Publié', color: 'bg-emerald-600 text-white border-emerald-500' },
    REJECTED: { labelAr: 'مرفوض', labelFr: 'Refusé', color: 'bg-red-900/40 text-red-300 border-red-800' },
    EXPIRED: { labelAr: 'منتهي', labelFr: 'Expiré', color: 'bg-zinc-800 text-zinc-400 border-zinc-700' },
};

export default function AdminImportInbox({ initialItems, initialCounts, locale }: Props) {
    const isRtl = locale === 'ar';
    const [items, setItems] = useState<any[]>(initialItems);
    const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
    const [activeStatus, setActiveStatus] = useState<string>('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(false);
    const [selectedItem, setSelectedItem] = useState<any | null>(null);
    const [showAddModal, setShowAddModal] = useState(false);

    // Manual Creation form
    const [manualForm, setManualForm] = useState({
        originalText: '',
        sourceUrl: '',
        groupName: '',
        sellerPhone: '',
        sellerName: ''
    });
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    const refreshData = async (status = activeStatus, search = searchQuery) => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (status !== 'ALL') params.set('status', status);
            if (search.trim()) params.set('search', search.trim());
            const res = await fetch(`/api/admin/imports?${params.toString()}`);
            const data = await res.json();
            if (data.success) {
                setItems(data.data);
                if (data.counts) setCounts(data.counts);
            }
        } catch (err) {
            console.error('Refresh error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateManual = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreating(true);
        setCreateError(null);
        try {
            const res = await fetch('/api/admin/imports', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(manualForm)
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create');
            setShowAddModal(false);
            setManualForm({ originalText: '', sourceUrl: '', groupName: '', sellerPhone: '', sellerName: '' });
            await refreshData();
            setSelectedItem(data.data); // Open directly in editor
        } catch (err: any) {
            setCreateError(err.message);
        } finally {
            setCreating(false);
        }
    };

    const statusTabs = ['ALL', 'RECEIVED', 'AWAITING_CONSENT', 'PENDING_REVIEW', 'APPROVED', 'PUBLISHED', 'REJECTED', 'EXPIRED'];

    return (
        <div className="space-y-6">
            {/* Header & Add Button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                        <Car className="w-6 h-6 text-blue-500" />
                        <span>{isRtl ? 'واردات سيارات مجموعات فيسبوك' : 'Imports Véhicules Facebook'}</span>
                    </h1>
                    <p className="text-sm text-zinc-400 mt-1">
                        {isRtl
                            ? 'نظام الاستيراد الوسيط لتحويل إعلانات البائعين الأفراد إلى إعلانات معتمدة ومفوضة'
                            : 'Système d\'import hybride pour transformer les annonces de particuliers en annonces certifiées'}
                    </p>
                </div>

                <button
                    onClick={() => setShowAddModal(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold transition-all shadow-lg shadow-blue-950"
                >
                    <Plus className="w-4 h-4" />
                    <span>{isRtl ? 'إضافة إعلان جديد يدوياً' : 'Nouvel import manuel'}</span>
                </button>
            </div>

            {/* Status Filter Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
                {statusTabs.map(s => {
                    const count = s === 'ALL'
                        ? Object.values(counts).reduce((a, b) => a + b, 0)
                        : counts[s] || 0;
                    const cfg = STATUS_CONFIG[s] || STATUS_CONFIG.ALL;
                    const isActive = activeStatus === s;

                    return (
                        <button
                            key={s}
                            onClick={() => {
                                setActiveStatus(s);
                                refreshData(s, searchQuery);
                            }}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex items-center gap-2 ${
                                isActive
                                    ? 'bg-zinc-100 text-zinc-950 font-bold'
                                    : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                            }`}
                        >
                            <span>{isRtl ? cfg.labelAr : cfg.labelFr}</span>
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                                isActive ? 'bg-zinc-300 text-black' : 'bg-zinc-800 text-zinc-400'
                            }`}>
                                {count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Search Input Bar */}
            <div className="relative">
                <Search className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 ${isRtl ? 'right-3.5' : 'left-3.5'}`} />
                <input
                    type="text"
                    value={searchQuery}
                    onChange={e => {
                        setSearchQuery(e.target.value);
                        refreshData(activeStatus, e.target.value);
                    }}
                    placeholder={isRtl ? 'البحث بالنص، رقم الهاتف، الماركة...' : 'Recherche par texte, téléphone, marque...'}
                    className={`w-full bg-zinc-900 border border-zinc-800 rounded-xl py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 ${
                        isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
                    }`}
                />
            </div>

            {/* Table */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left rtl:text-right text-zinc-300">
                        <thead className="text-xs uppercase bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                            <tr>
                                <th className="px-6 py-4">{isRtl ? 'السيارة المستخرجة' : 'Véhicule extrait'}</th>
                                <th className="px-6 py-4">{isRtl ? 'المصدر' : 'Source'}</th>
                                <th className="px-6 py-4">{isRtl ? 'البائع / الهاتف' : 'Vendeur / Tél'}</th>
                                <th className="px-6 py-4">{isRtl ? 'الموافقة' : 'Consentement'}</th>
                                <th className="px-6 py-4">{isRtl ? 'الحالة' : 'Statut'}</th>
                                <th className="px-6 py-4 text-center">{isRtl ? 'إجراءات' : 'Actions'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/60">
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="text-center py-12 text-zinc-500">
                                        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                                        <span>{isRtl ? 'جاري التحميل...' : 'Chargement...'}</span>
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="text-center py-12 text-zinc-500">
                                        <Car className="w-8 h-8 mx-auto mb-2 opacity-40" />
                                        <p>{isRtl ? 'لا توجد واردات تطابق البحث' : 'Aucun import trouvé'}</p>
                                    </td>
                                </tr>
                            ) : (
                                items.map(item => {
                                    const cfg = STATUS_CONFIG[item.status] || STATUS_CONFIG.RECEIVED;
                                    const title = item.extractedBrand && item.extractedModel
                                        ? `${item.extractedBrand} ${item.extractedModel} ${item.extractedYear || ''}`
                                        : (item.originalText.slice(0, 35) + '...');

                                    return (
                                        <tr
                                            key={item.id}
                                            onClick={() => setSelectedItem(item)}
                                            className="hover:bg-zinc-800/40 cursor-pointer transition-colors"
                                        >
                                            <td className="px-6 py-4">
                                                <div className="font-semibold text-white">{title}</div>
                                                <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-2">
                                                    {item.extractedPrice && (
                                                        <span className="font-mono text-emerald-400 font-bold">{item.extractedPrice} DH</span>
                                                    )}
                                                    {item.extractedCityId && <span>• {item.extractedCityId}</span>}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="text-xs text-zinc-300 font-medium">{item.groupName || 'Facebook Group'}</div>
                                                {item.sourceUrl && (
                                                    <a
                                                        href={item.sourceUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={e => e.stopPropagation()}
                                                        className="text-[11px] text-blue-400 hover:underline flex items-center gap-1 mt-0.5"
                                                    >
                                                        {isRtl ? 'الرابط المرجعي' : 'Lien source'} <ExternalLink className="w-2.5 h-2.5" />
                                                    </a>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="text-xs font-mono text-zinc-200">{item.sellerPhone || 'N/A'}</div>
                                                <div className="text-[11px] text-zinc-500">{item.sellerName || (isRtl ? 'بائع فردي' : 'Particulier')}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                                                    item.consentStatus === 'GRANTED'
                                                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                                        : item.consentStatus === 'REVOKED'
                                                        ? 'bg-red-950 text-red-400 border border-red-800'
                                                        : 'bg-zinc-800 text-zinc-400'
                                                }`}>
                                                    {item.consentStatus}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color}`}>
                                                    {isRtl ? cfg.labelAr : cfg.labelFr}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                <button
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        setSelectedItem(item);
                                                    }}
                                                    className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white"
                                                    title={isRtl ? 'مراجعة وتعديل' : 'Réviser'}
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal: Add Manual Import */}
            {showAddModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
                    <div className="w-full max-w-xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-6">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-white">
                                {isRtl ? 'إضافة استيراد جديد من فيسبوك' : 'Nouvel import manuel Facebook'}
                            </h3>
                            <button onClick={() => setShowAddModal(false)} className="text-zinc-400 hover:text-white">
                                <XCircle className="w-5 h-5" />
                            </button>
                        </div>

                        {createError && (
                            <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-xs">
                                {createError}
                            </div>
                        )}

                        <form onSubmit={handleCreateManual} className="space-y-4">
                            <div>
                                <label className="block text-xs font-medium text-zinc-300 mb-1">
                                    {isRtl ? 'نص منشور البائع الكامل *' : 'Texte complet de l\'annonce du vendeur *'}
                                </label>
                                <textarea
                                    required
                                    rows={5}
                                    value={manualForm.originalText}
                                    onChange={e => setManualForm({ ...manualForm, originalText: e.target.value })}
                                    placeholder={isRtl ? 'الصق نص المنشور كاملاً هنا...' : 'Collez le texte complet ici...'}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-blue-500"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                                        {isRtl ? 'رابط المنشور (مرجعي فقط)' : 'URL du post (référence seule)'}
                                    </label>
                                    <input
                                        type="url"
                                        value={manualForm.sourceUrl}
                                        onChange={e => setManualForm({ ...manualForm, sourceUrl: e.target.value })}
                                        placeholder="https://facebook.com/groups/..."
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                                        {isRtl ? 'اسم المجموعة' : 'Nom du groupe'}
                                    </label>
                                    <input
                                        type="text"
                                        value={manualForm.groupName}
                                        onChange={e => setManualForm({ ...manualForm, groupName: e.target.value })}
                                        placeholder="ex: Souk Auto Marrakech"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                                        {isRtl ? 'رقم هاتف البائع' : 'Téléphone vendeur'}
                                    </label>
                                    <input
                                        type="tel"
                                        value={manualForm.sellerPhone}
                                        onChange={e => setManualForm({ ...manualForm, sellerPhone: e.target.value })}
                                        placeholder="06XXXXXXXX"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                                        {isRtl ? 'اسم البائع' : 'Nom vendeur'}
                                    </label>
                                    <input
                                        type="text"
                                        value={manualForm.sellerName}
                                        onChange={e => setManualForm({ ...manualForm, sellerName: e.target.value })}
                                        placeholder="ex: Ahmed"
                                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>

                            <div className="pt-2 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAddModal(false)}
                                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white rounded-lg"
                                >
                                    {isRtl ? 'إلغاء' : 'Annuler'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={creating}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white rounded-lg flex items-center gap-2"
                                >
                                    {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    {isRtl ? 'استخراج وحفظ' : 'Extraire et enregistrer'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Review & Moderate Single Import */}
            {selectedItem && (
                <AdminImportReviewModal
                    item={selectedItem}
                    locale={locale}
                    onClose={() => setSelectedItem(null)}
                    onUpdated={() => {
                        setSelectedItem(null);
                        refreshData();
                    }}
                />
            )}
        </div>
    );
}
