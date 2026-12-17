import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Seite } from './Seite';
import { Zugangsschranke } from '../Zugangsschranke';
import '../index.css';

// Hinter der Anmeldung, im Paket der Rentenplanung — wie die Vertragspruefung.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Zugangsschranke bereich="rente"><Seite /></Zugangsschranke>
  </StrictMode>,
);
