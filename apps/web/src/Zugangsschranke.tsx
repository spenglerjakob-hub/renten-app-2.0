import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Bereich } from '@renten/schema/preise';
import { useAuth } from './store/auth';
import { aboAktiv, deckt, useZugang, wirksam, type Zugang } from './store/zugang';
import { supabase, supabaseKonfiguriert } from './lib/supabase';
import { hatZugestimmt } from './lib/nutzungsbedingungen';
import { altdatenEntfernen } from './lib/altdaten';
import {
  agenturEinladungAusAdresse, einladungAusAdresse, fruehstartAusAdresse, offeneAgenturEinladung, offeneEinladung, offenerFruehstart,
} from './lib/einladung';
import { Anmeldung } from './features/Anmeldung';
import { Zustimmung } from './features/Zustimmung';
import { AgenturBand, EinladungsBand, FruehstartBand, VorschauBand, ZugangsBand } from './features/ZugangsBand';
import { Dialog } from './components/Dialog';

// Selten gebraucht — erst laden, wenn es so weit ist.
const Sperrseite = lazy(() => import('./features/Sperrseite').then((m) => ({ default: m.Sperrseite })));
const AboTeam = lazy(() => import('./features/AboTeam').then((m) => ({ default: m.AboTeam })));
const Rueckmeldung = lazy(() => import('./features/Rueckmeldung').then((m) => ({ default: m.Rueckmeldung })));

/**
 * Laesst den Rechner nur angemeldeten Nutzern durch.
 *
 * WICHTIG, damit das spaeter niemand fuer mehr haelt, als es ist: Das ist
 * ZUGANGSSTEUERUNG, KEINE GEHEIMHALTUNG. Der Rechner laeuft vollstaendig im
 * Browser — wer das JavaScript herunterlaedt, kann die Rechenlogik auch ohne
 * Konto ausfuehren. Wirklich geschuetzt sind die gespeicherten Szenarien:
 * dort greifen die Row-Level-Security-Regeln der Datenbank.
 *
 * Sie steht vor dem Rechner und vor allen eigenen Seiten (Arbeitgeber-Seiten,
 * bKV, Vorsorge-Check ohne Link). Ohne Konto erreichbar sind nur:
 *   - /altersvorsorgedepot — Ziel des QR-Codes aus dem Kundenbrief; wer ihn
 *     scannt, hat naturgemaess noch kein Konto,
 *   - /vorsorge-check?a=<Code> — der persoenliche Link des Beraters,
 *   - /schnellrechnung — ein Fall ohne Konto (Netto-Rente und Luecke), mit
 *     derselben Rechnung; Speichern, Gutachten und Detailauswertung gibt es
 *     erst hier im Rechner,
 *   - /preise,
 *   - Impressum und Datenschutz, die jederzeit erreichbar sein muessen.
 *
 * Nach Anmeldung und Zustimmung kommt das PAKET: Deckt es den `bereich` der
 * Seite nicht ab (Testphase vorbei, Abo beendet, nur das andere Paket),
 * erscheint statt der Seite die Sperrseite. Was gilt, entscheidet der
 * Server (`store/zugang.ts`).
 *
 * `bereich="start"` ist die Startseite: Sie steht jedem offen, der IRGENDEIN
 * Paket hat, und zeigt selbst verriegelt, was es nicht enthaelt. Ganz ohne
 * Paket kommt auch dort die Sperrseite.
 */
export type Schranke = Bereich | 'start';

const passt = (z: Zugang, schranke: Schranke) =>
  (schranke === 'start' ? deckt(z, 'rente') || deckt(z, 'ag') : deckt(z, schranke));

export function Zugangsschranke({ children, bereich }: { children: ReactNode; bereich: Schranke }) {
  const status = useAuth((s) => s.status);
  const initialisieren = useAuth((s) => s.initialisieren);
  const zuruecksetzen = useZugang((s) => s.zuruecksetzen);

  useEffect(() => { void initialisieren(); }, [initialisieren]);
  // Reste entfernter Seiten vom Geraet nehmen (die Belegschaft des frueheren Betriebs-Checks).
  useEffect(() => { altdatenEntfernen(); }, []);

  // Persoenliche Links — Einladung ins Buero, Early Adopter: merken,
  // eingeloest wird nach der Anmeldung.
  const [links] = useState(() => {
    if (typeof window !== 'undefined') {
      einladungAusAdresse();
      fruehstartAusAdresse();
      agenturEinladungAusAdresse();
    }
    return {
      einladung: offeneEinladung() !== null, fruehstart: offenerFruehstart() !== null,
      agentur: offeneAgenturEinladung() !== null,
    };
  });

  // Abgemeldet: Der Zugang des vorigen Kontos gilt nicht mehr.
  useEffect(() => { if (status === 'abgemeldet') zuruecksetzen(); }, [status, zuruecksetzen]);

  // Hat das Konto der aktuellen (oder einer neueren) Fassung der Nutzungsbedingungen zugestimmt?
  // null: noch nicht geprueft. Die Sitzung liegt lokal vor, das kostet keine
  // Anfrage an den Server.
  const [zugestimmt, setZugestimmt] = useState<boolean | null>(null);
  useEffect(() => {
    if (status !== 'angemeldet' || !supabase) { setZugestimmt(null); return; }
    let aktiv = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (aktiv) setZugestimmt(hatZugestimmt(data.session?.user.user_metadata));
    });
    return () => { aktiv = false; };
  }, [status]);

  // Ohne Supabase-Konfiguration wird durchgelassen — mit deutlichem Band.
  // Andernfalls legte eine vergessene Umgebungsvariable die ganze Seite lahm,
  // und das waere ein schlechterer Ausgang als ein offener Rechner. Der
  // Deploy-Lauf bricht deshalb ab, wenn die Konfiguration im Bundle fehlt.
  if (!supabaseKonfiguriert) {
    return (
      <>
        <div className="flex items-start gap-2 border-b border-ui-feld-rand bg-ui-innen px-4 py-2 text-xs leading-relaxed text-ui-tinte print:hidden">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ui-schiefer" aria-hidden />
          <span>
            <strong className="font-medium">Anmeldung nicht eingerichtet.</strong> Diese Fassung läuft ohne Zugangsschutz,
            weil die Verbindung zum Konto-Dienst fehlt. Gespeicherte Szenarien stehen nicht zur
            Verfügung.
          </span>
        </div>
        {children}
      </>
    );
  }

  // Die Sitzung liegt im lokalen Speicher, wird aber asynchron gelesen. Ohne
  // diesen Zwischenschritt blitzte bei jedem Neuladen kurz die Anmeldemaske
  // auf, obwohl man angemeldet ist.
  if (status === 'prueft') return <Moment />;

  if (status !== 'angemeldet') {
    return <Anmeldung einladung={links.einladung} fruehstart={links.fruehstart} agentur={links.agentur} />;
  }

  if (zugestimmt === null) return <Moment />;
  if (!zugestimmt) return <Zustimmung onFertig={() => setZugestimmt(true)} />;

  return <PaketPruefung bereich={bereich}>{children}</PaketPruefung>;
}

