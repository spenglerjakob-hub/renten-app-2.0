import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Seite } from './Seite';
import '../index.css';

// Oeffentlich, ohne Anmeldung — wie die Rechtsseiten. Der Weg zum Konto fuehrt
// hier vorbei (siehe Seite.tsx); fuer Suchmaschinen bis zum Start des Abos
// gesperrt (noindex in preise.html und .htaccess).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Seite />
  </StrictMode>,
);
