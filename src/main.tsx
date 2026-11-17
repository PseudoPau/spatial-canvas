import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './styles.css';
import './appearance.css';
import { applyAppearance, readAppearance } from './appearance';
import App from './App';
import ErrorBoundary from './ErrorBoundary';

applyAppearance(readAppearance());
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </StrictMode>,
);
