/**
 * termin-benachrichtigung — E-Mail an den Berater, wenn ueber seine
 * Buchungsseite ein Termin angefragt oder vom Kunden abgesagt wird.
 *
 * VIER FAELLE (Migration terminanfrage):
 *  - Anfrage:  Der Kunde hat eine Zeit angefragt (Status 'angefragt'). Der
 *              Berater bestaetigt oder lehnt ab und gibt selbst Bescheid.
 *  - Buchung:  Direkt gebucht ueber die bisherige Seite (Status 'gebucht') —
 *              bis zu deren Freigabe gibt es diesen Weg noch.
 *  - Absage:   Der Kunde sagt einen festen Termin ab.
 *  - Rueckzug: Der Kunde zieht eine Anfrage zurueck, die nie bestaetigt war
 *              (`bestaetigt_am` leer).
 * Bestaetigt oder lehnt der Berater ab, geht keine Mail hinaus — er weiss es.
 *
 * Aufgerufen vom Trigger `privat.termin_buchung_melden` (pg_net) mit
 * `{ "buchung": "<uuid>" }`. Verschickt wird wie bei check-benachrichtigung
 * ueber das eigene Postfach per SMTP auf Port 465.
 *
 * GEHEIMNISSE (Dashboard → Edge Functions → Secrets), dieselben wie bei
 * check-benachrichtigung:
 *   SMTP_HOST, SMTP_USER, SMTP_PASS, optional SMTP_PORT, MAIL_ABSENDER, APP_URL
 * dazu optional:
 *   TERMIN_URL   Adresse der Buchungsseite, Vorgabe <APP_URL>/termin/
 *
 * SCHUTZ OHNE SCHLUESSEL (verify_jwt = false): Je Termin geht hoechstens eine
 * Mail zur Anfrage bzw. Buchung und eine zur Absage hinaus — `benachrichtigt_am` bzw.
 * `absage_gemeldet_am` werden atomar gesetzt, BEVOR verschickt wird, und nur,
 * wenn sie noch leer sind. Empfaenger ist immer der Berater, dem die
 * Buchungsseite gehoert, nie eine Adresse aus der Buchung. Wer die Funktion
 * von aussen aufruft, braucht die UUID einer echten Buchung, die niemand lesen
 * kann, und loest auch dann nur die Mail aus, die ohnehin faellig ist. In der
 * Mail stehen Tag, Uhrzeit und Terminart, aber keine Angaben des Kunden.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ARTEN: Record<string, string> = {
  vor_ort: 'persönlich im Büro',
  zuhause: 'persönlich beim Kunden zu Hause',
  telefon: 'telefonisch',
  video: 'per Video',
};

type Fall = 'anfrage' | 'buchung' | 'absage' | 'rueckzug';

/** Betreff (ohne Tag und Uhrzeit), Einleitung und der Satz vor dem Verweis — je Fall. */
const TEXTE: Record<Fall, { betreff: string; einleitung: string; danach: string }> = {
  anfrage: {
    betreff: 'Neue Terminanfrage',
    einleitung: 'über Ihre Buchungsseite wurde ein Termin angefragt:',
    danach: 'Der Termin ist noch nicht fest. Bitte bestätigen Sie die Anfrage oder lehnen Sie sie ab und geben Sie '
      + 'dem Kunden Bescheid – von uns erfährt er es nicht. Name und Kontaktdaten finden Sie in Ihrer Terminübersicht:',
  },
  buchung: {
    betreff: 'Neuer Termin gebucht',
    einleitung: 'über Ihre Buchungsseite wurde ein Termin gebucht:',
    danach: 'Name und Kontaktdaten finden Sie in Ihrer Terminübersicht:',
  },
  absage: {
    betreff: 'Termin abgesagt',
    einleitung: 'ein Kunde hat seinen Termin über Ihre Buchungsseite abgesagt:',
    danach: 'Die Zeit ist wieder frei. Ihre Terminübersicht:',
  },
  rueckzug: {
    betreff: 'Terminanfrage zurückgezogen',
    einleitung: 'ein Kunde hat seine Terminanfrage zurückgezogen:',
    danach: 'Die Zeit ist wieder frei. Ihre Terminübersicht:',
  },
};

