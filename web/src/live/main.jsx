import { createRoot } from 'react-dom/client';
import '@fontsource-variable/funnel-display';
import '@fontsource-variable/geist';
import '../style.css';
import '../stage.css';
import './live.css';
import Live from './Live.jsx';
import { boot } from '../app/net.js';
boot().finally(() => createRoot(document.getElementById('root')).render(<Live />));
