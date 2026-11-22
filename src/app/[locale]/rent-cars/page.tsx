import { redirect } from 'next/navigation';

interface Props {
    params: {
        locale: string;
    };
}

export default function RentCarsIndexPage({ params }: Props) {
    const locale = params?.locale || 'fr';
    redirect(`/${locale}/rent-agencies`);
}
