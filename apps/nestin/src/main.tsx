import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import '@nestin/shared/theme.css';
import { FileSaveSheet, listenNotificationClicks } from '@nestin/shared';
import './app.css';
import { StoreProvider } from './store';
import { PermissionsProvider } from './permissions';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <PermissionsProvider>
        <StoreProvider>
          <App />
          <FileSaveSheet />
        </StoreProvider>
      </PermissionsProvider>
    </HashRouter>
  </React.StrictMode>
);

// Tocco su una notifica con NestIN già aperta: va alla pagina giusta.
listenNotificationClicks();

/** Gestionale installabile sul telefono (manifest + service worker minimo, senza cache). */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined); });
}
