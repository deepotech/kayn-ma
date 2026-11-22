'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/db';
import { verifyAdminRole } from '@/app/actions/admin';
import { getCurrentUser } from '@/lib/server-auth';

// Helper for auth check
async function checkAdminAuth() {
    const user = await getCurrentUser();
    if (!user || !user.uid || !user.email) {
        throw new Error('Unauthorized');
    }
    const { isAdmin } = await verifyAdminRole(user.email);
    if (!isAdmin) {
        throw new Error('Forbidden: Admin access required');
    }
    return user;
}

export async function updateAgencyStatus(id: string, status: 'active' | 'pending' | 'suspended' | 'rejected') {
    try {
        await checkAdminAuth();

        await prisma.business.update({
            where: { id },
            data: { status }
        });

        revalidatePath('/[locale]/admin/agencies');
        revalidatePath('/[locale]/rent-agencies'); // Clear cache for public pages
        return { success: true };
    } catch (error) {
        console.error('Error updating status:', error);
        return { success: false, error: 'Failed to update status' };
    }
}

export async function deleteAgency(id: string) {
    try {
        await checkAdminAuth();

        await prisma.business.delete({
            where: { id }
        });

        revalidatePath('/[locale]/admin/agencies');
        revalidatePath('/[locale]/rent-agencies');
        return { success: true };
    } catch (error) {
        console.error('Error deleting agency:', error);
        return { success: false, error: 'Failed to delete agency' };
    }
}

export async function updateAgency(id: string, data: Partial<any>) {
    try {
        await checkAdminAuth();

        const updateData: any = {};
        if (data.name !== undefined) updateData.name = data.name;
        if (data.slug !== undefined) updateData.slug = data.slug;
        if (data.address !== undefined) updateData.address = data.address;
        if (data.phone !== undefined) updateData.phone = data.phone;
        if (data.website !== undefined) updateData.website = data.website;
        if (data.status !== undefined) updateData.status = data.status;
        if (data.source !== undefined) updateData.source = data.source;
        if (data.photos !== undefined) updateData.photos = data.photos;
        if (data.location?.lat !== undefined) updateData.lat = Number(data.location.lat);
        if (data.location?.lng !== undefined) updateData.lng = Number(data.location.lng);
        if (data.lat !== undefined) updateData.lat = Number(data.lat);
        if (data.lng !== undefined) updateData.lng = Number(data.lng);

        if (data.city) {
            const citySlug = data.city.toLowerCase().trim().replace(/\s+/g, '-');
            const city = await prisma.city.upsert({
                where: { slug: citySlug },
                update: {},
                create: { name: data.city, slug: citySlug }
            });
            updateData.cityId = city.id;
        }

        await prisma.business.update({
            where: { id },
            data: updateData
        });

        revalidatePath('/[locale]/admin/agencies');
        revalidatePath('/[locale]/rent-agencies');
        return { success: true };
    } catch (error) {
        console.error('Error updating agency:', error);
        return { success: false, error: 'Failed to update agency' };
    }
}

export async function createAgency(data: any) {
    try {
        await checkAdminAuth();

        let cityId = data.cityId;
        if (!cityId && data.city) {
            const citySlug = data.city.toLowerCase().trim().replace(/\s+/g, '-');
            const city = await prisma.city.upsert({
                where: { slug: citySlug },
                update: {},
                create: { name: data.city, slug: citySlug }
            });
            cityId = city.id;
        }
        if (!cityId) {
            const defaultCity = await prisma.city.findFirst();
            cityId = defaultCity?.id || '';
        }

        const slug = (data.slug || data.name || `agency-${Date.now()}`)
            .toLowerCase()
            .trim()
            .replace(/\s+/g, '-')
            .replace(/[^\w\-]+/g, '');

        await prisma.business.create({
            data: {
                name: data.name,
                slug,
                cityId,
                address: data.address || '',
                phone: data.phone || null,
                website: data.website || null,
                status: data.status || 'active',
                lat: data.location?.lat ? Number(data.location.lat) : (data.lat ? Number(data.lat) : null),
                lng: data.location?.lng ? Number(data.location.lng) : (data.lng ? Number(data.lng) : null),
                photos: Array.isArray(data.photos) ? data.photos : [],
                source: data.source || 'manual'
            }
        });

        revalidatePath('/[locale]/admin/agencies');
        revalidatePath('/[locale]/rent-agencies');
        return { success: true };
    } catch (error) {
        console.error('Error creating agency:', error);
        return { success: false, error: 'Failed to create agency' };
    }
}
