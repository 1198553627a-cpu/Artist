import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { I18nProvider } from './i18n';
import { AuthProvider } from './auth';
import App from './App';
import AdminApp from './admin/AdminApp';
import './styles.css';

function isAdminLocation() {
  const hash = location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  return hash === 'admin' || hash.startsWith('admin/') || /\/admin\/?$/.test(location.pathname);
}

function Root() {
  const [adminRoute, setAdminRoute] = useState(isAdminLocation());
  useEffect(() => {
    const onHashChange = () => setAdminRoute(isAdminLocation());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return adminRoute ? <AdminApp /> : <App />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </I18nProvider>
  </React.StrictMode>
);
