import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Inter } from 'next/font/google';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './globals.css';
import { StoreProvider } from '@/app/StoreProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { SocketProvider } from '@/context/SocketContext';
 
const inter = Inter({
    subsets: ['latin'],
    variable: '--font-inter',
});
 
export const metadata: Metadata = {
    title: 'Bright Car Wash Admin',
    description: 'Premium Car Wash Administration Dashboard',
    icons: {
        icon: '/images/logo.png',
    },
    openGraph: {
        title: 'Bright Car Wash Admin',
        description: 'Premium Car Wash Administration Dashboard',
        images: [
            {
                url: '/images/logo.png',
                width: 512,
                height: 512,
                alt: 'Bright Car Wash',
            },
        ],
    },
};
 
export default async function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    // Reading the request makes every page render per request, so Next.js puts this
    // request's CSP nonce (set in src/proxy.ts) on its inline scripts.
    await headers();
    return (
        <html lang='en' className={inter.variable}>
            <body className={inter.className}>
                <StoreProvider>
                    <AuthProvider>
                        <SocketProvider>
                            {children}
                            <ToastContainer
                                position='top-right'
                                autoClose={3000}
                                hideProgressBar={false}
                            />
                        </SocketProvider>
                    </AuthProvider>
                </StoreProvider>
            </body>
        </html>
    );
}
