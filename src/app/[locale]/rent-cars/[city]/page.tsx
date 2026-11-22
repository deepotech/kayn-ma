import { notFound, redirect } from 'next/navigation';
import { getSupportedCities } from '@/lib/rent-agencies/getAgenciesByCity';

interface Props {
    params: {
        city: string;
        locale: string;
    };
}

export default function RentCarsCityPage({ params }: Props) {
    const { city, locale } = params;
    const supportedCities = getSupportedCities();

    if (!city || !supportedCities.includes(city.toLowerCase())) {
        notFound();
    }

    redirect(`/${locale}/rent-agencies/${city.toLowerCase()}`);
}
