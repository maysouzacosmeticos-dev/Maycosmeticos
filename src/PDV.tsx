import { useState, useEffect, useRef, useMemo } from 'react';
import { collection, addDoc, updateDoc, doc, getDoc, increment, writeBatch, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import type { Product } from './data/products';
import { generatePixPayload } from './utils/generatePix';
import { Receipt } from './components/Receipt';
import { shareReceiptToWhatsApp } from './utils/generateReceipt';
import { Search, Camera, Trash2, Plus, Minus, CreditCard, Banknote, Smartphone, Calendar, X, CheckCircle2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BottomNav } from './components/BottomNav';

const FALLBACK_IMAGE = '/logo.jpeg';

const getEffectivePrice = (product: Product) =>
  product.isPromotion && product.promotionalPrice && product.promotionalPrice > 0
    ? product.promotionalPrice
    : product.price;

const playBeep = () => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1046;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // Silencioso
  }
};

export default function PDV() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Pix' | 'Cartão' | 'Dinheiro' | 'A Prazo'>('Pix');
  const [installments, setInstallments] = useState(1);
  const [partialPayment, setPartialPayment] = useState<string>('');
  const [discount, setDiscount] = useState<string>('');
  const [finalizing, setFinalizing] = useState(false);

  const [customersList, setCustomersList] = useState<any[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');

  const [pixKey, setPixKey] = useState('');
  const [pixPayload, setPixPayload] = useState('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);

  // Sincronização em tempo real do estoque e clientes com o site
  useEffect(() => {
    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      const items: Product[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() } as Product));
      setProducts(items.sort((a, b) => a.name.localeCompare(b.name)));
    });

    const unsubCustomers = onSnapshot(collection(db, 'customers'), (snap) => {
      const items: any[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      setCustomersList(items);
    });

    getDoc(doc(db, 'settings', 'store'))
      .then((snap) => {
        if (snap.exists()) setPixKey(snap.data().pixKey || '');
      })
      .catch(() => {});

    return () => {
      unsubProducts();
      unsubCustomers();
    };
  }, []);

  // Leitor de código de barras USB/Bluetooth
  const barcodeBuffer = useRef('');
  const lastKeyTime = useRef(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const now = Date.now();
      if (now - lastKeyTime.current > 50) barcodeBuffer.current = '';
      if (e.key === 'Enter') {
        if (barcodeBuffer.current.length > 3) {
          handleScan(barcodeBuffer.current);
          barcodeBuffer.current = '';
        }
      } else if (e.key.length === 1) {
        barcodeBuffer.current += e.key;
      }
      lastKeyTime.current = now;
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [products]);

  const handleScan = (scannedCode: string) => {
    const matched = products.find((p) => p.barcode === scannedCode);
    if (matched) {
      addToCart(matched);
      playBeep();
    } else {
      alert(`Produto com código ${scannedCode} não encontrado.`);
    }
  };

  const startCameraScanner = () => {
    setIsScannerOpen(true);
    setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        const html5QrcodeScanner = new Html5Qrcode('reader');
        scannerRef.current = html5QrcodeScanner;
        await html5QrcodeScanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          (decodedText) => {
            handleScan(decodedText);
            stopCameraScanner();
          },
          () => {}
        );
      } catch (err) {
        console.error('Erro ao iniciar câmera:', err);
        alert('Não foi possível acessar a câmera.');
        setIsScannerOpen(false);
      }
    }, 300);
  };

  const stopCameraScanner = () => {
    if (scannerRef.current) {
      scannerRef.current
        .stop()
        .then(() => {
          scannerRef.current = null;
          setIsScannerOpen(false);
        })
        .catch(() => setIsScannerOpen(false));
    } else {
      setIsScannerOpen(false);
    }
  };

  const addToCart = (product: Product) => {
    if (product.stock !== undefined && product.stock <= 0) {
      alert('Atenção: Este produto está com estoque zerado.');
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (product.stock !== undefined && existing.quantity >= product.stock) {
          alert(`Estoque atual: ${product.stock} unidade(s).`);
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id === id) {
            const newQ = item.quantity + delta;
            return newQ > 0 ? { ...item, quantity: newQ } : null;
          }
          return item;
        })
        .filter(Boolean) as { product: Product; quantity: number }[]
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== id));
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + getEffectivePrice(item.product) * item.quantity, 0),
    [cart]
  );
  const discountVal = parseFloat(discount) || 0;
  const total = Math.max(0, subtotal - discountVal);

  useEffect(() => {
    if (paymentMethod === 'Pix' && pixKey && total > 0) {
      try {
        setPixPayload(generatePixPayload(pixKey, total, 'MayCosmeticos', 'Brasil'));
      } catch {
        setPixPayload('');
      }
    } else {
      setPixPayload('');
    }
  }, [total, pixKey, paymentMethod]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products.slice(0, 24);
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.includes(searchTerm.trim())) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [products, searchTerm]);

  const handleFinalize = async () => {
    if (cart.length === 0 || finalizing) return;
    if (paymentMethod === 'A Prazo' && !customerName.trim()) {
      alert('Para vendas A Prazo / Crediário, informe o Nome do Cliente.');
      return;
    }

    setFinalizing(true);
    try {
      const amountPaid =
        paymentMethod === 'A Prazo'
          ? partialPayment
            ? parseFloat(partialPayment)
            : 0
          : partialPayment
            ? parseFloat(partialPayment)
            : total;

      const debt = Math.max(0, total - amountPaid);
      const status = debt > 0 ? (amountPaid > 0 ? 'parcial' : 'pendente') : 'pago';
      let customerId = '';

      if (customerName.trim()) {
        const existing = customersList.find(
          (c) => c.name.toLowerCase() === customerName.trim().toLowerCase()
        );
        if (existing) {
          customerId = existing.id;
          await updateDoc(doc(db, 'customers', existing.id), {
            totalGasto: increment(amountPaid),
            totalDivida: increment(debt),
            phone: customerPhone || existing.phone || '',
            address: customerAddress || existing.address || '',
            lastPurchase: new Date().toISOString()
          });
        } else {
          const newC = await addDoc(collection(db, 'customers'), {
            name: customerName.trim(),
            totalGasto: amountPaid,
            totalDivida: debt,
            phone: customerPhone,
            address: customerAddress,
            lastPurchase: new Date().toISOString()
          });
          customerId = newC.id;
        }
      }

      await addDoc(collection(db, 'sales'), {
        date: new Date().toISOString(),
        items: cart.map((item) => ({
          id: item.product.id,
          name: item.product.name,
          price: getEffectivePrice(item.product),
          cost: Number(item.product.cost) || 0,
          quantity: item.quantity
        })),
        subtotal,
        discount: discountVal,
        total,
        amountPaid,
        method: paymentMethod,
        source: 'PDV',
        status,
        customerName: customerName.trim(),
        customerId,
        customerPhone,
        customerAddress
      });

      const batch = writeBatch(db);
      for (const item of cart) {
        batch.update(doc(db, 'products', item.product.id), { stock: increment(-item.quantity) });
      }
      await batch.commit();

      if (paymentMethod === 'A Prazo') {
        alert(`Venda A Prazo registrada! Saldo devedor: R$ ${debt.toFixed(2)}.`);
      }

      await shareReceiptToWhatsApp('receipt-container', customerName || 'Cliente');

      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setPaymentMethod('Pix');
      setInstallments(1);
      setPartialPayment('');
      setDiscount('');
      setPixPayload('');
    } catch (e) {
      console.error('Erro ao registrar venda:', e);
      alert('Erro ao registrar venda no banco de dados.');
    } finally {
      setFinalizing(false);
    }
  };

  return (
    <div style={{ background: 'var(--admin-bg)', minHeight: '100vh', color: 'var(--admin-ink)' }}>
      {/* Top Bar PDV — Espresso Veludo & Champagne */}
      <header style={{ background: '#1a1312', borderBottom: '1px solid rgba(228, 195, 155, 0.18)', padding: '14px 20px', position: 'sticky', top: 0, zIndex: 20, color: '#ffffff' }}>
        <div style={{ maxWidth: '1320px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img src="/logo.jpeg" alt="May Cosméticos" style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid #c69a67' }} />
            <div>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', fontWeight: 600, margin: 0, color: '#ffffff' }}>
                PDV Balcão — May Cosméticos
              </h1>
              <div style={{ fontSize: '0.73rem', color: '#e4c39b', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '1px' }}>
                <span className="live-dot" /> Loja Física sincronizada com o site
              </div>
            </div>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'rgba(250, 247, 245, 0.7)', fontWeight: 500 }}>
            {products.length} produtos cadastrados
          </div>
        </div>
      </header>

      <div className="pdv-layout">
        {/* COLUNA ESQUERDA: Busca, Scanner & Catálogo Rápido */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="admin-card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={17} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-muted)' }} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por nome, categoria ou bipar código de barras..."
                  className="admin-input"
                  style={{ paddingLeft: '38px', paddingRight: searchTerm ? '34px' : '12px' }}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: 'var(--admin-muted)', cursor: 'pointer' }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={isScannerOpen ? stopCameraScanner : startCameraScanner}
                className="admin-btn-primary"
                title="Ler código de barras com a câmera"
              >
                <Camera size={18} />
                <span>Câmera</span>
              </button>
            </div>

            {isScannerOpen && (
              <div style={{ background: '#000', borderRadius: '10px', overflow: 'hidden', marginTop: '12px' }}>
                <div id="reader" style={{ width: '100%' }} />
                <button
                  type="button"
                  onClick={stopCameraScanner}
                  style={{ width: '100%', padding: '10px', background: '#b91c1c', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                >
                  Fechar Câmera
                </button>
              </div>
            )}
          </div>

          {/* Grade de Produtos de Acesso Rápido */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '10px' }}>
            {filteredProducts.map((product) => {
              const effPrice = getEffectivePrice(product);
              const out = product.stock !== undefined && product.stock <= 0;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => addToCart(product)}
                  style={{
                    background: '#ffffff',
                    border: '1px solid var(--admin-border)',
                    borderRadius: '12px',
                    padding: '10px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    opacity: out ? 0.55 : 1
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <img
                      src={product.image || FALLBACK_IMAGE}
                      alt={product.name}
                      style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'contain', background: '#f8f7f6', border: '1px solid var(--admin-border)', padding: '3px', flexShrink: 0 }}
                      onError={(e) => {
                        if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--admin-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {product.name}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: out ? '#b91c1c' : 'var(--admin-muted)' }}>
                        {out ? 'Sem estoque' : `${product.stock ?? 0} em estoque`}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '4px', borderTop: '1px solid #f4f4f5' }} className="tabular-nums">
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--admin-ink)' }}>
                      R$ {effPrice.toFixed(2)}
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--accent-bronze)' }}>+ Adicionar</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* COLUNA DIREITA: Caixa / Comanda */}
        <aside className="admin-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'sticky', top: '82px' }}>
          {/* Cliente */}
          <div style={{ position: 'relative' }}>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--admin-muted)', marginBottom: '5px' }}>
              Cliente {paymentMethod === 'A Prazo' ? '(obrigatório para Crediário)' : '(opcional)'}
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setShowCustomerDropdown(true);
              }}
              onFocus={() => setShowCustomerDropdown(true)}
              onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 180)}
              placeholder="Nome do cliente..."
              className="admin-input"
            />
            {showCustomerDropdown && customerName && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid var(--admin-border)', borderRadius: '10px', zIndex: 50, maxHeight: '160px', overflowY: 'auto', boxShadow: 'var(--shadow-md)', marginTop: '4px' }}>
                {customersList
                  .filter((c) => c.name.toLowerCase().includes(customerName.toLowerCase()))
                  .slice(0, 6)
                  .map((c) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setCustomerName(c.name);
                        setCustomerPhone(c.phone || '');
                        setCustomerAddress(c.address || '');
                        setShowCustomerDropdown(false);
                      }}
                      style={{ padding: '9px 12px', borderBottom: '1px solid #f4f4f5', cursor: 'pointer', fontSize: '0.86rem', display: 'flex', justifyContent: 'space-between' }}
                    >
                      <strong>{c.name}</strong>
                      <span style={{ color: 'var(--admin-muted)', fontSize: '0.78rem' }}>{c.phone || ''}</span>
                    </div>
                  ))}
              </div>
            )}

            {customerName && !showCustomerDropdown && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '8px', marginTop: '8px' }}>
                <input type="tel" placeholder="WhatsApp" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="admin-input" />
                <input type="text" placeholder="Endereço" value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} className="admin-input" />
              </div>
            )}
          </div>

          {/* Itens da Comanda */}
          <div style={{ borderTop: '1px solid var(--admin-border)', paddingTop: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--admin-ink)' }}>
                Itens da Venda ({cart.reduce((s, i) => s + i.quantity, 0)})
              </span>
              {cart.length > 0 && (
                <button type="button" onClick={() => setCart([])} style={{ background: 'none', border: 'none', color: '#b91c1c', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>
                  Limpar
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <p style={{ color: 'var(--admin-muted)', textAlign: 'center', padding: '18px 0', fontSize: '0.84rem' }}>
                Clique nos produtos ao lado ou bipe o código de barras.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '230px', overflowY: 'auto' }}>
                {cart.map((item) => (
                  <div key={item.product.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', background: 'var(--admin-bg)', borderRadius: '10px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.product.name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--admin-muted)' }} className="tabular-nums">
                        R$ {(getEffectivePrice(item.product) * item.quantity).toFixed(2)}
                      </div>
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', background: '#fff', border: '1px solid var(--admin-border)', borderRadius: '8px' }}>
                      <button type="button" onClick={() => updateQuantity(item.product.id, -1)} style={{ width: '28px', height: '28px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Minus size={14} /></button>
                      <span style={{ minWidth: '22px', textAlign: 'center', fontWeight: 600, fontSize: '0.82rem' }}>{item.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(item.product.id, 1)} style={{ width: '28px', height: '28px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plus size={14} /></button>
                    </div>
                    <button type="button" onClick={() => removeFromCart(item.product.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer', padding: '4px' }}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Forma de Pagamento */}
          <div style={{ borderTop: '1px solid var(--admin-border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
              {(
                [
                  { id: 'Pix', icon: <Smartphone size={14} />, label: 'Pix' },
                  { id: 'Cartão', icon: <CreditCard size={14} />, label: 'Cartão' },
                  { id: 'Dinheiro', icon: <Banknote size={14} />, label: 'Dinheiro' },
                  { id: 'A Prazo', icon: <Calendar size={14} />, label: 'A Prazo' }
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  style={{
                    height: '38px',
                    borderRadius: '8px',
                    border: `1px solid ${paymentMethod === m.id ? 'var(--admin-accent)' : 'var(--admin-border)'}`,
                    background: paymentMethod === m.id ? 'var(--admin-accent)' : '#fff',
                    color: paymentMethod === m.id ? '#fff' : 'var(--admin-ink)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px'
                  }}
                >
                  {m.icon} {m.label}
                </button>
              ))}
            </div>

            {paymentMethod === 'Cartão' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--admin-muted)' }}>Parcelas:</label>
                <select value={installments} onChange={(e) => setInstallments(Number(e.target.value))} className="admin-input" style={{ flex: 1 }}>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                    <option key={n} value={n}>{n}x</option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-muted)', marginBottom: '4px' }}>Desconto (R$)</label>
                <input type="number" step="0.01" placeholder="0,00" value={discount} onChange={(e) => setDiscount(e.target.value)} className="admin-input" />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-muted)', marginBottom: '4px' }}>Entrada / Parcial (R$)</label>
                <input type="number" step="0.01" placeholder="Opcional" value={partialPayment} onChange={(e) => setPartialPayment(e.target.value)} className="admin-input" />
              </div>
            </div>

            {paymentMethod === 'Pix' && pixPayload && total > 0 && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '12px', borderRadius: '10px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#166534', marginBottom: '8px' }}>QR Code Pix para o cliente escanear</div>
                <div style={{ background: '#fff', padding: '8px', display: 'inline-block', borderRadius: '8px' }}>
                  <QRCodeSVG value={pixPayload} size={132} />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: '8px', borderTop: '1px solid var(--admin-border)' }} className="tabular-nums">
              <span style={{ fontSize: '0.86rem', color: 'var(--admin-muted)', fontWeight: 600 }}>Total a pagar</span>
              <span style={{ fontSize: '1.55rem', fontWeight: 700, color: 'var(--admin-ink)' }}>R$ {total.toFixed(2)}</span>
            </div>

            <button
              type="button"
              onClick={handleFinalize}
              disabled={cart.length === 0 || finalizing}
              style={{
                width: '100%',
                height: '46px',
                borderRadius: '10px',
                border: 'none',
                background: cart.length > 0 ? '#15803d' : '#d4d4d8',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.92rem',
                cursor: cart.length > 0 ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <CheckCircle2 size={18} />
              {finalizing ? 'Registrando venda...' : 'Finalizar Venda & Emitir Recibo'}
            </button>
          </div>
        </aside>
      </div>

      <Receipt
        customerName={customerName}
        items={cart.map((item) => {
          const unit = getEffectivePrice(item.product);
          return {
            id: item.product.id,
            description: item.product.name,
            quantity: item.quantity,
            unitPrice: unit,
            totalPrice: unit * item.quantity
          };
        })}
        date={new Date().toLocaleDateString('pt-BR')}
        paymentMethod={paymentMethod}
        installments={installments}
        totalAmount={total}
        partialPayment={partialPayment}
        discount={discount}
      />
      <BottomNav />
    </div>
  );
}
