import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { UnlockGate } from './components/UnlockGate';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UnlockGate>
      <App />
    </UnlockGate>
  </StrictMode>
);
