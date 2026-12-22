import { useState } from 'react';
import { ArrowRight, Lock, LogOut, Tag, Users } from 'lucide-react';
import { PAKETE, type PaketId } from '@renten/schema/preise';
import { SeitenKopf } from '../components/SeitenKopf';
import { TERMINBUCHUNG } from '../components/Seitenleiste';
import { RechtsLinks } from '../components/RechtsLinks';
import { EINLEITUNG, ETIKETT, KNOPF_KLEIN, KNOPF_KLEIN_HAUPT, Stand, Titel, Vermerk } from '../components/stil';
import { useAuth } from '../store/auth';
import { aboZusatz, useZugang, wirksam } from '../store/zugang';
import {
  START_BEREICHE, bereichOffen, riegelText, seiteOffen, type Sicht, type StartBereich, type StartSeite,
} from './bereiche';

/**
 * DIE STARTSEITE (/start) — ENTWURF, nur auf der Testseite (siehe main.tsx).
 *
 * Statt gleich in der Beratungsstrecke zu landen, waehlt der Berater hier,
 * womit er arbeitet. ZWEI SPALTEN, WIE DIE PAKETE: links die Rentenplanung
 * fuer Privatkunden, rechts die Vorsorgemodelle fuer Arbeitgeber — jede
 * Seite, die bisher in der Seitenleiste stand, als eine Zeile.
 *
 * DER RIEGEL: Deckt das Paket einen Bereich nicht, steht er verriegelt da —
 * mit dem Grund und dem Weg zu den Paketen; seine Seiten sind dann keine
 * Verweise mehr. Was das Paket deckt, entscheidet `bereiche.tsx`.
 *
 * NOCH NICHT TEIL DES ENTWURFS: Der Rechner bleibt unter `/`, und die Seiten
 * fuehren noch nicht hierher zurueck. Konto (gespeicherte Faelle) und
 * Kundenlinks oeffnen weiter im Rechner.
 */

type Ansicht = 'konto' | PaketId;
const ANSICHTEN: readonly { id: Ansicht; inhalt: string }[] = [
  { id: 'konto', inhalt: 'Mein Zugang' },
  ...PAKETE.map((p) => ({ id: p.id, inhalt: p.name })),
];

/** `/start?paket=ag` — die Ansicht fuer ein Paket, nur im Entwurf. */
function ansichtAusAdresse(): Ansicht {
  const p = new URLSearchParams(window.location.search).get('paket');
  return PAKETE.some((x) => x.id === p) ? (p as PaketId) : 'konto';
}

const KOPF_KNOPF = 'flex shrink-0 items-center gap-1.5 rounded-full border border-ui-zweit-rand bg-ui-karte px-3 py-1.5 text-xs font-medium text-ui-tinte hover:bg-ui-innen';
const ZEILE = 'flex items-center gap-4 px-5 py-4 sm:px-7';
const SYMBOL = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border bg-ui-innen [&_svg]:h-5 [&_svg]:w-5';

