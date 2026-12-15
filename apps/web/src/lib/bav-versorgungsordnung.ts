import { supabase } from './supabase';
import { zufallsname } from './check';

/**
 * Die Versorgungsordnung einer Firma (Migration 20261215120000).
 *
 * Die PDF liegt im privaten Bucket `bav-versorgungsordnungen` unter
 * <Firma>/<24 hex>.pdf; an der Firma steht, welche Fassung gilt
 * (`bav_firmen.versorgungsordnung`). Beim Festschreiben der Unterlagen kopiert
 * die Datenbank diese Angabe an die Unterlagen — so bleibt fest, welche
 * Fassung beilag, auch wenn der Berater die Datei spaeter ersetzt.
 *
 * Hochladen darf, wer die Firma aendern darf; lesen, wer sie sieht. Geloescht
 * wird im Browser nichts: Eine neue Fassung bekommt einen neuen Namen, und
 * Dateien, auf die nichts mehr zeigt, entfernt nachts die Edge Function
 * `versorgungsordnung`. Sie gibt auch dem Mitarbeiter, der per Link
 * unterschreibt, eine befristete Adresse (`linkVersorgungsordnung`).
 */
export const VO_BUCKET = 'bav-versorgungsordnungen';
/** Dieselbe Grenze wie am Bucket. */
export const VO_MAX_BYTES = 10 * 1024 * 1024;
/** So lange gilt eine Adresse zum Oeffnen — eine Stunde, wie fuer den Mitarbeiter. */
const ADRESSE_SEKUNDEN = 3600;

export interface Versorgungsordnung {
  pfad: string;
  /** Der Dateiname, wie er hochgeladen wurde */
  name: string;
  groesse: number;
  /** SHA-256 der Datei, im Browser gerechnet */
  pruefsumme: string;
  hochgeladenAm: string;
}

export type VoFehler = 'zu-gross' | 'typ' | 'zu-viele' | 'fehler';

const PFAD = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{24}\.pdf$/;

/** Die Angabe aus der Datenbank — was nicht passt, gilt als „keine“. */
export function versorgungsordnungAus(roh: unknown): Versorgungsordnung | null {
  if (typeof roh !== 'object' || roh === null) return null;
  const x = roh as Record<string, unknown>;
  if (typeof x.pfad !== 'string' || !PFAD.test(x.pfad) || typeof x.name !== 'string' || x.name.trim() === '') return null;
  return {
    pfad: x.pfad,
    name: x.name.trim(),
    groesse: typeof x.groesse === 'number' && Number.isFinite(x.groesse) ? x.groesse : 0,
    pruefsumme: typeof x.pruefsumme === 'string' ? x.pruefsumme : '',
    hochgeladenAm: typeof x.hochgeladen_am === 'string' ? x.hochgeladen_am : '',
  };
}

const fuerDatenbank = (v: Versorgungsordnung) => ({
  pfad: v.pfad, name: v.name, groesse: v.groesse, pruefsumme: v.pruefsumme, hochgeladen_am: v.hochgeladenAm,
});

