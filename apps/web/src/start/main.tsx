import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Seite } from './Seite';
import { Zugangsschranke } from '../Zugangsschranke';
import '../index.css';

/*
  ENTWURF, NUR AUF DER TESTSEITE. Die Live-Seite baut die Datei zwar mit,
  leitet aber sofort zum Rechner weiter — so geht der Entwurf bei keinem
  "live schalten" versehentlich mit hinaus. Die Weiche faellt weg, sobald die
  Startseite freigegeben ist.

  Hinter der Anmeldung, mit jedem Paket (`bereich="start"`): Was das Paket
  nicht deckt, zeigt die Seite verriegelt.
*/
if (import.meta.env.VITE_UMGEBUNG === 'live') {
  window.location.replace('/');
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Zugangsschranke bereich="start"><Seite /></Zugangsschranke>
    </StrictMode>,
  );
}
