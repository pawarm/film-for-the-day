import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles.css';

// The app used to keep an optional TMDB key; don't leave one behind.
if (import.meta.env.MODE !== 'pages-preview') {
  try {
    localStorage.removeItem('fftd_tmdb_api_key');
  } catch {
    // private mode
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