function antwort(status: number, inhalt: Record<string, unknown>) {
  return new Response(JSON.stringify(inhalt), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Der Admin-Schluessel — neue Secret Keys bevorzugt, sonst der alte service_role. */
function adminSchluessel(): string {
  const neu = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (neu) {
    try {
      const k = JSON.parse(neu) as Record<string, string>;
      if (k.default) return k.default;
    } catch { /* weiter mit dem alten Schluessel */ }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

/** Fuer Protokolle: `mus…@example.de` statt der vollen Adresse. */
const maskiert = (adresse: string) => adresse.replace(/^(.{0,3}).*(@.*)$/, '$1…$2');

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return antwort(405, { fehler: 'Nur POST' });

  let buchung = '';
  try {
    const roh = await req.text();
    if (roh.length > 1000) return antwort(413, { fehler: 'Zu gross' });
    buchung = String((JSON.parse(roh) as { buchung?: unknown }).buchung ?? '');
  } catch {
    return antwort(400, { fehler: 'Ungueltiger Inhalt' });
  }
  if (!UUID.test(buchung)) return antwort(400, { fehler: 'Ungueltige Kennung' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, adminSchluessel(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: b, error: fehlerLesen } = await db
    .from('termin_buchungen')
    .select('besitzer, beginn, ende, art, status, abgesagt_von, bestaetigt_am, benachrichtigt_am, absage_gemeldet_am')
    .eq('id', buchung)
    .maybeSingle();
  if (fehlerLesen) {
    console.error('Lesen fehlgeschlagen', fehlerLesen);
    return antwort(500, { fehler: 'Datenbank' });
  }

  // Was ist faellig? Eine neue Anfrage (oder Direktbuchung) oder die Absage durch den Kunden.
  let feld: 'benachrichtigt_am' | 'absage_gemeldet_am' | null = null;
  let fall: Fall = 'anfrage';
  if (b && (b.status === 'angefragt' || b.status === 'gebucht') && !b.benachrichtigt_am) {
    feld = 'benachrichtigt_am';
    fall = b.status === 'angefragt' ? 'anfrage' : 'buchung';
  } else if (b && b.status === 'abgesagt' && b.abgesagt_von === 'kunde' && !b.absage_gemeldet_am) {
    feld = 'absage_gemeldet_am';
    fall = b.bestaetigt_am ? 'absage' : 'rueckzug';
  }
  // Unbekannt oder schon erledigt — bewusst dieselbe Antwort.
  if (!b || !feld) return antwort(200, { status: 'nichts zu tun' });

  const smtpHost = Deno.env.get('SMTP_HOST');
  const smtpUser = Deno.env.get('SMTP_USER');
  const smtpPass = Deno.env.get('SMTP_PASS');
  if (!smtpHost || !smtpUser || !smtpPass) {
    // Nichts beanspruchen: Wenn die Zugangsdaten spaeter eingetragen sind,
    // soll ein erneuter Aufruf die Mail noch verschicken koennen.
    console.error('SMTP_HOST, SMTP_USER oder SMTP_PASS fehlen in den Secrets.');
    return antwort(500, { fehler: 'Versand nicht eingerichtet' });
  }

  // Atomar beanspruchen: nur, wenn noch nicht gemeldet.
  const { data: beansprucht, error: fehlerBeanspruchen } = await db
    .from('termin_buchungen')
    .update({ [feld]: new Date().toISOString() })
    .eq('id', buchung)
    .is(feld, null)
    .select('id')
    .maybeSingle();
  if (fehlerBeanspruchen) {
    console.error('Beanspruchen fehlgeschlagen', fehlerBeanspruchen);
    return antwort(500, { fehler: 'Datenbank' });
  }
  if (!beansprucht) return antwort(200, { status: 'nichts zu tun' });

  const freigeben = () => db.from('termin_buchungen').update({ [feld!]: null }).eq('id', buchung);

  try {
    const { data: nutzer, error: fehlerNutzer } = await db.auth.admin.getUserById(b.besitzer as string);
    const empfaenger = nutzer?.user?.email;
    if (fehlerNutzer || !empfaenger) throw fehlerNutzer ?? new Error('Berater ohne E-Mail');

    const beginn = new Date(b.beginn as string);
    const ende = new Date(b.ende as string);
    const tagLang = beginn.toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    const tagKurz = beginn.toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
    });
    const uhr = (d: Date) =>
      d.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
    const art = ARTEN[b.art as string] ?? String(b.art);
    const wann = `${tagLang}, ${uhr(beginn)}–${uhr(ende)} Uhr (${art})`;

    const appUrl = (Deno.env.get('APP_URL') ?? 'https://js-rentenplaner.de').replace(/\/+$/, '');
    const terminUrl = Deno.env.get('TERMIN_URL') ?? `${appUrl}/termin/`;

    const { einleitung, danach } = TEXTE[fall];
    const betreff = `${TEXTE[fall].betreff}: ${tagKurz}, ${uhr(beginn)} Uhr`;

    const text = [
      'Guten Tag,',
      '',
      einleitung,
      '',
      wann,
      '',
      danach,
      terminUrl,
      '',
      'Diese Nachricht enthält bewusst keine Angaben des Kunden.',
      '',
      'JS-Rentenplaner',
    ].join('\n');
    const html = `<p>Guten Tag,</p>
<p>${escapeHtml(einleitung)}</p>
<p><strong>${escapeHtml(wann)}</strong></p>
<p>${escapeHtml(danach)}<br>
<a href="${escapeHtml(terminUrl)}">${escapeHtml(terminUrl)}</a></p>
<p style="color:#64748b;font-size:12px">Diese Nachricht enthält bewusst keine Angaben des Kunden.</p>
<p>JS-Rentenplaner</p>`;

    const port = Number(Deno.env.get('SMTP_PORT') ?? '465');
    const transport = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });
    const info = await transport.sendMail({
      from: Deno.env.get('MAIL_ABSENDER') ?? `JS-Rentenplaner <${smtpUser}>`,
      to: empfaenger,
      subject: betreff,
      text,
      html,
    });

    // Ohne Fehler heisst nur: Der SMTP-Server hat die Mail angenommen. Seine
    // Antwort und die Message-ID stehen deshalb im Protokoll und in der
    // Antwort an pg_net (net._http_response).
    const abgelehnt = (info.rejected ?? []).length > 0 || (info.accepted ?? []).length === 0;
    if (abgelehnt) throw new Error(`Empfaenger abgelehnt: ${info.response ?? 'ohne Antwort'}`);
    console.log('Verschickt', { an: maskiert(empfaenger), fall, id: info.messageId, smtp: info.response });

    return antwort(200, { status: 'verschickt', id: info.messageId, smtp: info.response });
  } catch (e) {
    // Freigeben, damit ein erneuter Aufruf es noch einmal versuchen kann.
    await freigeben();
    console.error('Versand fehlgeschlagen', e instanceof Error ? e.message : e);
    return antwort(502, { fehler: 'Versand fehlgeschlagen' });
  }
});
