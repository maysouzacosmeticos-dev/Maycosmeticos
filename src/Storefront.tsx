import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { products as localProducts } from './data/products';
import type { Product } from './data/products';
import { collection, getDocs, doc, setDoc, increment, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { generatePixPayload } from './utils/generatePix';
import { QRCodeSVG } from 'qrcode.react';
import { BottomNav } from './components/BottomNav';
import {
  ShoppingBag,
  Search,
  X,
  Sparkles,
  Flame,
  ShieldCheck,
  CreditCard,
  MessageCircle,
  QrCode,
  Share2,
  Trash2,
  Plus,
  Minus,
  Check,
  Tag,
  ArrowLeft,
  Truck
} from 'lucide-react';

interface CartItem {
  product: Product;
  quantity: number;
}

interface ToastState {
  message: string;
  type?: 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface AppliedCoupon {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder?: number;
}

const FALLBACK_IMAGE = '/logo.jpeg';
const CART_STORAGE_KEY = 'may_cosmeticos_cart_v1';
const CUSTOMER_STORAGE_KEY = 'may_cosmeticos_customer_v1';

const normalizeText = (text: string) =>
  (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const formatPhoneMask = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const getEffectivePrice = (product: Product) =>
  product.isPromotion && product.promotionalPrice && product.promotionalPrice > 0
    ? product.promotionalPrice
    : product.price;

const getDiscountPercent = (product: Product) => {
  if (!product.isPromotion || !product.promotionalPrice || product.price <= 0) return 0;
  return Math.round(((product.price - product.promotionalPrice) / product.price) * 100);
};

export default function Storefront() {
  const { productId } = useParams<{ productId?: string }>();
  const navigate = useNavigate();

  // Persistência segura do carrinho
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [customerInfo, setCustomerInfo] = useState<{ name: string; phone: string; address: string }>(() => {
    try {
      const saved = localStorage.getItem(CUSTOMER_STORAGE_KEY);
      return saved ? JSON.parse(saved) : { name: '', phone: '', address: '' };
    } catch {
      return { name: '', phone: '', address: '' };
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);
  const [storeProducts, setStoreProducts] = useState<Product[]>(localProducts);
  const [loading, setLoading] = useState(true);
  const [pixKey, setPixKey] = useState('');
  const [pixPayload, setPixPayload] = useState('');
  const [pixCopied, setPixCopied] = useState(false);
  const [pixOrderCreated, setPixOrderCreated] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'cart' | 'customer' | 'pix'>('cart');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'pix' | 'cartao' | 'whatsapp' | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState('5575988071066');

  // Filtros e busca
  const [showPromosOnly, setShowPromosOnly] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [sortOrder, setSortOrder] = useState<'destaques' | 'nome_asc' | 'nome_desc' | 'preco_asc' | 'preco_desc'>('destaques');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal de detalhes
  const [selectedProductDetails, setSelectedProductDetails] = useState<Product | null>(null);
  const [modalQty, setModalQty] = useState(1);

  // Cupom de desconto real
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((nextToast: ToastState) => {
    setToast(nextToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Persistir carrinho e cliente
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage indisponível
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customerInfo));
    } catch {
      // Storage indisponível
    }
  }, [customerInfo]);

  // Lock de scroll e tecla Esc para modais/drawer
  useEffect(() => {
    const isModalOpen = isCartOpen || Boolean(selectedProductDetails);
    document.body.style.overflow = isModalOpen ? 'hidden' : '';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedProductDetails) {
          setSelectedProductDetails(null);
          if (productId) navigate('/', { replace: true });
        } else if (isCartOpen) {
          setIsCartOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCartOpen, selectedProductDetails, productId, navigate]);

  // Carregar produtos, configurações e registrar visita
  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const querySnapshot = await getDocs(collection(db, 'products'));
        const items: Product[] = [];
        querySnapshot.forEach((d) => {
          items.push({ id: d.id, ...d.data() } as Product);
        });
        if (items.length > 0) {
          setStoreProducts(items);
        }
      } catch {
        console.warn('Usando catálogo local de fallback.');
      } finally {
        setLoading(false);
      }
    };

    const fetchSettings = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'settings', 'store'));
        if (docSnap.exists()) {
          const data = docSnap.data();
          setPixKey(data.pixKey || '');
          if (data.whatsapp) setWhatsappNumber(data.whatsapp);
        }
      } catch {
        // Silencioso
      }
    };

    const trackVisit = async () => {
      if (!localStorage.getItem('may_cosmeticos_visited')) {
        try {
          const analyticsRef = doc(db, 'analytics', 'visits');
          await setDoc(analyticsRef, { count: increment(1) }, { merge: true });
          localStorage.setItem('may_cosmeticos_visited', 'true');
        } catch {
          // Silencioso
        }
      }
    };

    fetchProducts();
    fetchSettings();
    trackVisit();
  }, []);

  // Deep Link /produto/:productId
  useEffect(() => {
    if (!productId || storeProducts.length === 0) return;
    const found = storeProducts.find((p) => p.id === productId);
    if (found) {
      setSelectedProductDetails(found);
      setModalQty(1);
    }
  }, [productId, storeProducts]);

  const openProductDetails = (product: Product) => {
    setSelectedProductDetails(product);
    setModalQty(1);
    navigate(`/produto/${product.id}`, { replace: false });
  };

  const closeProductDetails = () => {
    setSelectedProductDetails(null);
    if (productId) navigate('/', { replace: true });
  };

  const addToCart = (product: Product, qtyToAdd: number = 1) => {
    if (product.stock !== undefined && product.stock <= 0) {
      showToast({ message: 'Este produto está esgotado no momento.', type: 'error' });
      return;
    }

    let limitReached = false;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      const currentQty = existing ? existing.quantity : 0;
      const desiredQty = currentQty + qtyToAdd;

      if (product.stock !== undefined && desiredQty > product.stock) {
        limitReached = true;
        return prev;
      }

      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: desiredQty } : item
        );
      }
      return [...prev, { product, quantity: qtyToAdd }];
    });

    if (limitReached) {
      showToast({
        message: `Temos apenas ${product.stock} unidade(s) disponível(is) deste item.`,
        type: 'error'
      });
    } else {
      setPixOrderCreated(false);
      showToast({
        message: `"${product.name}" adicionado à sacola!`,
        actionLabel: 'Ver sacola',
        onAction: () => {
          setCheckoutMode('cart');
          setIsCartOpen(true);
        }
      });
    }
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== id));
    setPixOrderCreated(false);
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) => {
      const target = prev.find((item) => item.product.id === id);
      if (!target) return prev;

      const nextQty = target.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((item) => item.product.id !== id);
      }
      if (delta > 0 && target.product.stock !== undefined && nextQty > target.product.stock) {
        showToast({
          message: `Limite de estoque atingido (${target.product.stock} un.).`,
          type: 'error'
        });
        return prev;
      }
      return prev.map((item) =>
        item.product.id === id ? { ...item, quantity: nextQty } : item
      );
    });
    setPixOrderCreated(false);
  };

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + getEffectivePrice(item.product) * item.quantity, 0),
    [cart]
  );

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || cartSubtotal <= 0) return 0;
    if (appliedCoupon.minOrder && cartSubtotal < appliedCoupon.minOrder) return 0;
    if (appliedCoupon.type === 'percent') {
      return Math.min(cartSubtotal, (cartSubtotal * appliedCoupon.value) / 100);
    }
    return Math.min(cartSubtotal, appliedCoupon.value);
  }, [appliedCoupon, cartSubtotal]);

  const cartTotal = Math.max(0, Number((cartSubtotal - couponDiscount).toFixed(2)));
  const cartItemCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const hasPixOnlyPromo = useMemo(
    () => cart.some((item) => item.product.isPromotion && item.product.promoPaymentMethod === 'pix_only'),
    [cart]
  );

  // Categorias dinâmicas
  const categories = useMemo(() => {
    const set = new Set<string>();
    storeProducts.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return ['Todos', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [storeProducts]);

  const promoProducts = useMemo(
    () => storeProducts.filter((p) => p.isPromotion),
    [storeProducts]
  );

  // Filtro e ordenação memoizados (busca tolerante a acentos)
  const displayProducts = useMemo(() => {
    const base = showPromosOnly ? promoProducts : storeProducts;
    const query = normalizeText(searchTerm.trim());

    const filtered = base.filter((p) => {
      if (selectedCategory !== 'Todos' && (p.category || '').trim() !== selectedCategory) {
        return false;
      }
      if (!query) return true;
      const haystack = normalizeText(
        `${p.name} ${p.description || ''} ${p.category || ''} ${p.brand || ''}`
      );
      return haystack.includes(query);
    });

    return [...filtered].sort((a, b) => {
      const priceA = getEffectivePrice(a);
      const priceB = getEffectivePrice(b);

      if (sortOrder === 'destaques') {
        if (a.isFeatured && !b.isFeatured) return -1;
        if (!a.isFeatured && b.isFeatured) return 1;
        if (a.isPromotion && !b.isPromotion) return -1;
        if (!a.isPromotion && b.isPromotion) return 1;
        return a.name.localeCompare(b.name);
      }
      if (sortOrder === 'nome_asc') return a.name.localeCompare(b.name);
      if (sortOrder === 'nome_desc') return b.name.localeCompare(a.name);
      if (sortOrder === 'preco_asc') return priceA - priceB;
      if (sortOrder === 'preco_desc') return priceB - priceA;
      return 0;
    });
  }, [showPromosOnly, promoProducts, storeProducts, searchTerm, selectedCategory, sortOrder]);

  // Cross-sell: 2 produtos disponíveis que ainda não estão no carrinho
  const crossSellProducts = useMemo(() => {
    const inCartIds = new Set(cart.map((c) => c.product.id));
    return storeProducts
      .filter((p) => !inCartIds.has(p.id) && (p.stock === undefined || p.stock > 0))
      .sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b))
      .slice(0, 2);
  }, [storeProducts, cart]);

  // Aplicar Cupom Real
  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!code) return;
    setCouponLoading(true);
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        showToast({ message: 'Cupom não encontrado.', type: 'error' });
        return;
      }
      const data = snap.data();
      if (data.active === false) {
        showToast({ message: 'Este cupom não está mais ativo.', type: 'error' });
        return;
      }
      if (data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
        showToast({ message: 'Este cupom já expirou.', type: 'error' });
        return;
      }
      if (data.maxUses && (data.usedCount || 0) >= data.maxUses) {
        showToast({ message: 'Limite de usos deste cupom atingido.', type: 'error' });
        return;
      }
      if (data.minOrder && cartSubtotal < Number(data.minOrder)) {
        showToast({
          message: `Pedido mínimo de R$ ${Number(data.minOrder).toFixed(2)} para este cupom.`,
          type: 'error'
        });
        return;
      }
      setAppliedCoupon({
        code,
        type: data.type === 'percent' ? 'percent' : 'fixed',
        value: Number(data.value) || 0,
        minOrder: data.minOrder ? Number(data.minOrder) : undefined
      });
      setCouponInput('');
      showToast({ message: `Cupom ${code} aplicado com sucesso!` });
    } catch {
      showToast({ message: 'Erro ao validar cupom.', type: 'error' });
    } finally {
      setCouponLoading(false);
    }
  };

  // Compartilhar produto (Deep Link)
  const handleShareProduct = async (product: Product) => {
    const url = `${window.location.origin}/produto/${product.id}`;
    const text = `Olha esse produto incrível na May Cosméticos: ${product.name} por R$ ${getEffectivePrice(product).toFixed(2)}!`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${product.name} | May Cosméticos`, text, url });
        return;
      } catch {
        // Usuário cancelou
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast({ message: 'Link do produto copiado!' });
    } catch {
      showToast({ message: 'Não foi possível copiar o link.', type: 'error' });
    }
  };

  const handleStartCheckout = (method: 'pix' | 'cartao' | 'whatsapp') => {
    if (cart.length === 0) return;
    setSelectedPaymentMethod(method);
    setCheckoutMode('customer');
  };

  const handleProceedPayment = async () => {
    const cleanPhone = customerInfo.phone.replace(/\D/g, '');
    if (!customerInfo.name.trim() || cleanPhone.length < 10) {
      showToast({ message: 'Informe seu nome e um WhatsApp válido com DDD.', type: 'error' });
      return;
    }

    if (selectedPaymentMethod === 'pix' && pixOrderCreated && pixPayload) {
      setCheckoutMode('pix');
      return;
    }

    setIsCheckoutLoading(true);
    try {
      const apiMethod =
        selectedPaymentMethod === 'cartao'
          ? 'InfinitePay'
          : selectedPaymentMethod === 'pix'
            ? 'Pix'
            : 'WhatsApp';

      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: apiMethod,
          customerInfo,
          couponCode: appliedCoupon?.code || null,
          items: cart.map((item) => ({
            id: item.product.id,
            quantity: item.quantity
          }))
        })
      });

      const data = await response.json();

      if (!response.ok) {
        showToast({ message: data.error || 'Erro ao iniciar pedido.', type: 'error' });
        return;
      }

      const confirmedTotal = typeof data.total === 'number' ? data.total : cartTotal;

      if (selectedPaymentMethod === 'cartao') {
        const checkoutUrl = data.url || data.link || data.checkout_url;
        if (checkoutUrl) {
          setCart([]);
          setAppliedCoupon(null);
          window.location.href = checkoutUrl;
        } else {
          showToast({ message: 'Não foi possível gerar o link de pagamento.', type: 'error' });
        }
      } else if (selectedPaymentMethod === 'pix') {
        if (!pixKey) {
          showToast({ message: 'Chave Pix indisponível. Finalize pelo WhatsApp.', type: 'error' });
          return;
        }
        const payload = generatePixPayload(pixKey, confirmedTotal, 'MayCosmeticos', 'Brasil');
        setPixPayload(payload);
        setPixOrderCreated(true);
        setCheckoutMode('pix');
      } else if (selectedPaymentMethod === 'whatsapp') {
        handleWhatsAppOrder(false);
      }
    } catch {
      showToast({ message: 'Erro de conexão ao processar pedido. Tente novamente.', type: 'error' });
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const handleWhatsAppOrder = (paidViaPix = false) => {
    if (cart.length === 0) return;

    let message = paidViaPix
      ? 'Olá May Cosméticos! Acabei de realizar um pagamento via PIX. Segue meu pedido (enviarei o comprovante em seguida):\n\n'
      : 'Olá May Cosméticos! Gostaria de finalizar o seguinte pedido:\n\n';

    cart.forEach((item) => {
      const price = getEffectivePrice(item.product);
      message += `• ${item.quantity}x ${item.product.name} — R$ ${(price * item.quantity).toFixed(2)}\n`;
    });

    if (appliedCoupon && couponDiscount > 0) {
      message += `\nCupom: *${appliedCoupon.code}* (-R$ ${couponDiscount.toFixed(2)})`;
    }
    message += `\n*Total: R$ ${cartTotal.toFixed(2)}*\n\n`;
    message += `Nome: ${customerInfo.name}\nWhatsApp: ${customerInfo.phone}`;
    if (customerInfo.address) message += `\nEndereço: ${customerInfo.address}`;

    const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');

    setCart([]);
    setAppliedCoupon(null);
    setPixOrderCreated(false);
    setIsCartOpen(false);
    setCheckoutMode('cart');
    showToast({ message: 'Pedido enviado para o WhatsApp!' });
  };

  const renderProductCard = (product: Product, index: number) => {
    const discountPct = getDiscountPercent(product);
    const effectivePrice = getEffectivePrice(product);
    const isOutOfStock = product.stock !== undefined && product.stock <= 0;
    const isLowStock = product.stock !== undefined && product.stock > 0 && product.stock <= 3;

    return (
      <article key={product.id} className="product-card">
        <button
          type="button"
          className="product-image-btn"
          onClick={() => openProductDetails(product)}
          aria-label={`Ver detalhes de ${product.name}`}
        >
          {product.isPromotion && discountPct > 0 ? (
            <span className="card-badge promo">-{discountPct}% OFF</span>
          ) : product.isPromotion ? (
            <span className="card-badge promo">OFERTA</span>
          ) : product.isFeatured ? (
            <span className="card-badge featured">★ DESTAQUE</span>
          ) : null}

          {isLowStock && (
            <span className="card-stock-pill">
              Últimas {product.stock} un.
            </span>
          )}

          <img
            src={product.image || FALLBACK_IMAGE}
            alt={product.name}
            width={300}
            height={300}
            loading={index < 4 ? 'eager' : 'lazy'}
            decoding="async"
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.src.endsWith(FALLBACK_IMAGE)) {
                target.src = FALLBACK_IMAGE;
              }
            }}
          />
        </button>

        <div className="product-info">
          {product.category && (
            <span className="product-category-tag">{product.category}</span>
          )}
          <button
            type="button"
            className="product-title-btn"
            onClick={() => openProductDetails(product)}
          >
            {product.name}
          </button>

          <div className="product-price-row">
            {product.isPromotion && product.promotionalPrice ? (
              <>
                <span className="price-old">R$ {product.price.toFixed(2)}</span>
                <span className="price-current promo">R$ {effectivePrice.toFixed(2)}</span>
              </>
            ) : (
              <span className="price-current">R$ {product.price.toFixed(2)}</span>
            )}
          </div>

          <button
            type="button"
            className="add-to-cart-btn"
            disabled={isOutOfStock}
            onClick={() => addToCart(product)}
          >
            {isOutOfStock ? (
              'Esgotado'
            ) : (
              <>
                <ShoppingBag size={16} /> Adicionar
              </>
            )}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="storefront-container">
      {/* TOAST FEEDBACK */}
      {toast && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className={`toast-pill ${toast.type === 'error' ? 'error' : ''}`}>
            <span>{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="toast-action-btn"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        </div>
      )}

      {/* HEADER */}
      <header className="header">
        <div className="header-content">
          <a
            href="/"
            className="header-logo"
            onClick={(e) => {
              e.preventDefault();
              setShowPromosOnly(false);
              setSelectedCategory('Todos');
              setSearchTerm('');
              navigate('/');
            }}
          >
            <img
              src="/logo.jpeg"
              alt="Logo May Cosméticos"
              width={52}
              height={52}
              className="header-logo-image"
            />
            <div>
              <div className="header-brand-name">May Cosméticos</div>
              <div className="header-subtitle">Beleza &amp; Bem-Estar</div>
            </div>
          </a>

          <div className="header-actions">
            <a
              href="https://www.instagram.com/maycosmeticossouza?igsh=aWVrbm9hNXV6dTBt"
              target="_blank"
              rel="noopener noreferrer"
              className="instagram-pill"
              aria-label="Instagram May Cosméticos"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
              </svg>
              <span>@maycosmeticossouza</span>
            </a>

            <button
              type="button"
              className="cart-toggle-btn"
              onClick={() => {
                setCheckoutMode('cart');
                setIsCartOpen(true);
              }}
              aria-label={`Abrir sacola com ${cartItemCount} itens`}
            >
              <ShoppingBag size={20} />
              {cartItemCount > 0 && <span className="cart-badge">{cartItemCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN */}
      <main className="main-content">
        <section className="hero-banner">
          <div className="hero-eyebrow">
            <Sparkles size={14} /> Curadoria Exclusiva de Beleza
          </div>
          <h1 className="slogan">Floresça a sua melhor versão</h1>
          <p className="hero-subtitle">
            Cosméticos originais, skincare e perfumaria selecionados para a sua rotina de autocuidado. Compre online com Pix, Cartão ou direto pelo WhatsApp.
          </p>
          <div className="hero-trust-row">
            <span className="hero-trust-item"><QrCode size={15} /> Pix Instantâneo</span>
            <span className="hero-trust-item"><CreditCard size={15} /> Cartão Seguro</span>
            <span className="hero-trust-item"><Truck size={15} /> Entrega Rápida</span>
            <span className="hero-trust-item"><ShieldCheck size={15} /> Produtos Originais</span>
          </div>
        </section>

        {/* BANNER DE OFERTAS */}
        {!showPromosOnly && promoProducts.length > 0 && (
          <section className="promo-hero-banner" aria-label="Ofertas Relâmpago">
            <div>
              <h2>Ofertas Especiais da Semana</h2>
              <p>{promoProducts.length} cosmético(s) selecionado(s) com descontos exclusivos por tempo limitado.</p>
            </div>
            <button
              type="button"
              className="promo-hero-btn"
              onClick={() => {
                setShowPromosOnly(true);
                setSelectedCategory('Todos');
              }}
            >
              Ver Ofertas ({promoProducts.length})
            </button>
          </section>
        )}

        {showPromosOnly && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '1.25rem' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-berry)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Flame size={22} /> Ofertas Especiais
            </h2>
            <button
              type="button"
              onClick={() => setShowPromosOnly(false)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                minHeight: '42px',
                padding: '0 18px',
                borderRadius: '999px',
                border: 'none',
                background: 'var(--color-espresso)',
                color: '#fff',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <ArrowLeft size={16} /> Ver Todos os Produtos
            </button>
          </div>
        )}

        {/* BUSCA, ORDENAÇÃO E CHIPS DE CATEGORIAS */}
        <section className="filter-toolbar" aria-label="Busca e filtros">
          <div className="search-sort-row">
            <div className="search-box">
              <Search size={18} className="search-icon" />
              <label htmlFor="store-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
                Buscar cosmético
              </label>
              <input
                id="store-search"
                type="search"
                placeholder="Buscar por nome, marca ou benefício..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpar busca"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <label htmlFor="store-sort" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
              Ordenar produtos
            </label>
            <select
              id="store-sort"
              className="sort-select"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
            >
              <option value="destaques">★ Em Destaque</option>
              <option value="preco_asc">Menor Preço</option>
              <option value="preco_desc">Maior Preço</option>
              <option value="nome_asc">A – Z</option>
              <option value="nome_desc">Z – A</option>
            </select>
          </div>

          <div className="category-chips" role="tablist" aria-label="Categorias">
            {promoProducts.length > 0 && (
              <button
                type="button"
                className={`category-chip promo-chip ${showPromosOnly ? 'active' : ''}`}
                onClick={() => {
                  setShowPromosOnly((prev) => !prev);
                  setSelectedCategory('Todos');
                }}
              >
                <Flame size={14} /> Ofertas ({promoProducts.length})
              </button>
            )}
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-chip ${!showPromosOnly && selectedCategory === cat ? 'active' : ''}`}
                onClick={() => {
                  setShowPromosOnly(false);
                  setSelectedCategory(cat);
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          {!loading && (
            <p style={{ fontSize: '0.82rem', color: 'var(--color-text-light)', margin: 0 }}>
              Exibindo <strong>{displayProducts.length}</strong> produto(s)
              {searchTerm ? ` para "${searchTerm}"` : ''}
            </p>
          )}
        </section>

        {/* GRID DE PRODUTOS OU SKELETON */}
        {loading ? (
          <div className="products-grid" aria-busy="true" aria-label="Carregando produtos">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="skeleton-card">
                <div className="skeleton-box" style={{ width: '100%', aspectRatio: '1 / 1' }} />
                <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="skeleton-box" style={{ height: '16px', width: '80%', borderRadius: '6px' }} />
                  <div className="skeleton-box" style={{ height: '20px', width: '45%', borderRadius: '6px' }} />
                  <div className="skeleton-box" style={{ height: '42px', width: '100%', borderRadius: '12px', marginTop: '6px' }} />
                </div>
              </div>
            ))}
          </div>
        ) : displayProducts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3.5rem 1rem', background: '#fff', borderRadius: '20px', border: '1px solid var(--color-border)' }}>
            <p style={{ fontSize: '1.05rem', color: 'var(--color-text-main)', fontWeight: 600, marginBottom: '12px' }}>
              Nenhum produto encontrado para este filtro.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('Todos');
                setShowPromosOnly(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 22px',
                borderRadius: '999px',
                border: 'none',
                background: 'var(--color-espresso)',
                color: '#fff',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Ver Todo o Catálogo
            </button>
          </div>
        ) : (
          <div className="products-grid">
            {displayProducts.map((product, idx) => renderProductCard(product, idx))}
          </div>
        )}
      </main>

      {/* STICKY CART BAR (QUANDO HÁ ITENS NA SACOLA) */}
      {cartItemCount > 0 && !isCartOpen && !selectedProductDetails && (
        <button
          type="button"
          className="sticky-cart-bar"
          onClick={() => {
            setCheckoutMode('cart');
            setIsCartOpen(true);
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700, fontSize: '0.92rem' }}>
            <ShoppingBag size={18} />
            {cartItemCount} {cartItemCount === 1 ? 'item' : 'itens'} • R$ {cartTotal.toFixed(2)}
          </span>
          <span style={{ background: 'var(--color-gold)', color: 'var(--color-espresso)', padding: '6px 14px', borderRadius: '999px', fontWeight: 700, fontSize: '0.82rem' }}>
            Ver Sacola →
          </span>
        </button>
      )}

      {/* DRAWER DA SACOLA & CHECKOUT */}
      {isCartOpen && (
        <div
          className="cart-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Sacola de compras"
          onClick={() => setIsCartOpen(false)}
        >
          <div className="cart-sidebar" onClick={(e) => e.stopPropagation()}>
            <div className="cart-header">
              <h2>
                {checkoutMode === 'cart'
                  ? `Sua Sacola (${cartItemCount})`
                  : checkoutMode === 'customer'
                    ? 'Seus Dados'
                    : 'Pagamento via Pix'}
              </h2>
              <button
                type="button"
                className="icon-close-btn"
                aria-label="Fechar sacola"
                onClick={() => setIsCartOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            {checkoutMode === 'cart' && (
              <>
                <div className="cart-items">
                  {cart.length === 0 ? (
                    <div className="empty-cart">
                      <ShoppingBag size={42} style={{ opacity: 0.35, marginBottom: '10px' }} />
                      <p style={{ fontWeight: 600 }}>Sua sacola está vazia.</p>
                      <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>Explore nossos cosméticos e adicione seus favoritos!</p>
                    </div>
                  ) : (
                    <>
                      {cart.map((item) => {
                        const unitPrice = getEffectivePrice(item.product);
                        const atMaxStock =
                          item.product.stock !== undefined && item.quantity >= item.product.stock;

                        return (
                          <div key={item.product.id} className="cart-item">
                            <img
                              src={item.product.image || FALLBACK_IMAGE}
                              alt={item.product.name}
                              width={64}
                              height={64}
                              decoding="async"
                              onError={(e) => {
                                if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) {
                                  e.currentTarget.src = FALLBACK_IMAGE;
                                }
                              }}
                            />
                            <div className="item-details">
                              <h4>{item.product.name}</h4>
                              <p>R$ {(unitPrice * item.quantity).toFixed(2)}</p>
                              <div className="quantity-controls">
                                <button
                                  type="button"
                                  aria-label={`Diminuir quantidade de ${item.product.name}`}
                                  onClick={() => updateQuantity(item.product.id, -1)}
                                >
                                  <Minus size={14} />
                                </button>
                                <span style={{ fontWeight: 700, minWidth: '20px', textAlign: 'center' }}>{item.quantity}</span>
                                <button
                                  type="button"
                                  aria-label={`Aumentar quantidade de ${item.product.name}`}
                                  disabled={atMaxStock}
                                  onClick={() => updateQuantity(item.product.id, 1)}
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="remove-item"
                              aria-label={`Remover ${item.product.name}`}
                              onClick={() => removeFromCart(item.product.id)}
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        );
                      })}

                      {/* CUPOM DE DESCONTO */}
                      <div style={{ background: '#fff', padding: '12px', borderRadius: '14px', border: '1px solid var(--color-border)' }}>
                        <label htmlFor="coupon-input" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-espresso)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '8px' }}>
                          <Tag size={14} /> Possui cupom de desconto?
                        </label>
                        {appliedCoupon ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '8px 12px', borderRadius: '10px', color: '#166534', fontSize: '0.85rem', fontWeight: 700 }}>
                            <span>✓ {appliedCoupon.code} (-R$ {couponDiscount.toFixed(2)})</span>
                            <button
                              type="button"
                              onClick={() => setAppliedCoupon(null)}
                              style={{ background: 'none', border: 'none', color: '#991b1b', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}
                            >
                              Remover
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              id="coupon-input"
                              type="text"
                              value={couponInput}
                              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                              placeholder="Digite o código"
                              style={{ flex: 1, minHeight: '40px', padding: '0 12px', borderRadius: '10px', border: '1px solid var(--color-border)', fontSize: '0.88rem', textTransform: 'uppercase' }}
                            />
                            <button
                              type="button"
                              disabled={couponLoading || !couponInput.trim()}
                              onClick={handleApplyCoupon}
                              style={{ minHeight: '40px', padding: '0 14px', borderRadius: '10px', border: 'none', background: 'var(--color-espresso)', color: '#fff', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' }}
                            >
                              {couponLoading ? '...' : 'Aplicar'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* CROSS-SELL */}
                      {crossSellProducts.length > 0 && (
                        <div style={{ marginTop: '6px' }}>
                          <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text-light)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                            ✨ Complete sua rotina
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {crossSellProducts.map((p) => (
                              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#fff', padding: '8px 10px', borderRadius: '12px', border: '1px dashed var(--color-gold)' }}>
                                <img src={p.image || FALLBACK_IMAGE} alt={p.name} width={44} height={44} style={{ width: 44, height: 44, borderRadius: '8px', objectFit: 'cover' }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: '0.82rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-gold-dark)' }}>R$ {getEffectivePrice(p).toFixed(2)}</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addToCart(p)}
                                  style={{ minHeight: '34px', padding: '0 10px', borderRadius: '8px', border: 'none', background: 'var(--color-rose-soft)', color: 'var(--color-espresso)', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
                                >
                                  + Levar
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="cart-footer">
                    {couponDiscount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: '#15803d', fontWeight: 600, marginBottom: '6px' }}>
                        <span>Desconto ({appliedCoupon?.code})</span>
                        <span>- R$ {couponDiscount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="cart-total">
                      <span>Total</span>
                      <span>R$ {cartTotal.toFixed(2)}</span>
                    </div>

                    {hasPixOnlyPromo && (
                      <div style={{ background: '#fffbeb', color: '#92400e', padding: '8px 10px', borderRadius: '10px', fontSize: '0.8rem', marginBottom: '10px', border: '1px solid #fde68a', fontWeight: 600 }}>
                        Oferta exclusiva PIX na sacola: pagamento por cartão indisponível para estes itens.
                      </div>
                    )}

                    <div className="cart-footer-buttons">
                      {!hasPixOnlyPromo && (
                        <button type="button" className="checkout-btn-infinitepay" onClick={() => handleStartCheckout('cartao')}>
                          <CreditCard size={18} /> Pagar com Cartão
                        </button>
                      )}
                      {pixKey && (
                        <button type="button" className="checkout-btn-pix" onClick={() => handleStartCheckout('pix')}>
                          <QrCode size={18} /> Pagar com Pix (QR Code)
                        </button>
                      )}
                      <button type="button" className="checkout-btn" onClick={() => handleStartCheckout('whatsapp')}>
                        <MessageCircle size={18} /> Finalizar pelo WhatsApp
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {checkoutMode === 'customer' && (
              <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, overflowY: 'auto' }}>
                <div style={{ background: '#fff', padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.88rem', color: 'var(--color-text-light)' }}>
                    {cartItemCount} {cartItemCount === 1 ? 'item' : 'itens'} na sacola
                  </span>
                  <strong style={{ color: 'var(--color-espresso)', fontSize: '1.05rem' }}>R$ {cartTotal.toFixed(2)}</strong>
                </div>

                <div>
                  <label htmlFor="checkout-name" style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-espresso)', display: 'block', marginBottom: '5px' }}>
                    Seu Nome Completo *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Ex: Maria Clara"
                    value={customerInfo.name}
                    onChange={(e) => setCustomerInfo({ ...customerInfo, name: e.target.value })}
                    style={{ width: '100%', minHeight: '46px', padding: '0 14px', borderRadius: '10px', border: '1px solid var(--color-border)', fontSize: '0.96rem', background: '#fff' }}
                  />
                </div>

                <div>
                  <label htmlFor="checkout-phone" style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-espresso)', display: 'block', marginBottom: '5px' }}>
                    Seu WhatsApp (com DDD) *
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="(75) 98888-8888"
                    value={customerInfo.phone}
                    onChange={(e) => setCustomerInfo({ ...customerInfo, phone: formatPhoneMask(e.target.value) })}
                    style={{ width: '100%', minHeight: '46px', padding: '0 14px', borderRadius: '10px', border: '1px solid var(--color-border)', fontSize: '0.96rem', background: '#fff' }}
                  />
                </div>

                <div>
                  <label htmlFor="checkout-address" style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-espresso)', display: 'block', marginBottom: '5px' }}>
                    Endereço de Entrega (Opcional)
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    autoComplete="street-address"
                    placeholder="Rua, Número, Bairro..."
                    value={customerInfo.address}
                    onChange={(e) => setCustomerInfo({ ...customerInfo, address: e.target.value })}
                    style={{ width: '100%', minHeight: '46px', padding: '0 14px', borderRadius: '10px', border: '1px solid var(--color-border)', fontSize: '0.96rem', background: '#fff' }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--color-text-light)', background: '#fff', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--color-border)' }}>
                  <ShieldCheck size={18} color="#15803d" style={{ flexShrink: 0 }} />
                  <span>Seus dados são usados apenas para entrega e acompanhamento do seu pedido.</span>
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '12px' }}>
                  <button
                    type="button"
                    className="checkout-btn-infinitepay"
                    disabled={isCheckoutLoading}
                    onClick={handleProceedPayment}
                  >
                    {isCheckoutLoading ? <span className="spinner-small" /> : 'Continuar para Pagamento →'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode('cart')}
                    style={{ minHeight: '42px', background: 'transparent', border: 'none', color: 'var(--color-text-light)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Voltar para a Sacola
                  </button>
                </div>
              </div>
            )}

            {checkoutMode === 'pix' && (
              <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, overflowY: 'auto' }}>
                <p style={{ color: 'var(--color-text-light)', fontSize: '0.9rem', marginBottom: '12px' }}>
                  Escaneie o QR Code no app do seu banco ou copie o código Pix abaixo:
                </p>

                <div style={{ background: '#fff', padding: '14px', borderRadius: '16px', border: '1px solid var(--color-border)', marginBottom: '14px' }}>
                  {pixPayload ? (
                    <QRCodeSVG value={pixPayload} size={190} />
                  ) : (
                    <div style={{ width: 190, height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Gerando...</div>
                  )}
                </div>

                <p style={{ fontWeight: 700, fontSize: '1.2rem', color: 'var(--color-espresso)', marginBottom: '14px' }}>
                  Total: R$ {cartTotal.toFixed(2)}
                </p>

                {pixPayload && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(pixPayload).catch(() => {});
                      setPixCopied(true);
                      showToast({ message: 'Código Pix Copia e Cola copiado!' });
                      setTimeout(() => setPixCopied(false), 3000);
                    }}
                    style={{
                      minHeight: '44px',
                      padding: '0 20px',
                      borderRadius: '10px',
                      border: '1px solid var(--color-border)',
                      background: pixCopied ? '#f0fdf4' : '#fff',
                      color: pixCopied ? '#15803d' : 'var(--color-espresso)',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '20px'
                    }}
                  >
                    {pixCopied ? <><Check size={16} /> Código Copiado!</> : 'Copiar Código Pix'}
                  </button>
                )}

                <div style={{ marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button type="button" className="checkout-btn" onClick={() => handleWhatsAppOrder(true)}>
                    <MessageCircle size={18} /> Já Paguei! Enviar Comprovante
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode('cart')}
                    style={{ minHeight: '40px', background: 'transparent', border: 'none', color: 'var(--color-text-light)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Voltar para a Sacola
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL / BOTTOM-SHEET DE DETALHES DO PRODUTO */}
      {selectedProductDetails && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes de ${selectedProductDetails.name}`}
          onClick={closeProductDetails}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <button
                type="button"
                onClick={() => handleShareProduct(selectedProductDetails)}
                style={{
                  minHeight: '40px',
                  padding: '0 14px',
                  borderRadius: '999px',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-rose-light)',
                  color: 'var(--color-espresso)',
                  fontWeight: 600,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Share2 size={15} /> Compartilhar
              </button>
              <button
                type="button"
                className="icon-close-btn"
                aria-label="Fechar detalhes"
                onClick={closeProductDetails}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ width: '100%', height: '250px', borderRadius: '16px', overflow: 'hidden', position: 'relative', background: '#fafafa', marginBottom: '18px' }}>
              {selectedProductDetails.isPromotion && getDiscountPercent(selectedProductDetails) > 0 && (
                <span className="card-badge promo">-{getDiscountPercent(selectedProductDetails)}% OFF</span>
              )}
              <img
                src={selectedProductDetails.image || FALLBACK_IMAGE}
                alt={selectedProductDetails.name}
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) {
                    e.currentTarget.src = FALLBACK_IMAGE;
                  }
                }}
              />
            </div>

            {selectedProductDetails.category && (
              <span className="product-category-tag" style={{ display: 'block', marginBottom: '4px' }}>
                {selectedProductDetails.category}
                {selectedProductDetails.brand ? ` • ${selectedProductDetails.brand}` : ''}
              </span>
            )}
            <h2 style={{ fontFamily: 'var(--font-heading)', margin: '0 0 8px 0', fontSize: '1.45rem', color: 'var(--color-espresso)' }}>
              {selectedProductDetails.name}
            </h2>

            <div className="product-price-row" style={{ marginBottom: '16px' }}>
              {selectedProductDetails.isPromotion && selectedProductDetails.promotionalPrice ? (
                <>
                  <span className="price-old" style={{ fontSize: '1rem' }}>R$ {selectedProductDetails.price.toFixed(2)}</span>
                  <span className="price-current promo" style={{ fontSize: '1.7rem' }}>R$ {selectedProductDetails.promotionalPrice.toFixed(2)}</span>
                </>
              ) : (
                <span className="price-current" style={{ fontSize: '1.7rem' }}>R$ {selectedProductDetails.price.toFixed(2)}</span>
              )}
            </div>

            <div style={{ background: 'var(--color-rose-light)', border: '1px solid var(--color-border)', padding: '16px', borderRadius: '14px', marginBottom: '18px' }}>
              <h3 style={{ margin: '0 0 8px 0', color: 'var(--color-gold-dark)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.95rem' }}>
                <Sparkles size={16} /> Sobre este Cosmético
              </h3>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--color-text-main)', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
                {selectedProductDetails.description ||
                  'Cuidado intensivo e fórmula enriquecida para realçar a sua beleza natural. Toque aveludado e sensação imediata de maciez e hidratação para a sua rotina de autocuidado.'}
              </p>
            </div>

            {selectedProductDetails.stock !== undefined && selectedProductDetails.stock <= 0 ? (
              <button type="button" className="add-to-cart-btn" disabled>
                Produto Esgotado
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--color-border)', borderRadius: '12px', padding: '4px' }}>
                    <button
                      type="button"
                      aria-label="Diminuir quantidade"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      style={{ width: '36px', height: '36px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-espresso)' }}
                    >
                      <Minus size={16} />
                    </button>
                    <span style={{ minWidth: '28px', textAlign: 'center', fontWeight: 700 }}>{modalQty}</span>
                    <button
                      type="button"
                      aria-label="Aumentar quantidade"
                      disabled={selectedProductDetails.stock !== undefined && modalQty >= selectedProductDetails.stock}
                      onClick={() => setModalQty((q) => q + 1)}
                      style={{ width: '36px', height: '36px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-espresso)' }}
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="add-to-cart-btn"
                    style={{ flex: 1, marginTop: 0, minHeight: '48px' }}
                    onClick={() => {
                      addToCart(selectedProductDetails, modalQty);
                      closeProductDetails();
                    }}
                  >
                    <ShoppingBag size={18} /> Adicionar • R$ {(getEffectivePrice(selectedProductDetails) * modalQty).toFixed(2)}
                  </button>
                </div>

                <button
                  type="button"
                  className="checkout-btn"
                  onClick={() => {
                    const msg = `Olá May! Gostaria de comprar ${modalQty}x *${selectedProductDetails.name}* (R$ ${(getEffectivePrice(selectedProductDetails) * modalQty).toFixed(2)}). Tem disponível?`;
                    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                  }}
                >
                  <MessageCircle size={18} /> Comprar Direto no WhatsApp
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="footer" style={{ paddingBottom: cartItemCount > 0 ? '96px' : '2.5rem' }}>
        <p style={{ fontWeight: 600, color: 'var(--color-espresso)', marginBottom: '4px' }}>
          May Cosméticos — Beleza &amp; Bem-Estar
        </p>
        <p>&copy; {new Date().getFullYear()} May Cosméticos. Todos os direitos reservados.</p>
      </footer>

      <BottomNav />
    </div>
  );
}
