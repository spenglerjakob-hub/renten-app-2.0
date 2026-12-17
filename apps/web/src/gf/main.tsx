import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Seite } from './Seite';
import { Zugangsschranke } from '../Zugangsschranke';
import '../index.css';

// Nur mit Konto, im Paket der Arbeitgeber-Vorsorgemodelle — wie die anderen Arbeitgeberseiten.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Zugangsschranke bereich="ag">
      <Seite />
    </Zugangsschranke>
  </StrictMode>,
);