/** Ein Dateiname fuer die Anzeige: ohne Pfad und Steuerzeichen, hoechstens 200 Zeichen, mit der Endung .pdf. */
export function dateiname(name: string): string {
  const rein = (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  const mitEndung = /\.pdf$/i.test(rein) ? rein : `${rein || 'Versorgungsordnung'}.pdf`;
  return mitEndung.length > 200 ? `${mitEndung.slice(0, 196)}.pdf` : mitEndung;
}

/** „1,2 MB“, „340 KB“ */
export function groesseText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString('de-DE', { maximumFractionDigits: 1 })}\u00a0MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('de-DE')}\u00a0KB`;
}

async function sha256(daten: ArrayBuffer): Promise<string | null> {
  try {
    const puffer = await crypto.subtle.digest('SHA-256', daten);
    return Array.from(new Uint8Array(puffer), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/**
 * Die Datei hochladen und an der Firma eintragen. `daten` ist der Inhalt der
 * Datei — der Aufrufer hat ihn schon gelesen (und als PDF erkannt). Die Firma
 * muss gespeichert sein: Die Policy prueft sie.
 */
export async function versorgungsordnungHochladen(firma: string, name: string, daten: ArrayBuffer): Promise<Versorgungsordnung | VoFehler> {
  if (!supabase) return 'fehler';
  if (daten.byteLength > VO_MAX_BYTES) return 'zu-gross';
  const pruefsumme = await sha256(daten);
  if (!pruefsumme) return 'fehler';
  const pfad = `${firma}/${zufallsname()}.pdf`;
  try {
    const { error } = await supabase.storage.from(VO_BUCKET).upload(pfad, new Blob([daten], { type: 'application/pdf' }), {
      contentType: 'application/pdf', upsert: false, cacheControl: '31536000',
    });
    if (error) {
      const e = error as { status?: number; statusCode?: string; code?: string; message?: string };
      const status = Number(e.statusCode) || e.status;
      if (status === 413 || e.code === 'EntityTooLarge') return 'zu-gross';
      if (status === 415 || e.code === 'InvalidMimeType') return 'typ';
      // Die Policy lehnt ab: keine Rechte an der Firma — oder schon zwoelf Fassungen in ihrem Ordner.
      if (status === 403 || /row-level security/i.test(e.message ?? '')) return 'zu-viele';
      return 'fehler';
    }
    const vo: Versorgungsordnung = { pfad, name: dateiname(name), groesse: daten.byteLength, pruefsumme, hochgeladenAm: new Date().toISOString() };
    return (await versorgungsordnungSetzen(firma, vo)) ? vo : 'fehler';
  } catch {
    return 'fehler';
  }
}

/** Welche Fassung gilt — oder keine (null). Die Datei selbst bleibt liegen, bis nichts mehr auf sie zeigt. */
export async function versorgungsordnungSetzen(firma: string, vo: Versorgungsordnung | null): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from('bav_firmen')
      .update({ versorgungsordnung: vo ? fuerDatenbank(vo) : null }).eq('id', firma).select('id');
    return !error && (data?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Eine befristete Adresse zum Oeffnen in einem neuen Fenster — gelesen mit der eigenen Anmeldung. */
export async function versorgungsordnungAdresse(pfad: string): Promise<string | null> {
  if (!supabase || !PFAD.test(pfad)) return null;
  try {
    const { data, error } = await supabase.storage.from(VO_BUCKET).createSignedUrl(pfad, ADRESSE_SEKUNDEN);
    return error || !data?.signedUrl ? null : data.signedUrl;
  } catch {
    return null;
  }
}

/** Der Inhalt der Datei — zum erneuten Auslesen. */
export async function versorgungsordnungLaden(pfad: string): Promise<ArrayBuffer | null> {
  if (!supabase || !PFAD.test(pfad)) return null;
  try {
    const { data, error } = await supabase.storage.from(VO_BUCKET).download(pfad);
    return error || !data ? null : await data.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * Die Datei in einem neuen Fenster oeffnen. Das Fenster entsteht sofort, im
 * Klick — sonst haelt der Browser es fuer ein Pop-up; die Adresse kommt nach.
 * false: Die Datei liess sich nicht oeffnen.
 */
export async function versorgungsordnungOeffnen(pfad: string): Promise<boolean> {
  const fenster = window.open('', '_blank');
  const adresse = await versorgungsordnungAdresse(pfad);
  if (!adresse) { fenster?.close(); return false; }
  if (fenster) fenster.location.href = adresse;
  else window.location.href = adresse;
  return true;
}

/**
 * Fuer den Mitarbeiter ohne Konto: die Fassung, die den Unterlagen seines
 * Links beilag. Die Edge Function prueft Token und Code wie beim Oeffnen der
 * Unterlagen und gibt eine Adresse, die eine Stunde gilt. null: Es liegt
 * nichts bei, oder die Adresse liess sich nicht holen.
 */
export async function linkVersorgungsordnung(token: string, code: string): Promise<{ url: string; name: string } | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.functions.invoke('versorgungsordnung', { body: { aktion: 'oeffnen', token, code } });
    if (error || typeof data !== 'object' || data === null) return null;
    const x = data as Record<string, unknown>;
    // Nur eine Adresse des eigenen Speichers — nichts, was die Antwort sonst nennen koennte.
    if (x.status !== 'ok' || typeof x.url !== 'string' || !/^https:\/\/[a-z0-9.-]+\/storage\/v1\/object\/sign\//.test(x.url)) return null;
    return { url: x.url, name: typeof x.name === 'string' && x.name.trim() !== '' ? x.name.trim() : 'Versorgungsordnung.pdf' };
  } catch {
    return null;
  }
}