export function Seite() {
  const konto = useAuth((s) => s.email);
  const abmelden = useAuth((s) => s.abmelden);
  const zugang = useZugang((s) => (konto !== null && s.fuer === konto ? wirksam(s) : null));
  const oeffneFenster = useZugang((s) => s.oeffneFenster);
  const [ansicht, setAnsicht] = useState<Ansicht>(ansichtAusAdresse);

  const sicht: Sicht = { zugang, ansicht: ansicht === 'konto' ? null : ansicht };
  const waehleAnsicht = (a: Ansicht) => {
    setAnsicht(a);
    try {
      const u = new URL(window.location.href);
      if (a === 'konto') u.searchParams.delete('paket'); else u.searchParams.set('paket', a);
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    } catch { /* nur Komfort */ }
  };

  const [rente, ag] = START_BEREICHE;

  return (
    <div className="flex min-h-screen flex-col bg-ui-flaeche text-ui-tinte">
      <SeitenKopf rechts={(
        <>
          {zugang && (
            <button type="button" onClick={oeffneFenster} aria-label="Abo & Team" title="Abo & Team" className={KOPF_KNOPF}>
              <Users className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">Abo &amp; Team</span>
            </button>
          )}
          {konto && (
            <button type="button" onClick={() => void abmelden()} aria-label="Abmelden" title="Abmelden" className={KOPF_KNOPF}>
              <LogOut className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">Abmelden</span>
            </button>
          )}
        </>
      )} />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-6 sm:px-6 sm:py-10">
        <div>
          {zugang && ansicht === 'konto' && <p className={ETIKETT}>{aboZusatz(zugang)}</p>}
          <Titel gross klasse="mt-1">Womit möchten Sie arbeiten?</Titel>
          <p className={`mt-3 ${EINLEITUNG}`}>
            Rentenplanung für Ihre Privatkunden, Vorsorgemodelle für Ihre Firmenkunden — von hier aus erreichen Sie
            jede Seite.
          </p>
        </div>

        {/* Am Telefon untereinander: Rente, Arbeitgeber, Konto. Ab dem Laptop zwei Spalten, das Konto unter der kuerzeren. */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          <BereichKarte b={rente!} sicht={sicht} onPakete={zugang ? oeffneFenster : null} />
          <BereichKarte b={ag!} sicht={sicht} onPakete={zugang ? oeffneFenster : null} klasse="lg:col-start-2 lg:row-span-2 lg:row-start-1" />
          <KontoKarte zusatz={zugang ? aboZusatz(zugang) : null} onAbo={zugang ? oeffneFenster : null} />
        </div>

        {/* Werkzeug des Entwurfs — gehoert nicht zur fertigen Seite. */}
        <aside aria-label="Entwurf" className="rounded-[10px] border border-dashed border-ui-feld-rand p-4 sm:p-5">
          <p className="text-sm font-medium text-ui-tinte">Nur im Entwurf: Ansicht für ein Paket</p>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ui-schiefer">
            So sieht die Startseite mit dem jeweiligen Paket aus. Gesperrt wird weiterhin auf den Seiten selbst — die
            Ansicht ändert an Ihrem Zugang nichts.
          </p>
          {/* Einzelne Knoepfe statt der Pillen: Die brechen am Telefon in ihrer runden Fassung unschoen um. */}
          <div role="group" aria-label="Ansicht für ein Paket" className="mt-3 flex flex-wrap gap-2">
            {ANSICHTEN.map((a) => (
              <button
                key={a.id} type="button" aria-pressed={ansicht === a.id} onClick={() => waehleAnsicht(a.id)}
                className={ansicht === a.id ? KNOPF_KLEIN_HAUPT : KNOPF_KLEIN}
              >
                {a.inhalt}
              </button>
            ))}
          </div>
        </aside>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6">
        <RechtsLinks />
      </footer>
    </div>
  );
}

/** Ein Bereich mit seinen Seiten — offen oder hinter dem Riegel. */
function BereichKarte({ b, sicht, onPakete, klasse = '' }: {
  b: StartBereich; sicht: Sicht;
  /** Oeffnet „Abo & Team“ — null: kein Konto in Sicht, dann fuehrt der Riegel zur Preisseite */
  onPakete: (() => void) | null;
  klasse?: string;
}) {
  const offen = bereichOffen(sicht, b.bereich);
  const riegel = offen ? null : riegelText(sicht, b);
  const id = `bereich-${b.bereich}`;
  return (
    <section aria-labelledby={id} className={`ui-karte overflow-hidden ${klasse}`}>
      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className={ETIKETT}>{b.fuer}</p>
          {riegel
            ? <Vermerk><Lock className="mr-1.5 h-3 w-3" aria-hidden />{riegel.warum}</Vermerk>
            : <Stand art="erledigt">Freigeschaltet</Stand>}
        </div>
        <Titel als="h2" id={id} klasse="mt-2">{b.titel}</Titel>
        <p className="mt-1.5 text-sm leading-relaxed text-ui-schiefer">{b.text}</p>
      </div>

      {riegel && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-ui-linie bg-ui-innen px-5 py-4 sm:px-7">
          <p className="min-w-0 flex-1 basis-64 text-sm leading-relaxed text-ui-tinte">{riegel.wie}</p>
          {riegel.agentur || !onPakete
            ? <a href="/preise" className={KNOPF_KLEIN}>Pakete und Preise</a>
            : <button type="button" onClick={onPakete} className={KNOPF_KLEIN}>Pakete ansehen</button>}
        </div>
      )}

      <ul className="divide-y divide-ui-linie border-t border-ui-linie">
        {b.seiten.map((s) => (
          <li key={s.href}>
            {seiteOffen(sicht, b.bereich, s)
              ? <OffeneZeile seite={s} trotzRiegel={!offen} />
              : <VerriegelteZeile seite={s} warum={riegel?.warum ?? ''} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ZeilenText({ seite, leise = false }: { seite: StartSeite; leise?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block text-base font-medium ${leise ? 'text-ui-schiefer' : 'text-ui-tinte'}`}>{seite.titel}</span>
      <span className="mt-0.5 block text-sm leading-snug text-ui-schiefer">{seite.text}</span>
    </span>
  );
}

function OffeneZeile({ seite, trotzRiegel }: { seite: StartSeite; trotzRiegel: boolean }) {
  return (
    <a href={seite.href} className={`group ${ZEILE} hover:bg-ui-innen`}>
      <span className={`${SYMBOL} border-ui-linie text-ui-tinte`}>{seite.symbol}</span>
      <ZeilenText seite={seite} />
      {/* Im verriegelten Bereich bleibt offen, was ohne Konto erreichbar ist — das steht dann dabei. */}
      {trotzRiegel && <span className="hidden sm:inline"><Vermerk>frei zugänglich</Vermerk></span>}
      {seite.haupt ? (
        /* Der eine farbige Knopf der Ansicht. Am Telefon nur der Pfeil — sonst bricht der Titel um. */
        <span className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-ui-knopf-rand bg-ui-knopf p-2 text-sm font-medium text-ui-knopf-schrift group-hover:bg-ui-knopf-hover sm:px-4">
          <span className="hidden sm:inline">{seite.haupt}</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </span>
      ) : (
        <ArrowRight className="h-4 w-4 shrink-0 text-ui-asche transition-colors group-hover:text-ui-tinte" aria-hidden />
      )}
    </a>
  );
}

function VerriegelteZeile({ seite, warum }: { seite: StartSeite; warum: string }) {
  return (
    <div className={ZEILE}>
      <span className={`${SYMBOL} border-dashed border-ui-feld-rand text-ui-schiefer`}>
        <Lock aria-hidden />
      </span>
      <ZeilenText seite={seite} leise />
      <span className="sr-only">{warum}</span>
    </div>
  );
}

/** Terminbuchung, Abo, Team und Preise — was nicht zu einem der beiden Bereiche gehoert und an keinem Paket haengt. */
function KontoKarte({ zusatz, onAbo }: { zusatz: string | null; onAbo: (() => void) | null }) {
  return (
    <section aria-labelledby="bereich-konto" className="ui-karte overflow-hidden">
      <div className="px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <h2 id="bereich-konto" className="text-lg font-medium tracking-[-0.01em] text-ui-tinte sm:text-xl">Konto und Büro</h2>
      </div>
      <ul className="divide-y divide-ui-linie border-t border-ui-linie">
        <li><OffeneZeile seite={TERMINBUCHUNG} trotzRiegel={false} /></li>
        {onAbo && (
          <li>
            <button type="button" onClick={onAbo} className={`group w-full text-left ${ZEILE} hover:bg-ui-innen`}>
              <span className={`${SYMBOL} border-ui-linie text-ui-tinte`}><Users aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-ui-tinte">Abo &amp; Team</span>
                <span className="mt-0.5 block text-sm leading-snug text-ui-schiefer">{zusatz}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-ui-asche transition-colors group-hover:text-ui-tinte" aria-hidden />
            </button>
          </li>
        )}
        <li>
          <a href="/preise" className={`group ${ZEILE} hover:bg-ui-innen`}>
            <span className={`${SYMBOL} border-ui-linie text-ui-tinte`}><Tag aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium text-ui-tinte">Pakete und Preise</span>
              <span className="mt-0.5 block text-sm leading-snug text-ui-schiefer">Was die Pakete enthalten und kosten</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-ui-asche transition-colors group-hover:text-ui-tinte" aria-hidden />
          </a>
        </li>
      </ul>
    </section>
  );
}
