import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Storefront from './Storefront';
import { ProtectedRoute } from './components/ProtectedRoute';

const Admin = lazy(() => import('./Admin'));
const Login = lazy(() => import('./Login'));
const PDV = lazy(() => import('./PDV'));

function PageLoader() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '12px',
      background: 'var(--color-rose-light, #fdf8fa)',
      color: 'var(--color-text, #4a2c2a)'
    }}>
      <div className="spinner-ring" />
      <p style={{ margin: 0, fontWeight: 500 }}>Carregando...</p>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Storefront />} />
          <Route path="/produto/:productId" element={<Storefront />} />
          <Route path="/login" element={<Login />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <Admin />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pdv"
            element={
              <ProtectedRoute>
                <PDV />
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
