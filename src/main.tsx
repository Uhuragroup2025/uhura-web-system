import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ClientScheduleWindow } from './components/taskflow/projects/ClientScheduleWindow';
import { isClientScheduleWindow } from './components/taskflow/projects/clientScheduleBridge';
import { ColoniaLiveWindow } from './components/taskflow/onboarding/ColoniaLiveWindow';
import { isColoniaLiveWindow } from './components/taskflow/onboarding/welcome';
import './index.css';

// «Cronograma y acuerdos» en pestaña propia (?app=eco&cronograma=1): solo esa vista, sin el resto de ECO
// «La Colonia en vivo» en pestaña propia (?app=eco&colonia-vivo=1): pantalla para proyectar el día del lanzamiento
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isClientScheduleWindow() ? <ClientScheduleWindow /> : isColoniaLiveWindow() ? <ColoniaLiveWindow /> : <App />}
  </React.StrictMode>
);
