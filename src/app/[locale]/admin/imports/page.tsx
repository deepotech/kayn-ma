import { requireAdminAccess } from '@/lib/admin-access';
import prisma from '@/lib/db';
import AdminImportInbox from '@/components/admin/AdminImportInbox';
import { isVehicleImportEnabled } from '@/lib/import/feature-guard';

export const dynamic = 'force-dynamic';

export default async function AdminImportsPage({
    params: { locale }
}: {
    params: { locale: string };
}) {
    await requireAdminAccess();

    if (!isVehicleImportEnabled()) {
        const isRtl = locale === 'ar';
        return (
            <div className="p-8 max-w-4xl mx-auto text-center" dir={isRtl ? 'rtl' : 'ltr'}>
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-8 text-amber-200">
                    <h2 className="text-xl font-bold mb-3">
                        {isRtl ? 'ميزة استيراد السيارات معطلة مؤقتاً' : "Module d'importation temporairement désactivé"}
                    </h2>
                    <p className="text-sm text-zinc-300 leading-relaxed">
                        {isRtl
                            ? 'هذه الميزة معطلة مؤقتاً لحين تأكيد وتطبيق ترحيل قاعدة البيانات (Database Migration). كافة وظائف الإعلانات وتصفح السيارات ولوحة الإدارة تعمل بشكل طبيعي ومستقل.'
                            : 'Cette fonctionnalité est temporairement désactivée en attente de la migration de la base de données. Les fonctionnalités principales du site restent pleinement opérationnelles.'}
                    </p>
                </div>
            </div>
        );
    }

    const [items, counts] = await Promise.all([
        prisma.vehicleImport.findMany({
            include: {
                publishedListing: {
                    select: { id: true, title: true, status: true, visibility: true }
                }
            },
            orderBy: { createdAt: 'desc' },
            take: 25
        }),
        prisma.vehicleImport.groupBy({
            by: ['status'],
            _count: true
        })
    ]);

    const statusCounts = counts.reduce((acc, c) => {
        acc[c.status] = c._count;
        return acc;
    }, {} as Record<string, number>);

    return (
        <AdminImportInbox
            initialItems={JSON.parse(JSON.stringify(items))}
            initialCounts={statusCounts}
            locale={locale}
        />
    );
}
