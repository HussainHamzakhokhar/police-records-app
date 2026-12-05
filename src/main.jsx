import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { LangProvider } from './i18n';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LangProvider>
      <App />
    </LangProvider>
  </React.StrictMode>,
);
