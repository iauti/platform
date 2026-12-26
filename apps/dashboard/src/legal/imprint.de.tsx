import { Fact } from '@/components/legal-todo';
import { COMPANY } from '@/lib/legal';

/** Impressum (§ 5 ECG, § 25 MedienG, § 14 UGB). Same facts as /imprint, from lib/legal. */
export async function ImprintDe() {
  return (
    <>
      <h1>Impressum</h1>
      <p>Angaben zum Anbieter der IAUTI Platform (platform.iautilabs.com).</p>
      <h2>Anbieter</h2>
      <p>
        {COMPANY.name}
        <br />
        Inhaber: {COMPANY.owner}
        <br />
        {COMPANY.address.replace('Austria', 'Österreich')}
      </p>
      <p>
        {COMPANY.brand} ist eine Marke von {COMPANY.name}.
      </p>
      <h2>Kontakt</h2>
      <p>
        E-Mail: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        <br />
        Telefon: <a href={`tel:${COMPANY.phone.replaceAll(' ', '')}`}>{COMPANY.phone}</a>
      </p>
      <h2>Registrierung</h2>
      <ul>
        <li>Rechtsform: Eingetragenes Einzelunternehmen</li>
        <li>Firmenbuch: {COMPANY.register}</li>
        <li>UID-Nummer: <Fact value={COMPANY.vatId} missing="UID-Nummer oder Hinweis auf die Kleinunternehmerregelung" /></li>
        <li>Gewerbe: {COMPANY.trade}</li>
        <li>Gewerbebehörde: {COMPANY.tradeAuthority}</li>
        <li>
          Mitglied der Wirtschaftskammer Österreich (WKO). Anwendbare Vorschriften: Gewerbeordnung, abrufbar unter{' '}
          <a href="https://www.ris.bka.gv.at">ris.bka.gv.at</a>.
        </li>
      </ul>
      <h2>Verantwortlich für den Inhalt</h2>
      <p>{COMPANY.owner}, Anschrift wie oben.</p>
    </>
  );
}
