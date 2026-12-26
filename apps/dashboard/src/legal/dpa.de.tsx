import { TranslationNote, Updated } from './parts';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/legal';

/** German translation of /dpa. Keep both in step: same sections, same facts. */
export async function DpaDe() {
  return (
    <>
      <h1>Auftragsverarbeitungsvertrag</h1>
      <Updated />
      <TranslationNote page="/dpa" />
      <p>
        Dieser Vertrag (Art. 28 DSGVO) ist Teil der <Link href="/terms">AGB</Link> zwischen Ihnen, dem Kunden („Verantwortlicher“), und{' '}
        {COMPANY.name}, {COMPANY.address.replace('Austria', 'Österreich')} („Auftragsverarbeiter“, „wir“). Sie akzeptieren ihn mit den AGB;
        eine gesonderte Unterschrift ist nicht nötig. Wenn Sie ein gegengezeichnetes Exemplar möchten, schreiben Sie an{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>

      <h2>1. Gegenstand, Dauer, Art und Zweck</h2>
      <p>
        Wir verarbeiten personenbezogene Daten über die Nutzer Ihrer Apps nur, um Ihnen IAUTI Platform bereitzustellen: um Update-Regeln
        auszuwerten, Installationen pro Version zu zählen, Feedback und Antworten zu empfangen und anzuzeigen und Update-Erinnerungen per Push
        zu senden. Der Vertrag gilt, solange Sie die Plattform nutzen.
      </p>

      <h2>2. Daten und betroffene Personen</h2>
      <ul>
        <li>Personen: Nutzer Ihrer Apps, die unser SDK verwenden, und Personen, die darüber Feedback schreiben.</li>
        <li>
          Daten: eine zufällige Installations-ID, Plattform, App- und OS-Version, Build, Sprache, Region, Installationsquelle, Sitzungen,
          Update-Ergebnis, erstes und letztes Auftreten; falls Ihre App sie setzt, eine Nutzer-ID, Merkmale und ein Push-Token mit seinem
          Typ; Feedback-Text, Geräte- und App-Kontext, eine E-Mail-Adresse, falls der Nutzer eine angibt, Antworten und Screenshots.
        </li>
        <li>Besondere Kategorien von Daten (Art. 9 DSGVO) sind nicht vorgesehen. Senden Sie keine.</li>
      </ul>

      <h2>3. Ihre Weisungen</h2>
      <p>
        Wir verarbeiten die Daten nur auf Ihre dokumentierten Weisungen: diese AGB, Ihre SDK-Konfiguration und Ihre Aktionen im Dashboard (zum
        Beispiel eine Erinnerung senden oder ein Projekt löschen). Halten wir eine Weisung für datenschutzwidrig, sagen wir es Ihnen.
        Verpflichtet uns das Gesetz zu einer anderen Verarbeitung, informieren wir Sie vorher, außer das Gesetz verbietet es.
      </p>

      <h2>4. Vertraulichkeit und Sicherheit</h2>
      <ul>
        <li>Alle, die Zugriff auf die Daten haben, sind zur Vertraulichkeit verpflichtet.</li>
        <li>
          Maßnahmen (Art. 32 DSGVO): Verschlüsselung bei der Übertragung (TLS) und im Ruhezustand durch unsere Hosting-Anbieter, zeilenbasierte
          Zugriffsregeln in der Datenbank, sodass Mitglieder nur ihre Projekte sehen, Anmeldung per E-Mail-Code oder -Link, Schlüssel von
          Push-Anbietern verschlüsselt mit einem außerhalb der Datenbank gehaltenen Schlüssel, Einladungslinks nur als Hash gespeichert,
          Server-Protokolle ohne Feedback-Texte, E-Mail-Adressen, Push-Tokens oder Schlüssel, und Zugriff auf die Produktion nur durch den
          Inhaber.
        </li>
      </ul>

      <h2>5. Unterauftragsverarbeiter</h2>
      <p>
        Sie erlauben uns, die in der <Link href="/privacy">Datenschutzerklärung</Link> (§ 3) genannten Unterauftragsverarbeiter einzusetzen:
        Supabase (EU, Frankfurt), Vercel (EU, Frankfurt), Brevo (EU) und, für die Push-Zustellung durch IAUTI Cloud, Apple, Google (Firebase)
        und Expo. Wir verpflichten sie zu denselben Datenschutzpflichten. Wir informieren Kontoinhaber mindestens 30 Tage vorher per E-Mail,
        bevor wir einen hinzufügen oder ersetzen; Sie können aus einem wichtigen datenschutzrechtlichen Grund widersprechen, und können wir das
        nicht lösen, können Sie den Vertrag beenden. Übermittlungen außerhalb der EU stützen sich auf das EU-US Data Privacy Framework oder die
        EU-Standardvertragsklauseln.
      </p>

      <h2>6. Unterstützung</h2>
      <ul>
        <li>
          Wir helfen Ihnen, Anfragen betroffener Personen zu beantworten (Auskunft, Löschung usw.): Sie können deren Daten im Dashboard finden,
          exportieren und löschen, und wo das nicht reicht, helfen wir per E-Mail.
        </li>
        <li>Wir unterstützen Sie bei Sicherheit, Meldungen von Verletzungen, Folgenabschätzungen und Konsultationen (Art. 32–36 DSGVO), soweit wir können.</li>
        <li>Wir informieren Sie unverzüglich, spätestens binnen 48 Stunden, wenn wir von einer Verletzung des Schutzes Ihrer personenbezogenen Daten erfahren.</li>
      </ul>

      <h2>7. Ende des Vertrags</h2>
      <p>
        Löschen Sie ein Projekt oder Ihr Konto, löschen wir dessen Daten binnen 30 Tagen, außer das Gesetz verlangt die Aufbewahrung. Daten,
        die älter sind als die Aufbewahrungsfristen der Datenschutzerklärung (§ 4), werden von selbst gelöscht.
      </p>

      <h2>8. Kontrollen</h2>
      <p>
        Wir stellen Ihnen die Informationen bereit, die zum Nachweis dieser Pflichten nötig sind. Sie dürfen uns nach angemessener Vorankündigung
        prüfen oder durch einen zur Vertraulichkeit verpflichteten Prüfer prüfen lassen, höchstens einmal pro Jahr, außer es gab eine
        Verletzung; die Kosten tragen Sie.
      </p>

      <h2>9. Rangfolge</h2>
      <p>Für die Verarbeitung personenbezogener Daten geht dieser Vertrag den AGB vor, wo sie voneinander abweichen.</p>
    </>
  );
}
