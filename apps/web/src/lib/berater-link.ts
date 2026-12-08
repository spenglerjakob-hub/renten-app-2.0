import { emailGueltig } from './email';

/**
 * DER PERSOENLICHE LINK EINES BERATERS zur Seite „Altersvorsorgedepot“:
 * /altersvorsorgedepot?b=<Code>. Die Beratungsanfrage der Seite geht an den
 * Berater, der den Link weitergegeben hat — ohne Code an niemanden
 * Bestimmten; die Seite nennt dann keine Adresse.
 *
 * Bis Dezember 2026 stand hier EINE feste Adresse fuer alle: Wer die Seite
 * seinen Kunden gab, schickte deren Anfragen an einen fremden Vermittler.
 *
 * OHNE DEN SUPABASE-CLIENT: Die Seite ist eine schlanke Landingpage, und sie
 * stellt genau EINE Frage — wer hinter dem Code steht. Ein einzelner Aufruf
 * der Datenbankfunktion (`berater_kontakt`, Migration 20261204120000) genuegt.
 * Die Eingaben des Besuchers gehen dabei nicht mit; uebertragen wird nur der
 * Code aus dem Link. Den eigenen Link holt `berater-link-konto.ts`.
 */

/** Der Code ist eine UUID; alles andere im Link ist kein Code. */
export const BERATER_CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BeraterKontakt {
  /** Wie der Berater sich im Gutachten nennt — leer, wenn er nichts eingetragen hat */
  name: string;
  email: string;
}

/** Der Code aus der Adresse (`?b=…`) — null, wenn keiner dasteht oder er keiner ist. */
export function beraterCodeAus(suche: string): string | null {
  const code = new URLSearchParams(suche).get('b');
  return code !== null && BERATER_CODE.test(code) ? code.toLowerCase() : null;
}

/** Der Link, den der Berater weitergibt. */
export function beraterLink(pfad: string, code: string, ursprung: string): string {
  return `${ursprung}${pfad}?b=${code}`;
}

/**
 * Die Antwort der Datenbank — geprueft: Ohne eine Adresse in gueltiger Form
 * gibt es keinen Kontakt. Die Seite baut daraus einen mailto-Link.
 */
export function kontaktAus(roh: unknown): BeraterKontakt | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const r = roh as Record<string, unknown>;
  const email = typeof r.email === 'string' ? r.email.trim() : '';
  if (!emailGueltig(email)) return null;
  return { name: typeof r.name === 'string' ? r.name.trim().slice(0, 120) : '', email };
}

/**
 * Wer steht hinter dem Code? null: niemand (unbekannter Code, geloeschtes
 * Konto), der Dienst ist nicht eingerichtet oder nicht erreichbar — in allen
 * Faellen bleibt die Seite ohne Adresse, und das ist ein gueltiger Zustand.
 */
export async function beraterKontaktLaden(code: string): Promise<BeraterKontakt | null> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const schluessel = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
    ?? (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);
  if (!url || !schluessel || !BERATER_CODE.test(code)) return null;
  try {
    const antwort = await fetch(`${url}/rest/v1/rpc/berater_kontakt`, {
      method: 'POST',
      headers: { apikey: schluessel, Authorization: `Bearer ${schluessel}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
    });
    return antwort.ok ? kontaktAus(await antwort.json()) : null;
  } catch {
    return null;
  }
}
