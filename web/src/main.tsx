import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import './styles/workspace.css';
import './styles/motion.css';
import './styles/workspace-refine.css';
import { App } from './app/App';
import { ClientLink } from './app/components/ClientLink';
import './styles/editorial.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root was not found in index.html.');
}

createRoot(rootEl).render(
  <StrictMode>
    {window.location.hash.startsWith('#brief-review=') ? <ClientLink/> : <App/>}
  </StrictMode>
);
