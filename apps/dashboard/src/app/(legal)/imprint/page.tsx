import type { Metadata } from 'next';
import { Fact } from '@/components/legal-todo';
import { COMPANY } from '@/lib/legal';

export const metadata: Metadata = { title: 'Imprint', robots: { index: true } };

export default function Imprint() {
  return (
    <>
      <h1>Imprint</h1>
      <p>Information about the provider of IAUTI Platform (platform.iautilabs.com).</p>
      <h2>Provider</h2>
      <p>
        {COMPANY.name}
        <br />
        {COMPANY.address}
        <br />
        Represented by {COMPANY.representedBy}
      </p>
      <h2>Contact</h2>
      <p>
        Email: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        <br />
        Phone: <Fact value={COMPANY.phone} missing="phone number for the imprint" />
      </p>
      <h2>Registration</h2>
      <ul>
        <li>ID / fiscal number (IDNO): {COMPANY.idno}</li>
        <li>Register: {COMPANY.register}</li>
        <li>VAT ID: <Fact value={COMPANY.vatId} missing="VAT identification number (needed when prices include VAT)" /></li>
      </ul>
      <h2>Responsible for the content</h2>
      <p>{COMPANY.representedBy}, address as above.</p>
    </>
  );
}
