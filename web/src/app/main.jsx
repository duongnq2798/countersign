import { createRoot } from 'react-dom/client';
import '@fontsource-variable/funnel-display';
import '@fontsource-variable/geist';
import '../style.css';
import './app.css';
import App from './App.jsx';
import { boot } from './net.js';
boot().finally(() => createRoot(document.getElementById('root')).render(<App />));
