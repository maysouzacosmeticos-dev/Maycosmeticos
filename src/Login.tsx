import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from './firebase';
import { Lock } from 'lucide-react';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      navigate('/admin', { replace: true });
    } catch (err) {
      console.error('Login error:', err);
      setError('E-mail ou senha incorretos. Verifique seus dados e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'var(--color-rose-light)' }}>
      <div style={{ background: '#fff', padding: '32px', borderRadius: '20px', boxShadow: 'var(--shadow-glass)', width: '100%', maxWidth: '400px', border: '1px solid #f2e4ea' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '24px' }}>
          <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'var(--color-rose-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-espresso, #4a2c2a)', marginBottom: '12px' }}>
            <Lock size={24} />
          </div>
          <h2 style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-espresso, #4a2c2a)', textAlign: 'center', margin: 0, fontSize: '1.6rem' }}>
            May Cosméticos Admin
          </h2>
          <p style={{ margin: '6px 0 0', color: '#6b5350', fontSize: '0.9rem' }}>Área restrita de gestão & PDV</p>
        </div>
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {error && (
            <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: '10px', textAlign: 'center', fontSize: '0.88rem', fontWeight: 500 }}>
              {error}
            </div>
          )}
          <div>
            <label htmlFor="admin-email" style={{ fontWeight: 600, fontSize: '0.9rem', color: '#4a2c2a', display: 'block', marginBottom: '6px' }}>E-mail</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid #e5d5dc', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
          <div>
            <label htmlFor="admin-password" style={{ fontWeight: 600, fontSize: '0.9rem', color: '#4a2c2a', display: 'block', marginBottom: '6px' }}>Senha</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid #e5d5dc', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            style={{ padding: '14px', background: 'var(--color-espresso, #4a2c2a)', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '1rem', cursor: submitting ? 'wait' : 'pointer', marginTop: '6px', opacity: submitting ? 0.7 : 1 }}
          >
            {submitting ? 'Entrando...' : 'Entrar no Painel'}
          </button>
        </form>
      </div>
    </div>
  );
}
