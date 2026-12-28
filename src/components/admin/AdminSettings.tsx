import { useState, useEffect } from 'react';
import { Settings, Smartphone, Bell, Phone, ShieldCheck } from 'lucide-react';
import { doc, getDoc, setDoc, deleteField } from 'firebase/firestore';
import { db } from '../../firebase';

export function AdminSettings() {
  const [pixKey, setPixKey] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [publicSnap, privateSnap] = await Promise.all([
          getDoc(doc(db, "settings", "store")),
          getDoc(doc(db, "settings_private", "telegram"))
        ]);

        if (publicSnap.exists()) {
          const data = publicSnap.data();
          setPixKey(data.pixKey || '');
          setWhatsapp(data.whatsapp || '');
          // Fallback legado se ainda não migrado para settings_private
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
      // Salva apenas dados públicos em settings/store e limpa campos sensíveis legados
      await setDoc(doc(db, "settings", "store"), {
        pixKey: pixKey.trim(),
        whatsapp: whatsapp.replace(/\D/g, ''),
        telegramToken: deleteField(),
        telegramChatId: deleteField()
      }, { merge: true });

      // Salva credenciais do Telegram em coleção privada (acesso apenas Admin)
      await setDoc(doc(db, "settings_private", "telegram"), {
        telegramToken: telegramToken.trim(),
        telegramChatId: telegramChatId.trim()
      }, { merge: true });

      alert("Configurações salvas com segurança! As credenciais do Telegram foram isoladas em área privada.");
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>Carregando configurações...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '800px' }}>
      <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Settings /> Configurações da Loja
      </h2>

      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ background: '#fff', padding: '20px', borderRadius: '12px', boxShadow: 'var(--shadow-card)', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <h3 style={{ margin: 0, color: '#333' }}>Informações Públicas de Contato e Pagamento</h3>

          <div>
            <label style={{ fontWeight: 'bold', color: '#555', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '5px' }}>
              <Smartphone size={16} /> Chave Pix (Para QR Code Automático)
            </label>
            <input
              type="text"
              value={pixKey}
              onChange={e => setPixKey(e.target.value)}
              style={inputStyle}
              placeholder="Ex: CNPJ, Email ou Celular"
            />
          </div>

          <div>
            <label style={{ fontWeight: 'bold', color: '#555', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '5px' }}>
              <Phone size={16} /> Número do WhatsApp (Receber Pedidos)
            </label>
            <input
              type="text"
              value={whatsapp}
              onChange={e => setWhatsapp(e.target.value)}
              style={inputStyle}
              placeholder="Ex: 5575988071066 (Apenas números)"
            />
          </div>
        </div>

        <div style={{ background: '#fff', padding: '20px', borderRadius: '12px', boxShadow: 'var(--shadow-card)', display: 'flex', flexDirection: 'column', gap: '15px', border: '1px solid #e0f2fe' }}>
          <h3 style={{ margin: 0, color: '#333', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Bell size={20} color="#0088cc" /> Notificações Privadas pelo Telegram
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '10px 12px', borderRadius: '8px', fontSize: '0.85rem' }}>
            <ShieldCheck size={18} style={{ flexShrink: 0 }} />
            <span>Armazenado em documento privado (<code>settings_private/telegram</code>), invisível para visitantes da vitrine.</span>
          </div>

          <div>
            <label style={{ fontWeight: 'bold', color: '#555', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '5px' }}>
              Token do Bot
            </label>
            <input
              type="password"
              value={telegramToken}
              onChange={e => setTelegramToken(e.target.value)}
              style={inputStyle}
              placeholder="Ex: 123456789:ABCdefGHIjklmNOPqrsTUVwxyz..."
            />
          </div>

          <div>
            <label style={{ fontWeight: 'bold', color: '#555', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '5px' }}>
              Seu Chat ID
            </label>
            <input
              type="text"
              value={telegramChatId}
              onChange={e => setTelegramChatId(e.target.value)}
              style={inputStyle}
              placeholder="Ex: 123456789"
            />
          </div>
        </div>

        <button type="submit" disabled={saving} style={{ background: 'var(--color-espresso, #4a2c2a)', color: 'white', border: 'none', padding: '15px', borderRadius: '10px', fontWeight: 'bold', fontSize: '1.05rem', cursor: 'pointer', boxShadow: 'var(--shadow-card)' }}>
          {saving ? 'Salvando...' : 'Salvar Configurações'}
        </button>
      </form>
    </div>
  );
}

const inputStyle = { width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '15px', boxSizing: 'border-box' as const };
