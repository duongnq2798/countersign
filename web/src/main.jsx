import { createRoot } from 'react-dom/client';
import '@fontsource-variable/funnel-display';
import '@fontsource-variable/geist';
import './style.css';
import './stage.css';
import './site.css';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<App />);
