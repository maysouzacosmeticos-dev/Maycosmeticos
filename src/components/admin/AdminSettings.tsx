import { useState, useEffect } from 'react';
import { Smartphone, Bell, Phone, ShieldCheck, MapPin, Clock, Store } from 'lucide-react';
import { doc, getDoc, setDoc, deleteField } from 'firebase/firestore';
import { db } from '../../firebase';

export function AdminSettings() {
  const [pixKey, setPixKey] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeHours, setStoreHours] = useState('');
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [publicSnap, privateSnap] = await Promise.all([
          getDoc(doc(db, 'settings', 'store')),
          getDoc(doc(db, 'settings_private', 'telegram'))
        ]);

        if (publicSnap.exists()) {
          const data = publicSnap.data();
          setPixKey(data.pixKey || '');
          setWhatsapp(data.whatsapp || '');
          setStoreAddress(data.storeAddress || '');
          setStoreHours(data.storeHours || '');
          if (!privateSnap.exists()) {
            setTelegramToken(data.telegramToken || '');
            setTelegramChatId(data.telegramChatId || '');
          }
        }

        if (privateSnap.exists()) {
          const priv = privateSnap.data();
          setTelegramToken(priv.telegramToken || '');
          setTelegramChatId(priv.telegramChatId || '');
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'settings', 'store'),
        {
          pixKey: pixKey.trim(),
          whatsapp: whatsapp.replace(/\D/g, ''),
          storeAddress: storeAddress.trim(),
          storeHours: storeHours.trim(),
          telegramToken: deleteField(),
          telegramChatId: deleteField()
        },
        { merge: true }
      );

      await setDoc(
        doc(db, 'settings_private', 'telegram'),
        {
          telegramToken: telegramToken.trim(),
          telegramChatId: telegramChatId.trim()
        },
        { merge: true }
      );

      alert('Configurações salvas com sucesso! Os dados da loja física já foram atualizados no site.');
    } catch (e) {
      console.error(e);
      alert('Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div style={{ color: 'var(--admin-muted)' }}>Carregando configurações...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '780px' }}>
      <div className="admin-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="admin-page-title">Configurações</h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.84rem', color: 'var(--admin-muted)' }}>
            Dados da loja física, pagamentos e notificações privadas.
          </p>
        </div>
      </div>

      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Loja Física */}
        <div className="admin-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Store size={17} /> Loja Física &amp; Retirada
          </h3>
          <div>
            <label style={labelStyle}><MapPin size={14} /> Endereço da Loja Física (exibido na vitrine e na opção Retirar na Loja)</label>
            <input
              type="text"
              value={storeAddress}
              onChange={(e) => setStoreAddress(e.target.value)}
              className="admin-input"
              placeholder="Ex: Rua Principal, 123 — Centro"
            />
          </div>
          <div>
            <label style={labelStyle}><Clock size={14} /> Horário de Funcionamento</label>
            <input
              type="text"
              value={storeHours}
              onChange={(e) => setStoreHours(e.target.value)}
              className="admin-input"
              placeholder="Ex: Seg a Sáb • 09h às 19h"
            />
          </div>
        </div>

        {/* Pagamento e Contato */}
        <div className="admin-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 600 }}>Contato &amp; Pagamento</h3>
          <div>
            <label style={labelStyle}><Smartphone size={14} /> Chave Pix (QR Code automático no site e PDV)</label>
            <input
              type="text"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              className="admin-input"
              placeholder="CPF, CNPJ, E-mail ou Celular"
            />
          </div>
          <div>
            <label style={labelStyle}><Phone size={14} /> WhatsApp da Loja (apenas números com DDI 55)</label>
            <input
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              className="admin-input"
              placeholder="5575988071066"
            />
          </div>
        </div>

        {/* Telegram */}
        <div className="admin-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={17} /> Notificações Privadas (Telegram)
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '10px 12px', borderRadius: '8px', fontSize: '0.82rem' }}>
            <ShieldCheck size={16} style={{ flexShrink: 0 }} />
            <span>Armazenado em área privada (<code>settings_private/telegram</code>), inacessível para visitantes.</span>
          </div>
          <div>
            <label style={labelStyle}>Token do Bot</label>
            <input type="password" value={telegramToken} onChange={(e) => setTelegramToken(e.target.value)} className="admin-input" placeholder="123456789:ABC..." />
          </div>
          <div>
            <label style={labelStyle}>Chat ID</label>
            <input type="text" value={telegramChatId} onChange={(e) => setTelegramChatId(e.target.value)} className="admin-input" placeholder="123456789" />
          </div>
        </div>

        <button type="submit" disabled={saving} className="admin-btn-primary" style={{ alignSelf: 'flex-start', height: '44px', padding: '0 24px' }}>
          {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </form>
    </div>
  );
}

const labelStyle = {
  fontWeight: 600,
  fontSize: '0.8rem',
  color: 'var(--admin-muted)',
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  marginBottom: '6px'
};
