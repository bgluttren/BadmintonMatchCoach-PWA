import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { I18nProvider } from './i18n';
import { captureInitialLaunchUrl } from './utils/inAppBrowser';
import './index.css';

// Capture full incoming URL (including #match=...) before any effect cleans the hash
captureInitialLaunchUrl();

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
