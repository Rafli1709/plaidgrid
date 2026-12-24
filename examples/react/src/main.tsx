// SPDX-License-Identifier: MIT
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@plaidgrid/dom/plaidgrid.css';
import './app.css';
import { App } from './App.tsx';

createRoot(document.getElementById('react-root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
