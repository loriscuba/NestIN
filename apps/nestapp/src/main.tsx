import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import '@nestin/shared/theme.css';
import './app.css';
import { StoreProvider } from './store';
import { App } from './App';
import { registerSw } from './push';
import './install'; // ascolta subito beforeinstallprompt (Android), prima che React parta

// Service worker: rende l'app installabile e riceve le notifiche (solo in produzione, non in sviluppo).
if (import.meta.env.PROD) window.addEventListener('load', () => void registerSw());

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </HashRouter>
  </React.StrictMode>
);
