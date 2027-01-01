import { TranslationNote, Updated, foundingLockDate, planPrices } from './parts';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/legal';

/** German translation of /terms. Keep both in step: same sections, same facts. */
export async function TermsDe() {
  const { indie, pro, studio } = await planPrices();
  const lockUntil = await foundingLockDate();
  return (
    <>
      <h1>Allgemeine Geschäftsbedingungen</h1>
      <Updated />
      <TranslationNote page="/terms" />
      <p>
        Diese Bedingungen sind die Vereinbarung zwischen Ihnen und {COMPANY.name}, dem Unternehmen hinter {COMPANY.brand} („wir“, siehe{' '}
        <Link href="/imprint">Impressum</Link>), über die Nutzung der IAUTI Platform: das Dashboard unter platform.iautilabs.com, seine API
        und die SDKs, die Ihre Apps damit verwenden. Mit der Anmeldung akzeptieren Sie sie. Nutzen Sie die Plattform für ein Unternehmen,
        akzeptieren Sie sie für dieses Unternehmen.
      </p>

      <h2>1. Der Dienst</h2>
      <p>
        IAUTI Platform ist Software als Dienstleistung für App-Entwickler: Update-Regeln, die Ihre Apps beim Start lesen, Versions- und
        Installationsstatistiken, ein Posteingang für Feedback Ihrer Nutzer und Push-Erinnerungen zum Aktualisieren. Wir können den Dienst
        verbessern und ändern; Änderungen, die einem bezahlten Plan Funktionen wegnehmen, kündigen wir vorab per E-Mail an.
      </p>

      <h2>2. Ihr Konto</h2>
      <ul>
        <li>Sie melden sich mit einem Code oder Link an, den wir an Ihre E-Mail-Adresse senden. Schützen Sie den Zugang zu dieser Adresse: Wer sie lesen kann, kann sich anmelden.</li>
        <li>Sie sind verantwortlich für das, was in Ihrem Konto und in Ihren Projekten geschieht, einschließlich der Mitglieder, die Sie einladen.</li>
        <li>
          Sie müssen mindestens 18 Jahre alt sein. Unternehmen und Verbraucher dürfen die Plattform nutzen; wo für Verbraucher (Personen, die
          außerhalb ihrer gewerblichen oder beruflichen Tätigkeit handeln) etwas anderes gilt, sagen diese Bedingungen es.
        </li>
      </ul>

      <h2>3. Pläne und Preise</h2>
      <ul>
        <li>
          <b>Free</b>: eine App, 1.000 monatlich aktive Installationen, 30 Tage Verlauf, keine Teammitglieder, keine Screenshots im Feedback.
          Keine Zahlung.
        </li>
        <li>
          <b>Indie</b>: {indie.monthly} pro Monat oder {indie.yearly} pro Jahr, inklusive anfallender Umsatzsteuer. Drei Apps, 5.000 monatlich
          aktive Installationen, 90 Tage Verlauf, Screenshots im Feedback sowie Push-Erinnerungen, die wir zustellen (Apple-, Firebase- und
          Expo-Push), automatische Erinnerungen und Zustellstatistiken. Keine Teammitglieder.
        </li>
        <li>
          <b>Pro</b>: {pro.monthly} pro Monat oder {pro.yearly} pro Jahr, inklusive anfallender Umsatzsteuer. Unbegrenzt viele
          Apps, 25.000 monatlich aktive Installationen, 365 Tage Verlauf, Teammitglieder, Screenshots im Feedback sowie Push-Erinnerungen,
          die wir zustellen (Apple-, Firebase- und Expo-Push), automatische Erinnerungen und Zustellstatistiken. Im Free-Plan laufen
          Erinnerungen über Ihren eigenen Webhook oder OneSignal.
        </li>
        <li>
          <b>Studio</b>: {studio.monthly} pro Monat oder {studio.yearly} pro Jahr, inklusive anfallender Umsatzsteuer. Alles aus Pro, mit
          100.000 monatlich aktiven Installationen. Für mehr schreiben Sie uns für ein Angebot.
        </li>
        <li>
          Monatlich aktive Installationen sind Installationen, die sich in den letzten 30 Tagen gemeldet haben, über alle Apps des Kontos,
          einmal täglich gezählt. Über der Grenze Ihres Plans funktionieren Update-Prüfungen, Check-ins und Feedback weiter. Wir informieren
          Sie per E-Mail, wenn Sie 80 % und 100 % der Grenze erreichen. Liegen Ihre Apps 7 Tage darüber oder über 120 % der Grenze, speichern
          wir keine Screenshots zu neuem Feedback mehr und pausieren Push-Erinnerungen, die wir zustellen (auch automatische), bis Ihre Apps
          wieder unter der Grenze liegen oder Sie in einen größeren Plan wechseln. Erinnerungen über Ihren eigenen Webhook oder OneSignal
          funktionieren weiter. Dafür berechnen wir nie mehr als den Preis Ihres Plans.
        </li>
        <li>
          Gründungspreis: Ein Indie- oder Studio-Abonnement, das bis einschließlich {lockUntil} beginnt, behält seinen Anfangspreis, solange es
          ohne Unterbrechung läuft, gleich was spätere Preisänderungen vorsehen. Er endet, wenn das Abonnement endet oder in einen anderen
          Plan wechselt.
        </li>
      </ul>

      <h2>4. Zahlung, Verlängerung und Kündigung</h2>
      <ul>
        <li>Bezahlte Pläne werden über Stripe, unseren Zahlungsdienstleister, im Voraus für jeden Monat oder jedes Jahr bezahlt und verlängern sich automatisch, bis Sie kündigen.</li>
        <li>
          Sie können jederzeit im Dashboard (Billing) zwischen bezahlten Plänen wechseln. Der neue Plan beginnt sofort; Stripe rechnet den
          ungenutzten Teil des alten Plans auf den neuen an.
        </li>
        <li>
          Sie können jederzeit im Dashboard kündigen (Billing → Manage billing). Der Plan bleibt bis zum Ende des bezahlten Zeitraums aktiv, danach
          wechselt das Konto zu Free. Bezahlte Zeiträume werden nicht erstattet, außer das Gesetz verlangt es.
        </li>
        <li>Schlägt eine Zahlung fehl, versucht Stripe es einige Tage erneut. Schlägt sie weiter fehl, endet das Abonnement und das Konto wechselt zu Free.</li>
        <li>
          Umsatzsteuer: österreichische USt für Kunden in Österreich; für Verbraucher im übrigen EU-Ausland die USt ihres Landes. Unternehmen
          in einem anderen EU-Land, die eine gültige UID-Nummer angeben, zahlen keine USt (Reverse Charge) und denselben Gesamtpreis.
          Rechnungen kommen von Stripe per E-Mail.
        </li>
        <li>
          Preisänderungen gelten ab Ihrem nächsten Zeitraum; wir teilen sie mindestens 30 Tage vorher per E-Mail mit, und Sie können vorher
          kündigen. Sind Sie Verbraucher, gilt ein höherer Preis nur, wenn Sie zustimmen; stimmen Sie nicht zu, können wir das Abonnement zum
          Ende eines bezahlten Zeitraums mit 30 Tagen Frist beenden.
        </li>
        <li>Der Wechsel zu Free löscht keine Daten; es gelten wieder die Free-Grenzen, zum Beispiel 30 Tage Verlauf und keine Teammitglieder.</li>
      </ul>

      <h2>4a. Rücktrittsrecht für Verbraucher</h2>
      <p>
        Sind Sie Verbraucher, können Sie binnen 14 Tagen ab dem Tag des Abschlusses ohne Angabe von Gründen von einem bezahlten Abonnement
        zurücktreten. Teilen Sie uns das per E-Mail an <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> mit (zum Beispiel: „Ich trete
        von meinem IAUTI Platform-Abonnement zurück“), mit der E-Mail-Adresse, mit der Sie sich anmelden, oder nutzen Sie die
        Schaltfläche „Hier vom Vertrag zurücktreten“ (in der englischen Ansicht „Withdraw from contract here“) auf der Abrechnungsseite im Dashboard. Sie können das Muster-Widerrufsformular (Anhang I Teil B des Fern- und
        Auswärtsgeschäfte-Gesetzes, FAGG) verwenden, müssen es aber nicht.
      </p>
      <p>
        Mit dem Abschluss verlangen Sie, dass der Plan sofort beginnt. Treten Sie danach zurück, erstatten wir Ihnen binnen 14 Tagen den bezahlten
        Betrag abzüglich des Anteils für die Tage, an denen der Plan vor Ihrer Mitteilung aktiv war, auf das verwendete Zahlungsmittel. Ihr Konto
        wechselt zu Free.
      </p>

      <h2>5. Ihre Daten und die Daten Ihrer Nutzer</h2>
      <ul>
        <li>Was Ihre Apps und Ihr Team an die Plattform senden, bleibt Ihres. Wir nutzen es nur, um den Dienst für Sie zu betreiben.</li>
        <li>
          Für Daten über die Nutzer Ihrer App (Installationen, Feedback, Antworten) sind Sie Verantwortlicher, und wir verarbeiten sie in
          Ihrem Auftrag, wie in unserer <Link href="/privacy">Datenschutzerklärung</Link> beschrieben. Sie stellen sicher, dass Sie sie an
          uns senden dürfen, und informieren Ihre Nutzer darüber. Unser{' '}
          <Link href="/dpa">Auftragsverarbeitungsvertrag</Link> (Art. 28 DSGVO) ist Teil dieser Bedingungen.
        </li>
        <li>
          Push-Erinnerungen: Wir verarbeiten die Push-Tokens Ihrer Nutzer in Ihrem Auftrag, nur um die Erinnerungen zu senden, die Sie starten
          oder einschalten. Sie stellen sicher, dass Ihre App um Erlaubnis für Benachrichtigungen gebeten hat, und sind verantwortlich für die
          Push-Schlüssel und Anbieterkonten, die Sie hinzufügen (Apple, Firebase, Expo, OneSignal oder Ihr Webhook), und dafür, was Ihr
          Webhook mit den Daten macht, die wir ihm senden. Wir speichern Ihre Schlüssel verschlüsselt und nutzen sie nur für Ihre
          Erinnerungen.
        </li>
      </ul>

      <h2>6. Faire Nutzung</h2>
      <p>
        Nutzen Sie die Plattform nicht für Rechtswidriges, nicht für Inhalte, an denen Sie keine Rechte haben, nicht für Push-Nachrichten, die
        keine Update-Erinnerungen sind (keine Werbung oder Marketing), und nicht so, dass der Dienst oder andere Kunden Schaden nehmen (zum
        Beispiel Last weit über Ihrem Plan oder das Ausspähen anderer Konten). Wir können ein Konto, das dies tut, sperren, wo zumutbar nach
        einer Warnung.
      </p>

      <h2>7. Verfügbarkeit und Haftung</h2>
      <ul>
        <li>
          Wir arbeiten daran, die Plattform verfügbar zu halten, versprechen aber keinen unterbrechungsfreien Betrieb. Apps mit dem SDK
          funktionieren weiter, wenn die Plattform nicht erreichbar ist: Sie nutzen das zuletzt gespeicherte Manifest.
        </li>
        <li>
          Wir haften unbeschränkt für Vorsatz und grobe Fahrlässigkeit sowie für Schäden an Leben, Körper oder Gesundheit. Für leichte
          Fahrlässigkeit haften wir nur bei Verletzung einer wesentlichen Pflicht, begrenzt auf den für diese Art von Vertrag typischen und
          vorhersehbaren Schaden und höchstens auf die Entgelte, die Sie in den 12 Monaten vor dem Schaden bezahlt haben. Im Übrigen ist
          unsere Haftung ausgeschlossen.
        </li>
      </ul>

      <h2>8. Beendigung</h2>
      <p>
        Sie können die Plattform jederzeit nicht mehr nutzen; um Ihr Konto und seine Daten löschen zu lassen, schreiben Sie an{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. Wir können ein Free-Konto mit 30 Tagen Frist beenden und ein bezahltes Abonnement
        zum Ende eines bezahlten Zeitraums mit 30 Tagen Frist, oder sofort bei einem schweren Verstoß gegen diese Bedingungen.
      </p>

      <h2>9. Recht und Gerichtsstand</h2>
      <p>
        Es gilt österreichisches Recht unter Ausschluss seiner Verweisungsnormen und des UN-Kaufrechts. Für Unternehmen ist das zuständige
        Gericht in Wien zuständig. Sind Sie Verbraucher, behalten Sie den Schutz der zwingenden Bestimmungen des Landes, in dem Sie leben, und
        können dort klagen.
      </p>

      <h2>10. Kontakt</h2>
      <p>
        Fragen zu diesen Bedingungen: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>
    </>
  );
}
