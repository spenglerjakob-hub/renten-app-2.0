/**
 * „DIE AKTUELL EINGEGEBENEN DATEN“ — fuer das Feedback.
 *
 * Das Fenster „Feedback geben“ gehoert der Zugangsschranke und steht auf
 * jeder Seite; was gerade eingegeben ist, weiss aber nur die Seite selbst.
 * Eine Seite mit einem FALL (der Rechner, die Vertragspruefung) meldet hier
 * an, wie er sich lesen laesst. Das Fenster bietet den Haken „Angaben dieses
 * Falls mitsenden“ nur an, wenn eine Quelle angemeldet ist, und liest erst
 * beim Senden — also den Stand in diesem Augenblick.
 *
 * Die Quelle liefert den Fall schon OHNE NAMEN (`features/fall-ohne-namen.ts`):
 * Hier kommt nichts durch, was die Seite nicht ausdruecklich freigegeben hat.
 */
type Quelle = () => unknown;

let quelle: Quelle | null = null;

/** Meldet die Quelle an; der Rueckgabewert meldet sie wieder ab (fuer `useEffect`). */
export function falldatenAnmelden(q: Quelle): () => void {
  quelle = q;
  return () => { if (quelle === q) quelle = null; };
}

export const falldatenVorhanden = (): boolean => quelle !== null;

/** Der Fall, wie er jetzt ist — null, wenn keine Seite einen anbietet oder er sich nicht lesen laesst. */
export function falldatenLesen(): Record<string, unknown> | null {
  if (!quelle) return null;
  try {
    const d = quelle();
    return d !== null && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
