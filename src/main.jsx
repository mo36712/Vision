import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

// Bittet iOS, den lokalen Speicher nicht von selbst zu räumen (falls unterstützt)
try {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
} catch {
  // egal
}

createRoot(document.getElementById('root')).render(<App />);
