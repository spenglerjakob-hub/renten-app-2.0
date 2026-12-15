/**
 * versorgungsordnung — die Versorgungsordnung einer Firma fuer den Mitarbeiter, und das Aufraeumen.
 *
 * Die PDF liegt im privaten Bucket `bav-versorgungsordnungen` (Migration
 * 20261215120000). Der Berater liest sie mit seiner Anmeldung. Der
 * Mitarbeiter, der per Link unterschreibt, hat kein Konto — fuer ihn macht
 * diese Funktion mit dem Admin-Schluessel eine befristete Adresse. Genau zwei
 * Faelle:
 *
 *   { "aktion": "oeffnen", "token": "<32 hex>", "code": "<Code>" }
 *     Die Fassung, die den festgeschriebenen Unterlagen dieses Links beilag.
 *     Geprueft wird wie beim Oeffnen der Unterlagen (`bav_link_versorgungsordnung`
 *     → `privat.bav_link_pruefen`): gueltiger Link, richtiger Code; ein
 *     falscher Code zaehlt als Fehlversuch, nach fuenf ist der Link gesperrt.
 *     Antwort: { status: 'ok', url, name } — `url` null, wenn nichts beiliegt —
 *     oder der Status der Pruefung (code_falsch, gesperrt, abgelaufen, …).
 *     Die Adresse gilt eine Stunde: so lange, wie jemand auf der Seite liest
 *     und unterschreibt. Wer den Link und den Code hat, sieht die Unterlagen
 *     ohnehin — die Versorgungsordnung gehoert dazu.
 *
 *   { "aktion": "aufraeumen" }
 *     Loescht Dateien, auf die weder eine Firma noch festgeschriebene
 *     Unterlagen zeigen (`bav_versorgungsordnungen_verwaist`): Firma oder
 *     Konto geloescht, Datei ersetzt. Aufgerufen nachts per Cron. Ein Aufruf
 *     von aussen ist harmlos: Er raeumt hoechstens frueher auf, was ohnehin
 *     geht.
 *
 * verify_jwt ist aus: Der Mitarbeiter hat kein Konto, und das Gateway kennt
 * nur die alten JWT-Schluessel. Die Pruefung oben uebernimmt die Funktion
 * selbst.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'bav-versorgungsordnungen';
const TOKEN = /^[0-9a-f]{32}$/;
/** Dasselbe Muster wie in der Datenbank (bav_firmen.versorgungsordnung_form). */
const PFAD = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{24}\.pdf$/;
const GUELTIG_SEKUNDEN = 3600;
const BLOCK = 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function antwort(status: number, inhalt: Record<string, unknown>) {
  return new Response(JSON.stringify(inhalt), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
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

/**
 * Ein zweiter Versuch nach kurzer Pause — wie in `check-dokumente`: Die
 * Datenbank weist den Schluessel vereinzelt mit „JWT issued at future" ab.
 */
async function zweiVersuche<T extends { error: unknown }>(aufruf: () => PromiseLike<T>): Promise<T> {
  const erster = await aufruf();
  if (!erster.error) return erster;
  await new Promise((weiter) => setTimeout(weiter, 2000));
  return await aufruf();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return antwort(405, { fehler: 'Nur POST' });

  let eingabe: Record<string, unknown>;
  try {
    const roh = await req.json();
    eingabe = roh && typeof roh === 'object' ? roh as Record<string, unknown> : {};
  } catch {
    return antwort(400, { fehler: 'Kein JSON' });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, adminSchluessel(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (eingabe.aktion === 'oeffnen') {
    const token = typeof eingabe.token === 'string' ? eingabe.token : '';
    const code = typeof eingabe.code === 'string' ? eingabe.code : '';
    // Ein Token, das nicht die Form hat, braucht die Datenbank nicht — der Code wird dort verglichen, nie hier.
    if (!TOKEN.test(token) || code.length === 0 || code.length > 20) return antwort(200, { status: 'ungueltig' });

    // Ein zweiter Versuch NUR, wenn schon der Schluessel abgewiesen wurde („JWT issued at future") — dann lief die
    // Pruefung gar nicht. Sonst nie: Jeder Aufruf mit falschem Code zaehlt als Fehlversuch.
    const pruefen = () => db.rpc('bav_link_versorgungsordnung', { p_token: token, p_code: code });
    let { data, error } = await pruefen();
    if (error && /jwt/i.test(error.message ?? '')) {
      await new Promise((weiter) => setTimeout(weiter, 2000));
      ({ data, error } = await pruefen());
    }
    if (error) {
      console.error('Link nicht geprueft', error.message);
      return antwort(500, { fehler: 'Pruefung fehlgeschlagen' });
    }
    const v = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    if (v.status !== 'ok') {
      return antwort(200, { status: typeof v.status === 'string' ? v.status : 'ungueltig', ...(typeof v.rest === 'number' ? { rest: v.rest } : {}) });
    }
    const pfad = typeof v.pfad === 'string' ? v.pfad : '';
    if (!PFAD.test(pfad)) return antwort(200, { status: 'ok', url: null, name: null });

    const { data: adresse, error: fehlerAdresse } = await zweiVersuche(() => db.storage.from(BUCKET).createSignedUrl(pfad, GUELTIG_SEKUNDEN));
    if (fehlerAdresse || !adresse?.signedUrl) {
      console.error('Adresse nicht erstellt', fehlerAdresse instanceof Error ? fehlerAdresse.message : fehlerAdresse);
      return antwort(200, { status: 'ok', url: null, name: null });
    }
    return antwort(200, { status: 'ok', url: adresse.signedUrl, name: typeof v.name === 'string' ? v.name : 'Versorgungsordnung.pdf' });
  }

  if (eingabe.aktion === 'aufraeumen') {
    let entfernt = 0;
    try {
      for (let runde = 0; runde < 10; runde += 1) {
        const { data, error } = await zweiVersuche(() => db.rpc('bav_versorgungsordnungen_verwaist', { p_grenze: BLOCK }));
        if (error) throw error;
        const namen = ((data as string[] | null) ?? []).filter((n) => typeof n === 'string' && PFAD.test(n));
        if (namen.length === 0) break;
        const { error: fehlerDateien } = await zweiVersuche(() => db.storage.from(BUCKET).remove(namen));
        if (fehlerDateien) throw fehlerDateien;
        entfernt += namen.length;
        if (namen.length < BLOCK) break;
      }
    } catch (e) {
      console.error('Versorgungsordnungen nicht aufgeraeumt', e instanceof Error ? e.message : e);
      return antwort(500, { fehler: 'Aufraeumen fehlgeschlagen', entfernt });
    }
    if (entfernt > 0) console.log('Versorgungsordnungen aufgeraeumt', entfernt);
    return antwort(200, { status: 'ok', entfernt });
  }

  return antwort(400, { fehler: 'Unbekannte Aktion' });
});
