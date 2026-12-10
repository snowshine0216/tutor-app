import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { TutorProvider } from './tutor';
import './styles.css';
import './print.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <TutorProvider>
        <App />
      </TutorProvider>
    </BrowserRouter>
  </StrictMode>,
);
