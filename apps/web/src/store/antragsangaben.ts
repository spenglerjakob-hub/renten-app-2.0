import { create } from 'zustand';
import type { AntragAngaben } from '@renten/schema';

/**
 * Die Angaben für den Antrag — NUR IM ARBEITSSPEICHER dieses Browserfensters.
 *
 * Bezugsrecht und Bankverbindung werden nirgends gespeichert: nicht im Plan
 * (er liegt im Browser und geht in jeden Export), nicht im Konto. Ein eigener
 * Store ohne `persist` hält sie nur, solange die Seite offen ist — so
 * bleiben sie stehen, wenn der Berater zwischen den Etappen wechselt, und
 * sind mit dem Neuladen weg.
 *
 * EIN ANDERER FALL, LEERES FORMULAR. Lädt der Berater einen anderen Plan oder
 * beginnt neu, dürfen die Angaben des vorigen Kunden nicht stehen bleiben —
 * sonst ginge dessen IBAN mit dem nächsten Antrag hinaus. Erkannt wird das an
 * den angenommenen Lösungen: Trägt keine mehr eine ID von vorhin, ist es ein
 * anderer Fall (`fuerFall`). Dasselbe gilt, wenn sich ein anderes Konto
 * anmeldet.
 */
export interface AntragsangabenStore {
  /** Der Name des Kunden — null: der Vorschlag aus dem Plan */
  kunde: string | null;
  angaben: AntragAngaben;
  /** Die Adresse des Beraters — null: die des Kontos */
  empfaenger: string | null;
  /** Die Bankverbindung mit in die E-Mail? */
  mitBank: boolean;
  /** In diesem Fall wurde die E-Mail geöffnet, der Text kopiert oder der Bogen gedruckt */
  weitergegeben: boolean;
  /** Die IDs der Lösungen, zu denen die Angaben gehören */
  loesungen: readonly string[];
  /** Das Konto, das sie erfasst hat */
  konto: string | null;
  /** Vor dem Zeigen: Gehören die Angaben noch zu diesem Fall und diesem Konto? Sonst leeren. */
  fuerFall: (loesungen: readonly string[], konto: string | null) => void;
  setze: (p: Partial<Pick<AntragsangabenStore, 'kunde' | 'angaben' | 'empfaenger' | 'mitBank' | 'weitergegeben'>>) => void;
  leeren: () => void;
}

const LEER = {
  kunde: null, angaben: { bezugsrecht: {} } as AntragAngaben, empfaenger: null, mitBank: true, weitergegeben: false,
};

export const useAntragsangaben = create<AntragsangabenStore>((set, get) => ({
  ...LEER,
  loesungen: [],
  konto: null,

  fuerFall: (loesungen, konto) => {
    const s = get();
    const anderesKonto = s.konto !== konto;
    // Keine der Lösungen von vorhin ist mehr dabei: ein anderer Plan, ein anderer Kunde.
    const andererFall = s.loesungen.length > 0 && !s.loesungen.some((id) => loesungen.includes(id));
    if (anderesKonto || andererFall) {
      set({ ...LEER, loesungen: [...loesungen], konto });
    } else if (s.loesungen.length !== loesungen.length || s.loesungen.some((id, i) => loesungen[i] !== id)) {
      set({ loesungen: [...loesungen] });
    }
  },

  setze: (p) => set(p),
  leeren: () => set({ ...LEER }),
}));