function Moment() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ui-flaeche">
      <p className="text-sm text-ui-schiefer">Einen Moment …</p>
    </div>
  );
}

/**
 * Deckt das Paket diese Seite ab? Sonst die Sperrseite.
 *
 * Gesperrt wird nur auf die FRISCHE Antwort des Servers hin; der
 * Zwischenspeicher darf nur durchlassen. Kommt keine brauchbare Antwort,
 * bleibt die Seite offen (siehe `store/zugang.ts`).
 */
function PaketPruefung({ bereich, children }: { bereich: Schranke; children: ReactNode }) {
  const konto = useAuth((s) => s.email) ?? '';
  const laden = useZugang((s) => s.laden);
  const linksEinloesen = useZugang((s) => s.linksEinloesen);
  const oeffneFenster = useZugang((s) => s.oeffneFenster);
  const z = useZugang((s) => (s.fuer === konto ? wirksam(s) : null));
  const frisch = useZugang((s) => s.fuer === konto && (s.stand === 'da' || s.stand === 'fehler'));
  const loestEin = useZugang((s) => s.loestEin);

  useEffect(() => {
    void laden(konto);
    void linksEinloesen();
  }, [konto, laden, linksEinloesen]);

  // `/?abo` oeffnet das Fenster "Abo & Team" — etwa aus einer Mail oder nach der Kasse.
  // Nach der Kasse (`/?abo=gebucht`) schreibt der Webhook das Abo meist erst
  // ein paar Sekunden spaeter: so lange neu fragen, bis es da ist.
  useEffect(() => {
    let gebucht = false;
    try {
      const u = new URL(window.location.href);
      if (!u.searchParams.has('abo')) return;
      gebucht = u.searchParams.get('abo') === 'gebucht';
      u.searchParams.delete('abo');
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
      oeffneFenster();
    } catch { /* nur Komfort */ }
    if (!gebucht) return;
    let versuche = 0;
    const takt = window.setInterval(() => {
      const s = useZugang.getState();
      versuche += 1;
      if ((s.zugang?.abo && aboAktiv(s.zugang.abo.status)) || versuche > 10) {
        window.clearInterval(takt);
        return;
      }
      if (s.fuer !== null) void s.laden(s.fuer, true);
    }, 2000);
    return () => window.clearInterval(takt);
  }, [oeffneFenster]);

  if (loestEin || (!frisch && (!z || !passt(z, bereich)))) return <Moment />;

  const offen = !z || passt(z, bereich);
  return (
    <>
      <VorschauBand />
      <EinladungsBand />
      <AgenturBand />
      <FruehstartBand />
      {offen ? (
        <>
          <ZugangsBand />
          {children}
        </>
      ) : (
        <Suspense fallback={<Moment />}>
          {/* Von der Startseite aus fehlt jedes Paket — der Bereich spielt dann keine Rolle. */}
          <Sperrseite bereich={bereich === 'start' ? 'rente' : bereich} zugang={z} />
        </Suspense>
      )}
      <AboFenster />
      <RueckmeldungsFenster />
    </>
  );
}

function RueckmeldungsFenster() {
  const offen = useZugang((s) => s.rueckmeldungOffen);
  const schliessen = useZugang((s) => s.schliesseRueckmeldung);
  return (
    <Dialog offen={offen} titel="Feedback geben" beschreibung="Was hilft Ihnen, was fehlt, was stört? Jede Rückmeldung lesen wir selbst." onSchliessen={schliessen}>
      <Suspense fallback={<p className="text-sm text-ui-schiefer">Einen Moment …</p>}>
        <Rueckmeldung />
      </Suspense>
    </Dialog>
  );
}

function AboFenster() {
  const offen = useZugang((s) => s.fensterOffen);
  const schliessen = useZugang((s) => s.schliesseFenster);
  return (
    <Dialog offen={offen} titel="Abo & Team" beschreibung="Ihr Paket, Ihr Büro und Ihre Kollegen." onSchliessen={schliessen}>
      <Suspense fallback={<p className="text-sm text-ui-schiefer">Einen Moment …</p>}>
        <AboTeam />
      </Suspense>
    </Dialog>
  );
}
