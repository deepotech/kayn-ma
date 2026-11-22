import prisma from '@/lib/db';
import AgencyForm from '@/components/admin/AgencyForm';
import { notFound } from 'next/navigation';

import { requireAdminAccess } from '@/lib/admin-access';

async function getAgency(id: string) {
    await requireAdminAccess();
    try {
        const agency = await prisma.business.findUnique({
            where: { id },
            include: { city: true }
        });
        if (!agency) return null;

        return {
            _id: agency.id,
            id: agency.id,
            name: agency.name,
            slug: agency.slug,
            city: agency.city?.name || '',
            address: agency.address,
            phone: agency.phone,
            website: agency.website,
            status: agency.status,
            location: {
                lat: agency.lat || 0,
                lng: agency.lng || 0
            },
            photos: agency.photos || [],
            source: agency.source
        };
    } catch {
        return null;
    }
}

export default async function EditAgencyPage({
    params: { locale, id }
}: {
    params: { locale: string; id: string }
}) {
    const agency = await getAgency(id);

    if (!agency) {
        notFound();
    }

    // Serialize generic object for client component
    const serializedAgency = JSON.parse(JSON.stringify(agency));

    return (
        <div className="p-6">
            <AgencyForm
                initialData={serializedAgency}
                isEdit={true}
                locale={locale}
            />
        </div>
    );
}
