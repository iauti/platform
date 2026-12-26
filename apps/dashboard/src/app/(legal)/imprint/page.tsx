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
        Owner: {COMPANY.owner}
        <br />
        {COMPANY.address}
      </p>
      <p>
        {COMPANY.brand} is a brand of {COMPANY.name}.
      </p>
      <h2>Contact</h2>
      <p>
        Email: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        <br />
        Phone: <a href={`tel:${COMPANY.phone.replaceAll(' ', '')}`}>{COMPANY.phone}</a>
      </p>
      <h2>Registration</h2>
      <ul>
        <li>Legal form: {COMPANY.legalForm}</li>
        <li>Company register: {COMPANY.register}</li>
        <li>VAT ID (UID): <Fact value={COMPANY.vatId} missing="UID number, or a note that the small-business exemption applies" /></li>
        <li>Trade: {COMPANY.trade}</li>
        <li>Trade authority: {COMPANY.tradeAuthority}</li>
        <li>
          Member of the Austrian Economic Chamber (WKO). Applicable rules: Gewerbeordnung, at <a href="https://www.ris.bka.gv.at">ris.bka.gv.at</a>.
        </li>
      </ul>
      <h2>Responsible for the content</h2>
      <p>{COMPANY.owner}, address as above.</p>
    </>
  );
}
