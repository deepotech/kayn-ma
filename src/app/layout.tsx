import './globals.css';

export const metadata = {
    metadataBase: new URL('https://www.cayn.ma'),
    title: 'Cayn.ma',
    description: 'Marketplace for cars in Morocco',
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return children;
}
