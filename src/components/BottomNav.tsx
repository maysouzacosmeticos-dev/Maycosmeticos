import { ShoppingBag, LayoutDashboard, Store } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { auth } from '../firebase';
import { onAuthStateChanged, type User } from 'firebase/auth';

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading || !user) return null;

  const isActive = (path: string) => location.pathname === path;

  const navItemStyle = (path: string) => ({
    flex: 1,
    minHeight: '56px',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    color: isActive(path) ? '#e4c39b' : 'rgba(250, 247, 245, 0.62)',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '8px 0',
    transition: 'color 0.2s'
  });

  return (
    <nav
      aria-label="Navegação administrativa"
      style={{
        position: 'fixed',
        bottom: 0, left: 0, right: 0,
        background: '#1a1312',
        borderTop: '1px solid rgba(228, 195, 155, 0.18)',
        display: 'flex',
        justifyContent: 'space-around',
        paddingBottom: 'env(safe-area-inset-bottom)',
        zIndex: 1200,
        boxShadow: '0 -6px 20px rgba(0, 0, 0, 0.22)'
      }}
    >
      <button style={navItemStyle('/pdv')} onClick={() => navigate('/pdv')} aria-current={isActive('/pdv') ? 'page' : undefined}>
        <ShoppingBag size={22} style={{ marginBottom: '3px' }} />
        <span style={{ fontSize: '0.75rem', fontWeight: isActive('/pdv') ? 700 : 500 }}>Caixa (PDV)</span>
      </button>

      <button style={navItemStyle('/admin')} onClick={() => navigate('/admin')} aria-current={isActive('/admin') ? 'page' : undefined}>
        <LayoutDashboard size={22} style={{ marginBottom: '3px' }} />
        <span style={{ fontSize: '0.75rem', fontWeight: isActive('/admin') ? 700 : 500 }}>Gestão</span>
      </button>

      <button style={navItemStyle('/')} onClick={() => navigate('/')} aria-current={isActive('/') ? 'page' : undefined}>
        <Store size={22} style={{ marginBottom: '3px' }} />
        <span style={{ fontSize: '0.75rem', fontWeight: isActive('/') ? 700 : 500 }}>Loja Online</span>
      </button>
    </nav>
  );
}
