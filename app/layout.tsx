import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'HomeCare – Haus & Garten im Griff', description: 'Gemeinsamer Wartungs- und Aufgabenplaner für Zuhause.', manifest: '/manifest.json', appleWebApp: { capable: true, statusBarStyle: 'default', title: 'HomeCare' } };
export const viewport: Viewport = { themeColor: '#f6f7f9', width: 'device-width', initialScale: 1 };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="de"><body>{children}</body></html>; }
