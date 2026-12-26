import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { setupDocs } from './sync/setup';
import { applyTheme, storedTheme } from './theme';

applyTheme(storedTheme());

const docs = setupDocs();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App docs={docs} />
  </StrictMode>,
);
