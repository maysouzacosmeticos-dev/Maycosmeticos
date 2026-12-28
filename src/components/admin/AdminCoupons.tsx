import { useState, useEffect } from 'react';
import { Tag, Plus, Trash2, CheckCircle, XCircle } from 'lucide-react';
import { collection, getDocs, doc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';

interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder?: number;
  maxUses?: number;
  usedCount?: number;
  expiresAt?: string;
  active: boolean;
}

export function AdminCoupons() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);

  const [code, setCode] = useState('');
  const [type, setType] = useState<'percent' | 'fixed'>('percent');
  const [value, setValue] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchCoupons = async () => {
    try {
      const snap = await getDocs(collection(db, 'coupons'));
      const list: Coupon[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
      setCoupons(list.sort((a, b) => a.code.localeCompare(b.code)));
    } catch (e) {
      console.error('Erro ao carregar cupons:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const numValue = parseFloat(value);
    if (!cleanCode || !Number.isFinite(numValue) || numValue <= 0) {
      alert('Informe um código válido (ex: MAY10) e um valor de desconto maior que zero.');
      return;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, 'coupons', cleanCode), {
        code: cleanCode,
        type,
        value: numValue,
        minOrder: minOrder ? parseFloat(minOrder) : 0,
        maxUses: maxUses ? parseInt(maxUses, 10) : 0,
        usedCount: 0,
        expiresAt: expiresAt || null,
        active: true,
        createdAt: new Date().toISOString()
      });
      setCode('');
      setValue('');
      setMinOrder('');
      setMaxUses('');
      setExpiresAt('');
      fetchCoupons();
      alert(`Cupom ${cleanCode} criado com sucesso!`);
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar cupom.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: Coupon) => {
    await updateDoc(doc(db, 'coupons', c.id), { active: !c.active });
    fetchCoupons();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Excluir o cupom ${id}?`)) return;
    await deleteDoc(doc(db, 'coupons', id));
    fetchCoupons();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Tag /> Cupons de Desconto Reais
      </h2>

      <form onSubmit={handleCreate} style={{ background: '#fff', padding: '20px', borderRadius: '14px', boxShadow: 'var(--shadow-card)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#333' }}>+ Criar Novo Cupom</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
          <div>
            <label style={labelStyle}>Código do Cupom *</label>
            <input type="text" placeholder="Ex: MAY10" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Tipo de Desconto</label>
            <select value={type} onChange={(e) => setType(e.target.value as 'percent' | 'fixed')} style={inputStyle}>
              <option value="percent">Porcentagem (%)</option>
              <option value="fixed">Valor Fixo (R$)</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Valor ({type === 'percent' ? '%' : 'R$'}) *</label>
            <input type="number" step="0.01" placeholder={type === 'percent' ? '10' : '15.00'} value={value} onChange={(e) => setValue(e.target.value)} required style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Pedido Mínimo (R$)</label>
            <input type="number" step="0.01" placeholder="Opcional" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Limite de Usos</label>
            <input type="number" placeholder="Ilimitado" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Validade</label>
            <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} style={inputStyle} />
          </div>
        </div>
        <button type="submit" disabled={saving} style={{ alignSelf: 'flex-start', background: 'var(--color-espresso, #4a2c2a)', color: '#fff', border: 'none', padding: '12px 20px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Plus size={18} /> {saving ? 'Salvando...' : 'Criar Cupom'}
        </button>
      </form>

      {loading ? (
        <p>Carregando cupons...</p>
      ) : coupons.length === 0 ? (
        <div style={{ background: '#fff', padding: '24px', borderRadius: '14px', textAlign: 'center', color: '#666' }}>
          Nenhum cupom cadastrado ainda. Crie códigos como <strong>BEMVINDA10</strong> ou <strong>VIP15</strong> para suas clientes aplicarem direto na sacola!
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
          {coupons.map((c) => (
            <div key={c.id} style={{ background: '#fff', padding: '16px', borderRadius: '14px', boxShadow: 'var(--shadow-card)', borderLeft: `5px solid ${c.active ? '#15803d' : '#9ca3af'}`, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '1.15rem', letterSpacing: '1px', color: 'var(--color-espresso)' }}>{c.code}</strong>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: c.active ? '#dcfce7' : '#f3f4f6', color: c.active ? '#166534' : '#4b5563' }}>
                  {c.active ? 'ATIVO' : 'PAUSADO'}
                </span>
              </div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--color-gold-dark)' }}>
                {c.type === 'percent' ? `${c.value}% OFF` : `R$ ${c.value.toFixed(2)} OFF`}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#666' }}>
                Usos: <strong>{c.usedCount || 0}</strong>{c.maxUses ? ` / ${c.maxUses}` : ' (ilimitado)'}
                {c.minOrder ? ` • Mín: R$ ${c.minOrder.toFixed(2)}` : ''}
                {c.expiresAt ? ` • Até ${new Date(c.expiresAt + 'T23:59:59').toLocaleDateString('pt-BR')}` : ''}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                <button onClick={() => toggleActive(c)} style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid #ddd', background: '#f9fafb', cursor: 'pointer', fontWeight: 600, fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                  {c.active ? <><XCircle size={15} /> Pausar</> : <><CheckCircle size={15} /> Ativar</>}
                </button>
                <button onClick={() => handleDelete(c.id)} style={{ padding: '8px 12px', borderRadius: '8px', border: 'none', background: '#fee2e2', color: '#b91c1c', cursor: 'pointer' }} title="Excluir cupom">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const labelStyle = { display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#555', marginBottom: '4px' };
const inputStyle = { width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '0.92rem', boxSizing: 'border-box' as const };
