import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { TutorProvider } from './tutor';
import { LastCheckProvider } from './check/LastCheck';
import { KeepProvider } from './keep';
import './styles.css';
import './print.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <TutorProvider>
        <LastCheckProvider>
          <KeepProvider>
            <App />
          </KeepProvider>
        </LastCheckProvider>
      </TutorProvider>
    </BrowserRouter>
  </StrictMode>,
);
