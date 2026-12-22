import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'AppOps', template: '%s · AppOps' },
  description: 'Versions in use, update rules and feedback for your apps.',
  robots: { index: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans text-sm">{children}</body>
    </html>
  );
}
