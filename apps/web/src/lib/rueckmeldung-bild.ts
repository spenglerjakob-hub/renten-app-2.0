/**
 * EIN BILD ZUR RUECKMELDUNG — meist ein Bildschirmfoto: verkleinert, neu
 * gezeichnet (also ohne Metadaten) und als Data-URL, damit es in der Zeile
 * der Rueckmeldung Platz findet (Migration 20261204150000: hoechstens
 * 700.000 Zeichen, PNG, JPEG oder WebP).
 *
 * WebP, wo der Browser es schreiben kann — ein Bildschirmfoto mit Text bleibt
 * darin bei wenigen hundert Kilobyte lesbar; sonst JPEG. Passt es nicht,
 * wird erst die Qualitaet, dann die Groesse zurueckgenommen.
 */

/** Die Grenze der Datenbank — und knapp darunter die, auf die verkleinert wird. */
export const BILD_MAX_DATENBANK = 700_000;
export const BILD_MAX_ZEICHEN = 680_000;
const FORM = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Passt die Data-URL in die Rueckmeldung? Dieselbe Regel wie in der Datenbank. */
export function bildGueltig(dataUrl: string, max = BILD_MAX_ZEICHEN): boolean {
  return dataUrl.length <= max && FORM.test(dataUrl);
}

/**
 * Das Bild als Datei im Speicher — fuer die Liste des Betreibers: Einen
 * eigenen Tab lassen die Browser nicht auf eine data:-Adresse zeigen, auf
 * eine blob:-Adresse schon. null, wenn es kein gueltiges Bild ist.
 */
export function bildBlob(dataUrl: string): Blob | null {
  const m = dataUrl.length <= BILD_MAX_DATENBANK ? FORM.exec(dataUrl) : null;
  if (!m) return null;
  try {
    const roh = atob(m[2]!);
    const bytes = new Uint8Array(roh.length);
    for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i);
    return new Blob([bytes], { type: m[1]! });
  } catch {
    return null;
  }
}

export type BildFehler = 'typ' | 'zu-gross' | 'fehler';
export const BILD_MELDUNG: Record<BildFehler, string> = {
  typ: 'Das ist kein Bild. Bitte ein PNG, JPEG oder WebP wählen.',
  'zu-gross': 'Das Bild ist auch verkleinert zu groß. Bitte einen kleineren Ausschnitt wählen.',
  fehler: 'Das Bild ließ sich nicht lesen. Bitte ein anderes wählen.',
};

/** Die Stufen: lange Kante und Qualitaet — vom Lesbarsten zum Kleinsten. */
const STUFEN: readonly (readonly [kante: number, qualitaet: number])[] = [
  [1600, 0.85], [1600, 0.7], [1280, 0.7], [1280, 0.55], [1024, 0.55], [800, 0.5],
];

export async function bildFuerRueckmeldung(datei: Blob): Promise<{ dataUrl: string } | BildFehler> {
  if (!datei.type.startsWith('image/')) return 'typ';
  let bild: ImageBitmap;
  try {
    bild = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  } catch {
    return 'fehler';
  }
  try {
    for (const [kante, qualitaet] of STUFEN) {
      const faktor = Math.min(1, kante / Math.max(bild.width, bild.height));
      const leinwand = document.createElement('canvas');
      leinwand.width = Math.max(1, Math.round(bild.width * faktor));
      leinwand.height = Math.max(1, Math.round(bild.height * faktor));
      const ctx = leinwand.getContext('2d');
      if (!ctx) return 'fehler';
      // Weisser Grund: Durchsichtige Flaechen wuerden im JPEG schwarz.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, leinwand.width, leinwand.height);
      ctx.drawImage(bild, 0, 0, leinwand.width, leinwand.height);
      // Kann der Browser kein WebP schreiben, liefert er stillschweigend PNG — dann JPEG.
      let dataUrl = leinwand.toDataURL('image/webp', qualitaet);
      if (!dataUrl.startsWith('data:image/webp')) dataUrl = leinwand.toDataURL('image/jpeg', qualitaet);
      if (bildGueltig(dataUrl)) return { dataUrl };
    }
    return 'zu-gross';
  } catch {
    return 'fehler';
  } finally {
    bild.close();
  }
}
