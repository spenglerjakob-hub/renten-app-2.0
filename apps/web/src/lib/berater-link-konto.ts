import { supabase } from './supabase';
import { BERATER_CODE, kontaktAus, type BeraterKontakt } from './berater-link';

/**
 * Der EIGENE persoenliche Link — mit Konto. Der Code entsteht beim ersten
 * Aufruf und bleibt: Ein gedruckter QR-Code gilt weiter, auch wenn sich Name
 * oder Adresse aendern. Getrennt von `berater-link.ts`, damit die oeffentliche
 * Seite den Supabase-Client nicht mitlaedt.
 */
export interface MeinBeraterLink extends BeraterKontakt {
  code: string;
}

/** null: kein Konto, nicht eingerichtet oder nicht erreichbar — dann gibt es nur den allgemeinen Link. */
export async function meinBeraterLink(): Promise<MeinBeraterLink | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('mein_berater_link');
    if (error) return null;
    const kontakt = kontaktAus(data);
    const code = (data as { code?: unknown } | null)?.code;
    return kontakt && typeof code === 'string' && BERATER_CODE.test(code) ? { ...kontakt, code } : null;
  } catch {
    return null;
  }
}
