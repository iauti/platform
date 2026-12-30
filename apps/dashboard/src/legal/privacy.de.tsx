import { TranslationNote, Updated } from './parts';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/legal';

const ADDRESS_DE = COMPANY.address.replace('Austria', 'Österreich');

/** German translation of /privacy. Keep both in step: same sections, same facts. */
export async function PrivacyDe() {
  return (
    <>
      <h1>Datenschutzerklärung</h1>
      <Updated />
      <TranslationNote page="/privacy" />
      <p>
        Hier steht, welche personenbezogenen Daten IAUTI Platform verarbeitet, warum, wo und wie lange. Verantwortlicher ist {COMPANY.name},{' '}
        {ADDRESS_DE} (<Link href="/imprint">Impressum</Link>). Für alle Fragen zu Ihren Daten schreiben Sie an{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>

      <h2>1. Wenn Sie das Dashboard nutzen</h2>
      <ul>
        <li>
          <b>Ihre E-Mail-Adresse</b>, um Sie anzumelden (wir senden einen Code und einen Link, es gibt kein Passwort), um die
          Benachrichtigungen zu senden, die Sie wählen, und für Rechnungs-E-Mails. Rechtsgrundlage: der Vertrag mit Ihnen (Art. 6 Abs. 1 lit. b
          DSGVO).
        </li>
        <li>
          <b>Ihre Projekte, Mitglieder und Einladungen</b>: wer zu welcher App gehört, Einladungen mit der eingeladenen Adresse
          (Einladungslinks verfallen nach 7 Tagen). Rechtsgrundlage: der Vertrag.
        </li>
        <li>
          <b>Abrechnung</b>: Ihr Plan und der Status Ihres Abonnements. Karten- und Zahlungsdaten gehen direkt an Stripe; wir sehen und
          speichern sie nie. Rechtsgrundlage: der Vertrag und unsere gesetzliche Pflicht zur Buchführung (Art. 6 Abs. 1 lit. c DSGVO).
        </li>
        <li>
          <b>Bezahlvorgang</b>: Stripe erhebt Ihre Rechnungsadresse und, falls Sie eine angeben, Ihre UID-Nummer, um die Umsatzsteuer zu
          ermitteln und Rechnungen zu stellen. Rechtsgrundlage: der Vertrag und unsere gesetzlichen Pflichten (Art. 6 Abs. 1 lit. b und c
          DSGVO).
        </li>
        <li>
          <b>Server-Protokolle</b>: Unsere Hosting-Anbieter protokollieren technische Anfragedaten (etwa IP-Adresse und Zeitpunkt) für die
          Sicherheit und zur Fehlerbehebung und bewahren sie einige Tage auf. Rechtsgrundlage: unser berechtigtes Interesse an einem sicheren
          Dienst (Art. 6 Abs. 1 lit. f DSGVO).
        </li>
        <li>
          <b>Cookies</b>: nur das Anmelde-Cookie der Sitzung, das das Dashboard zum Funktionieren braucht. Keine Tracking- oder Werbe-Cookies.
        </li>
        <li>
          <b>Seitenstatistik</b>: Vercel Web Analytics zählt Seitenaufrufe (Seite, Referrer, Kampagnen-Tags wie utm_source, Land, Browser und
          Gerätetyp) ohne Cookies und ohne Profil über Sie; Besucher werden nur für einen Tag über einen Hash unterschieden, der nicht gespeichert
          wird. Grundlage: unser berechtigtes Interesse zu wissen, welche Seiten und Kanäle genutzt werden (Art. 6 Abs. 1 lit. f DSGVO).
        </li>
        <li>
          <b>Fehler- und Leistungsüberwachung</b>: Wenn das Dashboard oder unsere Serverfunktionen fehlschlagen oder langsam sind, erhält Sentry
          den Fehler, die Seite oder Route, Zeiten und Browserangaben, ohne Ihre IP-Adresse, Cookies, E-Mail oder Nutzer-ID. Außerdem zählen
          wir anonyme Schritte (eine App wurde angelegt, eine Regel veröffentlicht, ein Checkout gestartet). Aufbewahrung bis zu 90 Tage.
          Grundlage: unser berechtigtes Interesse an einem funktionierenden, sicheren Dienst (Art. 6 Abs. 1 lit. f DSGVO).
        </li>
      </ul>

      <h2>2. Daten über die Nutzer Ihrer App</h2>
      <p>
        Wenn eine App unser SDK nutzt, sendet sie uns Daten über ihre Installationen und das Feedback, das ihre Nutzer schreiben. Für diese
        Daten ist unser Kunde (der Entwickler der App) Verantwortlicher, und wir verarbeiten sie in seinem Auftrag (Art. 28 DSGVO). Es sind:
      </p>
      <ul>
        <li>
          <b>Installationen</b>: eine zufällige Installations-ID, die das SDK erzeugt, Plattform, App-Version und Build, OS-Version, Sprache,
          Region, Installationsquelle, Anzahl der Sitzungen, welche Update-Regel galt sowie erstes und letztes Auftreten. Eine Nutzer-ID,
          Merkmale oder ein Push-Token nur, wenn die App sie setzt.
        </li>
        <li>
          <b>Feedback</b>: die Nachricht, ihre Art, Geräte- und App-Kontext, eine E-Mail-Adresse, falls der Nutzer eine angibt, Antworten im
          Verlauf und, bei einem bezahlten Plan, Screenshots, die der Nutzer anhängt.
        </li>
        <li>
          <b>Push-Erinnerungen</b>: Wenn der Entwickler Update-Erinnerungen sendet, nutzen wir Push-Token, Token-Typ, Plattform, Version,
          Sprache und Nutzer-ID (falls gesetzt) der Installation, um auszuwählen, wer eine erhält, und um sie zuzustellen, und wir speichern
          pro Versand einen Eintrag: welche Installationen versucht wurden, ob der Push-Dienst angenommen hat, einen kurzen Fehlercode und
          einen Fingerabdruck des Tokens (nicht das Token). Ein Token, das der Push-Dienst als ungültig meldet, wird gelöscht. Erinnerungen
          fordern immer nur zum Aktualisieren der App auf, nie zu Werbung. Zustelleinträge werden nach 90 Tagen gelöscht.
        </li>
      </ul>
      <p>Sind Sie Nutzer einer solchen App, ist deren Entwickler Ihr Ansprechpartner für diese Daten; wir helfen ihm, Ihre Anfrage zu beantworten.</p>

      <h2>3. Wer Daten für uns verarbeitet</h2>
      <ul>
        <li>
          <b>Supabase</b> (Datenbank, Anmeldung, Dateispeicher, Serverfunktionen), in der EU: Frankfurt, Deutschland.
        </li>
        <li>
          <b>Vercel</b> (Hosting des Dashboards und seiner Seitenstatistik), ausgeliefert aus Frankfurt, Deutschland (fra1).
        </li>
        <li>
          <b>Sentry</b> (Fehler- und Leistungsüberwachung von Dashboard und Serverfunktionen), in der EU: Frankfurt, Deutschland.
        </li>
        <li>
          <b>Stripe</b> (Zahlungen, Rechnungen, das Kundenportal). Für manche Zahlungsdaten ist Stripe selbst Verantwortlicher nach eigener
          Datenschutzerklärung.
        </li>
        <li>
          <b>Brevo</b> (E-Mail-Versand: Anmeldecodes und -links, Einladungen, Benachrichtigungen), in der EU.
        </li>
        <li>
          <b>Apple</b> (Apple Push Notification Service), <b>Google</b> (Firebase Cloud Messaging) und <b>Expo</b> (Expo-Push-Dienst): nur
          wenn ein Entwickler mit einem bezahlten Plan Update-Erinnerungen über die Zustellung durch IAUTI Cloud sendet. Sie erhalten das Push-Token und den
          Text der Erinnerung. Sendet ein Entwickler über seinen eigenen Webhook oder OneSignal, übergeben wir die Erinnerung in seinem Auftrag
          an diesen Dienst; dieser ist sein Auftragsverarbeiter, nicht unserer.
        </li>
      </ul>
      <p>
        Einige dieser Unternehmen gehören zu Konzernen außerhalb der EU (in den USA). Wo Daten die EU verlassen können, stützt sich die
        Übermittlung auf das EU-US Data Privacy Framework oder die EU-Standardvertragsklauseln. Wir verkaufen keine Daten und geben sie an
        niemanden sonst weiter, außer das Gesetz verlangt es.
      </p>

      <h2>4. Wie lange wir Daten aufbewahren</h2>
      <ul>
        <li>
          Das Dashboard zeigt Feedback und Installationsverlauf für 30 Tage bei Free, 90 Tage bei Indie und 365 Tage bei Pro und Studio. Ältere Daten werden in jedem Plan
          nach 13 Monaten gelöscht: Feedback-Verläufe ohne neue Nachricht, seitdem nicht mehr gesehene Installationen und tägliche
          Installationszahlen. Der zusätzliche Monat sorgt dafür, dass bei einer Verlängerung oder verspäteten Zahlung nie Daten verloren
          gehen.
        </li>
        <li>Ihr Konto, Ihre Projekte und deren Daten: solange Sie das Konto haben. Wenn Sie die Löschung verlangen, löschen wir binnen 30 Tagen.</li>
        <li>Einladungen: Unbenutzte Links verfallen nach 7 Tagen. Ein Eintrag, dass eine E-Mail gesendet wurde (ohne Inhalt): etwa 13 Monate, um sie nicht doppelt zu senden.</li>
        <li>Abrechnungsunterlagen: so lange, wie Buchhaltungs- und Steuerrecht es verlangen (in Österreich 7 Jahre).</li>
      </ul>

      <h2>5. Ihre Rechte</h2>
      <p>
        Sie können Auskunft über Ihre Daten, eine Kopie, Berichtigung, Löschung und Einschränkung verlangen und der Verarbeitung widersprechen
        (Art. 15–21 DSGVO). Um Ihr Konto und seine Daten zu löschen, schreiben Sie an <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>{' '}
        von der Adresse, mit der Sie sich anmelden. Sie können sich auch bei einer Datenschutzbehörde beschweren, in Österreich bei der
        Datenschutzbehörde (dsb.gv.at), oder bei der des EU-Landes, in dem Sie leben oder arbeiten.
      </p>

      <h2>6. Sicherheit</h2>
      <p>
        Daten werden bei der Übertragung verschlüsselt, der Zugriff ist durch zeilenbasierte Regeln in der Datenbank begrenzt (Mitglieder
        sehen nur ihre eigenen Projekte), Einladungslinks werden nur als Hash gespeichert, Schlüssel von Push-Anbietern werden verschlüsselt
        und nie wieder angezeigt, und Server-Protokolle enthalten nie Feedback-Texte, E-Mail-Adressen, Push-Tokens, Erinnerungstexte oder
        Schlüssel.
      </p>

      <h2>7. Änderungen</h2>
      <p>Ändert sich diese Erklärung in einer wesentlichen Weise, informieren wir Kontoinhaber vorher per E-Mail.</p>
    </>
  );
}
