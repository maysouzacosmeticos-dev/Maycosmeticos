import { useState, useMemo } from 'react';
import { PackageSearch, Plus, Trash2, Edit2, Search, Star, Sparkles, AlertTriangle, Flame } from 'lucide-react';
import { doc, setDoc, addDoc, collection, updateDoc, deleteDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';

interface Props {
  productsList: any[];
  onUpdate: () => void;
  migrateLocalProducts: () => void;
}

const CATEGORIES = [
  'Skincare',
  'Maquiagem',
  'Cabelos',
  'Perfumaria',
  'Corpo & Banho',
  'Kits & Presentes',
  'Acessórios'
];

const FALLBACK_IMAGE = '/logo.jpeg';

async function compressImageToBase64(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas indisponível'));
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/webp', 0.82);
        resolve(dataUrl.split(',')[1]);
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getDaysUntilExpiry(expiryDate?: string): number | null {
  if (!expiryDate) return null;
  const target = new Date(expiryDate + 'T23:59:59').getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
}

export function AdminProducts({ productsList, onUpdate, migrateLocalProducts }: Props) {
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Form states
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newExpiryDate, setNewExpiryDate] = useState('');
  const [newBatchCode, setNewBatchCode] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newCost, setNewCost] = useState('0');
  const [newStock, setNewStock] = useState('10');
  const [newBarcode, setNewBarcode] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isPromotion, setIsPromotion] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [promotionalPrice, setPromotionalPrice] = useState('');
  const [promoPaymentMethod, setPromoPaymentMethod] = useState<'all' | 'pix_only'>('all');
  const [newImage, setNewImage] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [generatingCopy, setGeneratingCopy] = useState(false);

  // Alertas de validade (<= 60 dias)
  const expiringProducts = useMemo(() => {
    return productsList
      .map((p) => ({ product: p, days: getDaysUntilExpiry(p.expiryDate) }))
      .filter((item) => item.days !== null && item.days <= 60 && (item.product.stock ?? 0) > 0)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  }, [productsList]);

  const generateAutoCopy = async () => {
    if (!newName.trim()) {
      alert('Digite primeiro o nome do produto para a IA criar o copywriting.');
      return;
    }
    setGeneratingCopy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai-copy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          name: newName.trim(),
          category: newCategory,
          brand: newBrand,
          price: newPrice
        })
      });
      const data = await res.json();
      if (res.ok && data.copy) {
        setNewDescription(data.copy);
      } else {
        alert(data.error || 'Não foi possível gerar o copywriting agora.');
      }
    } catch {
      alert('Erro de conexão ao gerar copywriting.');
    } finally {
      setGeneratingCopy(false);
    }
  };

  const resetForm = () => {
    setNewName('');
    setNewCategory('');
    setNewBrand('');
    setNewExpiryDate('');
    setNewBatchCode('');
    setNewPrice('');
    setNewCost('0');
    setNewStock('10');
    setNewBarcode('');
    setNewDescription('');
    setIsPromotion(false);
    setIsFeatured(false);
    setPromotionalPrice('');
    setPromoPaymentMethod('all');
    setNewImage(null);
    setEditingId(null);
    setIsAdding(false);
  };

  const handleEdit = (product: any) => {
    setEditingId(product.id);
    setNewName(product.name || '');
    setNewCategory(product.category || '');
    setNewBrand(product.brand || '');
    setNewExpiryDate(product.expiryDate || '');
    setNewBatchCode(product.batchCode || '');
    setNewPrice(product.price?.toString() || '');
    setNewCost(product.cost ? product.cost.toString() : '0');
    setNewStock(product.stock !== undefined ? product.stock.toString() : '0');
    setNewBarcode(product.barcode || '');
    setNewDescription(product.description || '');
    setIsPromotion(Boolean(product.isPromotion));
    setIsFeatured(Boolean(product.isFeatured));
    setPromotionalPrice(product.promotionalPrice ? product.promotionalPrice.toString() : '');
    setPromoPaymentMethod(product.promoPaymentMethod || 'all');
    setIsAdding(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickFlashPromo = async (product: any) => {
    const suggested = Number((product.price * 0.8).toFixed(2));
    const input = window.prompt(
      `Ativar Oferta Relâmpago para "${product.name}" (preço atual R$ ${product.price.toFixed(2)})?\nInforme o preço promocional:`,
      suggested.toFixed(2)
    );
    if (!input) return;
    const promoVal = parseFloat(input);
    if (!Number.isFinite(promoVal) || promoVal <= 0) return;

    await updateDoc(doc(db, 'products', product.id), {
      isPromotion: true,
      promotionalPrice: promoVal
    });
    onUpdate();
    alert(`Oferta ativada para "${product.name}" por R$ ${promoVal.toFixed(2)}!`);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Certeza que deseja apagar este produto?')) {
      await deleteDoc(doc(db, 'products', id));
      onUpdate();
    }
  };

  const handleQuickStockUpdate = async (id: string, newStockVal: number) => {
    const validStock = Math.max(0, newStockVal);
    try {
      await updateDoc(doc(db, 'products', id), { stock: validStock });
      onUpdate();
    } catch (error) {
      console.error('Erro ao atualizar estoque:', error);
      alert('Erro ao atualizar estoque no banco de dados.');
    }
  };

  const handleToggleFeatured = async (product: any) => {
    try {
      await updateDoc(doc(db, 'products', product.id), { isFeatured: !product.isFeatured });
      onUpdate();
    } catch (error) {
      console.error('Erro ao alterar destaque:', error);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    try {
      let imageUrl = '';
      if (newImage) {
        const compressedBase64 = await compressImageToBase64(newImage);
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ imageBase64: compressedBase64 })
        });
        const data = await res.json();
        if (!res.ok || !data.url) {
          alert(data.error || 'Falha no upload da imagem. Verifique a variável IMGBB_API_KEY na Vercel.');
          setUploading(false);
          return;
        }
        imageUrl = data.url;
      }

      const productData: Record<string, any> = {
        name: newName.trim(),
        category: newCategory.trim(),
        brand: newBrand.trim(),
        expiryDate: newExpiryDate || null,
        batchCode: newBatchCode.trim() || null,
        price: parseFloat(newPrice),
        cost: parseFloat(newCost) || 0,
        description: newDescription,
        isPromotion,
        isFeatured,
        promotionalPrice: isPromotion ? parseFloat(promotionalPrice) : null,
        promoPaymentMethod: isPromotion ? promoPaymentMethod : 'all',
        stock: parseInt(newStock, 10) || 0,
        barcode: newBarcode.trim()
      };

      if (imageUrl) productData.image = imageUrl;

      if (editingId) {
        await setDoc(doc(db, 'products', editingId), productData, { merge: true });
        alert('Produto atualizado!');
      } else {
        if (!imageUrl) productData.image = FALLBACK_IMAGE;
        await addDoc(collection(db, 'products'), productData);
        alert('Produto adicionado!');
      }

      resetForm();
      onUpdate();
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar produto.');
    } finally {
      setUploading(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return productsList.filter(
      (product) =>
        (product.name || '').toLowerCase().includes(q) ||
        (product.category || '').toLowerCase().includes(q) ||
        (product.brand || '').toLowerCase().includes(q) ||
        (product.barcode && product.barcode.includes(searchTerm))
    );
  }, [productsList, searchTerm]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {productsList.length === 0 && (
        <button onClick={migrateLocalProducts} style={{ padding: '15px', background: '#ff9800', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', boxShadow: 'var(--shadow-card)' }}>
          Mágica: Copiar 38 Produtos Iniciais para o Banco de Dados
        </button>
      )}

      {/* Alerta de Validade (FEFO Cosméticos) */}
      {expiringProducts.length > 0 && (
        <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#9a3412', fontWeight: 700 }}>
            <AlertTriangle size={20} /> Atenção à Validade ({expiringProducts.length} produto(s) vencendo em até 60 dias)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {expiringProducts.map(({ product, days }) => (
              <div key={product.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', background: '#fff', padding: '10px 12px', borderRadius: '10px', border: '1px solid #ffedd5' }}>
                <div style={{ fontSize: '0.88rem' }}>
                  <strong>{product.name}</strong> —{' '}
                  <span style={{ color: (days ?? 0) <= 0 ? '#dc2626' : '#c2410c', fontWeight: 700 }}>
                    {(days ?? 0) <= 0 ? 'VENCIDO' : `Vence em ${days} dia(s)`}
                  </span>{' '}
                  ({product.stock} un. em estoque)
                </div>
                {!product.isPromotion && (days ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => handleQuickFlashPromo(product)}
                    style={{ background: 'var(--color-berry)', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Flame size={14} /> Transformar em Oferta
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Formulário */}
      {isAdding ? (
        <div style={{ background: '#fff', padding: '20px', borderRadius: '14px', boxShadow: 'var(--shadow-card)', border: '2px solid var(--color-gold)' }}>
          <h3 style={{ margin: '0 0 15px 0' }}>{editingId ? '✏️ Editar Produto' : '+ Adicionar Novo Produto'}</h3>
          <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <div>
              <label style={{ fontWeight: 'bold' }}>Nome do Produto:</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} required style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ fontWeight: 'bold' }}>Categoria:</label>
                <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} style={inputStyle}>
                  <option value="">Selecionar categoria...</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontWeight: 'bold' }}>Marca (Opcional):</label>
                <input type="text" placeholder="Ex: Natura, Boticário, Eudora..." value={newBrand} onChange={(e) => setNewBrand(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontWeight: 'bold' }}>Validade (Opcional):</label>
                <input type="date" value={newExpiryDate} onChange={(e) => setNewExpiryDate(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontWeight: 'bold' }}>Lote (Opcional):</label>
                <input type="text" placeholder="Ex: L2026A" value={newBatchCode} onChange={(e) => setNewBatchCode(e.target.value)} style={inputStyle} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '4px' }}>
                <label style={{ fontWeight: 'bold', color: 'var(--color-gold-dark)' }}>📝 Descrição &amp; Copywriting do Produto:</label>
                <button
                  type="button"
                  disabled={generatingCopy}
                  onClick={generateAutoCopy}
                  style={{ background: 'var(--color-espresso)', color: '#fff', border: 'none', padding: '7px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Sparkles size={14} /> {generatingCopy ? 'Gerando com IA...' : 'Gerar Copywriting com IA'}
                </button>
              </div>
              <textarea
                rows={6}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Descreva os benefícios, modo de uso e diferenciais deste cosmético..."
                style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '120px' }}>
                <label style={{ fontWeight: 'bold' }}>Custo (R$):</label>
                <input type="number" step="0.01" value={newCost} onChange={(e) => setNewCost(e.target.value)} required style={inputStyle} />
              </div>
              <div style={{ flex: 1, minWidth: '120px' }}>
                <label style={{ fontWeight: 'bold' }}>Preço Venda (R$):</label>
                <input type="number" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} required style={inputStyle} />
              </div>
              <div style={{ flex: 1, minWidth: '100px' }}>
                <label style={{ fontWeight: 'bold' }}>Estoque:</label>
                <input type="number" value={newStock} onChange={(e) => setNewStock(e.target.value)} style={inputStyle} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '220px', background: '#fff8e1', padding: '12px 15px', borderRadius: '8px', border: '1px solid #ffe082', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <input type="checkbox" id="featuredToggle" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} style={{ width: '20px', height: '20px', cursor: 'pointer' }} />
                <label htmlFor="featuredToggle" style={{ fontWeight: 'bold', color: '#b45309', cursor: 'pointer', margin: 0 }}>⭐ Destacar Produto no Topo da Loja?</label>
              </div>

              <div style={{ flex: 1, minWidth: '220px', background: '#fff3e0', padding: '12px 15px', borderRadius: '8px', border: '1px solid #ffe0b2' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: isPromotion ? '15px' : '0' }}>
                  <input type="checkbox" id="promoToggle" checked={isPromotion} onChange={(e) => setIsPromotion(e.target.checked)} style={{ width: '20px', height: '20px', cursor: 'pointer' }} />
                  <label htmlFor="promoToggle" style={{ fontWeight: 'bold', color: '#e65100', cursor: 'pointer', margin: 0 }}>🔥 Ativar Promoção / Oferta Relâmpago?</label>
                </div>

                {isPromotion && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '10px' }}>
                    <div>
                      <label style={{ fontWeight: 'bold', color: '#e65100', display: 'block', marginBottom: '5px' }}>Preço Promocional (R$):</label>
                      <input type="number" step="0.01" value={promotionalPrice} onChange={(e) => setPromotionalPrice(e.target.value)} required style={{ ...inputStyle, borderColor: '#ffcc80' }} />
                    </div>
                    <div>
                      <label style={{ fontWeight: 'bold', color: '#e65100', display: 'block', marginBottom: '5px' }}>Forma de Pagamento da Oferta:</label>
                      <select value={promoPaymentMethod} onChange={(e) => setPromoPaymentMethod(e.target.value as 'all' | 'pix_only')} style={{ ...inputStyle, borderColor: '#ffcc80' }}>
                        <option value="all">Aceitar todos os métodos (Cartão, Pix, Whats)</option>
                        <option value="pix_only">Apenas PIX (Bloquear Cartão)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label style={{ fontWeight: 'bold' }}>Código de Barras (Opcional):</label>
              <input type="text" value={newBarcode} onChange={(e) => setNewBarcode(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={{ fontWeight: 'bold' }}>{editingId ? 'Nova Foto (Opcional — otimizada automaticamente em WebP):' : 'Foto do Produto (otimizada automaticamente em WebP):'}</label>
              <input type="file" accept="image/*" onChange={(e) => setNewImage(e.target.files ? e.target.files[0] : null)} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
              <button type="button" onClick={resetForm} style={{ padding: '12px', background: '#eee', border: 'none', borderRadius: '8px', cursor: 'pointer', flex: 1, fontWeight: 'bold', color: '#555' }}>Cancelar</button>
              <button type="submit" disabled={uploading} style={{ padding: '12px', background: 'var(--color-espresso)', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', flex: 2, fontWeight: 'bold' }}>
                {uploading ? 'Otimizando e enviando...' : 'Salvar Produto'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}><PackageSearch /> Estoque ({productsList.length})</h2>
            <button onClick={() => setIsAdding(true)} style={{ background: 'var(--color-espresso)', color: 'white', border: 'none', padding: '10px 16px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Plus size={18} /> Novo Produto
            </button>
          </div>

          <div style={{ position: 'relative', width: '100%' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#888' }} />
            <input
              type="text"
              placeholder="Buscar produto por nome, categoria, marca ou código de barras..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ ...inputStyle, paddingLeft: '38px', marginTop: 0 }}
            />
          </div>
        </div>
      )}

      {/* Lista de Produtos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '12px' }}>
        {filteredProducts.map((product) => {
          const daysToExpire = getDaysUntilExpiry(product.expiryDate);
          return (
            <div key={product.id} style={{ background: '#fff', borderRadius: '12px', boxShadow: 'var(--shadow-card)', padding: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img
                src={product.image || FALLBACK_IMAGE}
                alt={product.name}
                style={{ width: '64px', height: '64px', objectFit: 'contain', background: '#f8f7f6', border: '1px solid var(--admin-border)', padding: '4px', borderRadius: '10px', flexShrink: 0 }}
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ margin: '0 0 4px 0', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', wordBreak: 'break-word' }}>
                  {product.name}
                  {product.isFeatured && <span style={{ background: '#fff8e1', color: '#b45309', padding: '2px 6px', borderRadius: '10px', fontSize: '0.65rem', fontWeight: 'bold', border: '1px solid #fde68a' }}>⭐ DESTAQUE</span>}
                  {product.isPromotion && <span style={{ background: '#ffebee', color: '#c62828', padding: '2px 6px', borderRadius: '10px', fontSize: '0.65rem', fontWeight: 'bold' }}>OFERTA</span>}
                </h4>

                {(product.category || product.brand) && (
                  <div style={{ fontSize: '0.72rem', color: '#6b5350', fontWeight: 600, marginBottom: '3px' }}>
                    {[product.category, product.brand].filter(Boolean).join(' • ')}
                  </div>
                )}

                {daysToExpire !== null && daysToExpire <= 60 && (
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: daysToExpire <= 0 ? '#dc2626' : '#c2410c', marginBottom: '3px' }}>
                    ⏰ {daysToExpire <= 0 ? 'Produto vencido' : `Validade: ${daysToExpire}d`}
                  </div>
                )}

                {product.isPromotion ? (
                  <div>
                    <span style={{ textDecoration: 'line-through', color: '#999', fontSize: '0.85rem', marginRight: '6px' }}>R$ {product.price.toFixed(2)}</span>
                    <span style={{ color: '#c62828', fontWeight: 'bold', fontSize: '1.1rem' }}>R$ {product.promotionalPrice?.toFixed(2)}</span>
                  </div>
                ) : (
                  <p style={{ margin: 0, color: 'var(--color-gold-dark)', fontWeight: 'bold', fontSize: '1rem' }}>R$ {product.price.toFixed(2)}</p>
                )}

                {product.cost > 0 && (
                  <div style={{ background: '#f5f7fa', padding: '4px 6px', borderRadius: '6px', marginTop: '4px', fontSize: '0.75rem' }}>
                    <span style={{ color: '#666' }}>Custo: R$ {product.cost.toFixed(2)}</span><br />
                    <span style={{ color: '#2e7d32', fontWeight: 'bold' }}>
                      Lucro: R$ {(product.price - product.cost).toFixed(2)} ({Math.round(((product.price - product.cost) / product.price) * 100)}%)
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.8rem', color: '#555', fontWeight: 'bold' }}>Estoque:</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    <button type="button" onClick={() => handleQuickStockUpdate(product.id, (product.stock || 0) - 1)} style={{ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid #ccc', background: '#f5f5f5', cursor: 'pointer', fontWeight: 'bold' }}>-</button>
                    <input type="number" value={product.stock ?? 0} onChange={(e) => handleQuickStockUpdate(product.id, parseInt(e.target.value, 10) || 0)} style={{ width: '48px', textAlign: 'center', padding: '4px 2px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '0.85rem', fontWeight: 'bold' }} />
                    <button type="button" onClick={() => handleQuickStockUpdate(product.id, (product.stock || 0) + 1)} style={{ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid #ccc', background: '#f5f5f5', cursor: 'pointer', fontWeight: 'bold' }}>+</button>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#888' }}>un.</span>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0 }}>
                <button onClick={() => handleToggleFeatured(product)} title={product.isFeatured ? 'Remover dos Destaques' : 'Marcar como Destaque'} style={{ background: product.isFeatured ? '#fff8e1' : '#f5f5f5', color: product.isFeatured ? '#f59e0b' : '#999', border: '1px solid ' + (product.isFeatured ? '#f59e0b' : '#ddd'), padding: '8px', borderRadius: '8px', cursor: 'pointer' }}>
                  <Star size={16} fill={product.isFeatured ? '#f59e0b' : 'none'} />
                </button>
                <button onClick={() => handleEdit(product)} title="Editar produto" style={{ background: '#e3f2fd', color: '#1565c0', border: 'none', padding: '8px', borderRadius: '8px', cursor: 'pointer' }}><Edit2 size={16} /></button>
                <button onClick={() => handleDelete(product.id)} title="Excluir produto" style={{ background: '#ffebee', color: '#c62828', border: 'none', padding: '8px', borderRadius: '8px', cursor: 'pointer' }}><Trash2 size={16} /></button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const inputStyle = { width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #ccc', marginTop: '4px', fontSize: '0.9rem', boxSizing: 'border-box' as const };
