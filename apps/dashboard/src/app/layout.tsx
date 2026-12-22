import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'IAUTI Platform', template: '%s · IAUTI Platform' },
  description: 'Versions in use, update rules and feedback for your apps.',
  robots: { index: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-ground font-sans text-body text-ink">{children}</body>
    </html>
  );
}
