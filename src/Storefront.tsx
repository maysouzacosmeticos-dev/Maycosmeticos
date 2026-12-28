import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { products as localProducts } from './data/products';
import type { Product } from './data/products';
import { collection, doc, setDoc, increment, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { generatePixPayload } from './utils/generatePix';
import { QRCodeSVG } from 'qrcode.react';
import { BottomNav } from './components/BottomNav';
import {
  ShoppingBag,
  Search,
  X,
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
  ArrowRight,
  MapPin,
  Clock,
  Store,
  Truck,
  Lock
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
  const catalogRef = useRef<HTMLElement | null>(null);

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

  const [deliveryType, setDeliveryType] = useState<'entrega' | 'retirada'>('entrega');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);
  const [storeProducts, setStoreProducts] = useState<Product[]>(localProducts);
  const [loading, setLoading] = useState(true);
  const [isSyncedLive, setIsSyncedLive] = useState(false);

  // Configurações da loja física + pagamento
  const [pixKey, setPixKey] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('5575988071066');
  const [storeAddress, setStoreAddress] = useState('Loja Física May Cosméticos — Retirada disponível no balcão');
  const [storeHours, setStoreHours] = useState('Seg a Sáb • 09h às 19h');

  const [pixPayload, setPixPayload] = useState('');
  const [pixCopied, setPixCopied] = useState(false);
  const [pixOrderCreated, setPixOrderCreated] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'cart' | 'customer' | 'pix'>('cart');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'pix' | 'cartao' | 'whatsapp' | null>(null);

  // Filtros
  const [showPromosOnly, setShowPromosOnly] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [sortOrder, setSortOrder] = useState<'destaques' | 'nome_asc' | 'nome_desc' | 'preco_asc' | 'preco_desc'>('destaques');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleCount, setVisibleCount] = useState(24);

  // Modal de detalhes
  const [selectedProductDetails, setSelectedProductDetails] = useState<Product | null>(null);
  const [modalQty, setModalQty] = useState(1);

  // Cupom
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((nextToast: ToastState) => {
    setToast(nextToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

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

  // Lock scroll + Esc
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

  // SINCRONIZAÇÃO EM TEMPO REAL DO ESTOQUE (Loja Física <-> Site)
  useEffect(() => {
    const unsubProducts = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        const items: Product[] = [];
        snapshot.forEach((d) => items.push({ id: d.id, ...d.data() } as Product));
        if (items.length > 0) {
          setStoreProducts(items);
          setIsSyncedLive(true);

          // Mantém itens do carrinho e modal sincronizados com o estoque real
          const mapById = new Map(items.map((p) => [p.id, p]));
          setCart((prev) =>
            prev
              .map((ci) => {
                const live = mapById.get(ci.product.id);
                if (!live) return ci;
                const maxStock = live.stock !== undefined ? Math.max(0, live.stock) : ci.quantity;
                return { product: live, quantity: Math.min(ci.quantity, maxStock) };
              })
              .filter((ci) => ci.quantity > 0)
          );
          setSelectedProductDetails((prev) => (prev ? mapById.get(prev.id) || prev : null));
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'store'),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setPixKey(data.pixKey || '');
          if (data.whatsapp) setWhatsappNumber(data.whatsapp);
          if (data.storeAddress) setStoreAddress(data.storeAddress);
          if (data.storeHours) setStoreHours(data.storeHours);
        }
      },
      () => {}
    );

    // Track visit
    if (!localStorage.getItem('may_cosmeticos_visited')) {
      setDoc(doc(db, 'analytics', 'visits'), { count: increment(1) }, { merge: true })
        .then(() => localStorage.setItem('may_cosmeticos_visited', 'true'))
        .catch(() => {});
    }

    return () => {
      unsubProducts();
      unsubSettings();
    };
  }, []);

  // Deep link /produto/:productId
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

  const addToCart = (product: Product, qtyToAdd = 1) => {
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
        message: `Disponível em estoque: ${product.stock} unidade(s).`,
        type: 'error'
      });
    } else {
      setPixOrderCreated(false);
      showToast({
        message: `${product.name} adicionado à sacola`,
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
      if (nextQty <= 0) return prev.filter((item) => item.product.id !== id);
      if (delta > 0 && target.product.stock !== undefined && nextQty > target.product.stock) {
        showToast({ message: `Limite de estoque atingido (${target.product.stock} un.).`, type: 'error' });
        return prev;
      }
      return prev.map((item) => (item.product.id === id ? { ...item, quantity: nextQty } : item));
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

  const categories = useMemo(() => {
    const set = new Set<string>();
    storeProducts.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return ['Todos', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [storeProducts]);

  const promoProducts = useMemo(() => storeProducts.filter((p) => p.isPromotion), [storeProducts]);

  const heroShowcaseProducts = useMemo(() => {
    const featured = storeProducts.filter((p) => (p.isFeatured || p.isPromotion) && p.image);
    const pool = featured.length >= 3 ? featured : storeProducts.filter((p) => p.image);
    return pool.slice(0, 3);
  }, [storeProducts]);

  const displayProducts = useMemo(() => {
    const base = showPromosOnly ? promoProducts : storeProducts;
    const query = normalizeText(searchTerm.trim());

    const filtered = base.filter((p) => {
      if (selectedCategory !== 'Todos' && (p.category || '').trim() !== selectedCategory) return false;
      if (!query) return true;
      const haystack = normalizeText(`${p.name} ${p.description || ''} ${p.category || ''} ${p.brand || ''}`);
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

  const crossSellProducts = useMemo(() => {
    const inCartIds = new Set(cart.map((c) => c.product.id));
    return storeProducts
      .filter((p) => !inCartIds.has(p.id) && (p.stock === undefined || p.stock > 0))
      .sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b))
      .slice(0, 2);
  }, [storeProducts, cart]);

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
        showToast({ message: 'Este cupom expirou.', type: 'error' });
        return;
      }
      if (data.maxUses && (data.usedCount || 0) >= data.maxUses) {
        showToast({ message: 'Limite de usos atingido.', type: 'error' });
        return;
      }
      if (data.minOrder && cartSubtotal < Number(data.minOrder)) {
        showToast({ message: `Pedido mínimo de R$ ${Number(data.minOrder).toFixed(2)}.`, type: 'error' });
        return;
      }
      setAppliedCoupon({
        code,
        type: data.type === 'percent' ? 'percent' : 'fixed',
        value: Number(data.value) || 0,
        minOrder: data.minOrder ? Number(data.minOrder) : undefined
      });
      setCouponInput('');
      showToast({ message: `Cupom ${code} aplicado` });
    } catch {
      showToast({ message: 'Erro ao validar cupom.', type: 'error' });
    } finally {
      setCouponLoading(false);
    }
  };

  const handleShareProduct = async (product: Product) => {
    const url = `${window.location.origin}/produto/${product.id}`;
    const text = `${product.name} — R$ ${getEffectivePrice(product).toFixed(2)} na May Cosméticos`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${product.name} | May Cosméticos`, text, url });
        return;
      } catch {
        // Cancelado
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast({ message: 'Link copiado para a área de transferência' });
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
          deliveryType,
          customerInfo: {
            ...customerInfo,
            address: deliveryType === 'retirada' ? `Retirada na Loja Física (${storeAddress})` : customerInfo.address
          },
          couponCode: appliedCoupon?.code || null,
          items: cart.map((item) => ({ id: item.product.id, quantity: item.quantity }))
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
      showToast({ message: 'Erro de conexão. Tente novamente.', type: 'error' });
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const handleWhatsAppOrder = (paidViaPix = false) => {
    if (cart.length === 0) return;

    let message = paidViaPix
      ? 'Olá May Cosméticos, acabei de realizar o pagamento via PIX. Segue o resumo do meu pedido:\n\n'
      : 'Olá May Cosméticos, gostaria de finalizar o meu pedido:\n\n';

    cart.forEach((item) => {
      const price = getEffectivePrice(item.product);
      message += `• ${item.quantity}x ${item.product.name} — R$ ${(price * item.quantity).toFixed(2)}\n`;
    });

    if (appliedCoupon && couponDiscount > 0) {
      message += `\nCupom: ${appliedCoupon.code} (-R$ ${couponDiscount.toFixed(2)})`;
    }
    message += `\nTotal: R$ ${cartTotal.toFixed(2)}\n`;
    message += `Modalidade: ${deliveryType === 'retirada' ? 'Retirar na Loja Física' : 'Entrega'}\n\n`;
    message += `Nome: ${customerInfo.name}\nWhatsApp: ${customerInfo.phone}`;
    if (deliveryType === 'entrega' && customerInfo.address) {
      message += `\nEndereço: ${customerInfo.address}`;
    }

    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');

    setCart([]);
    setAppliedCoupon(null);
    setPixOrderCreated(false);
    setIsCartOpen(false);
    setCheckoutMode('cart');
    showToast({ message: 'Pedido enviado para o WhatsApp' });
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
            <span className="card-badge promo">-{discountPct}%</span>
          ) : product.isPromotion ? (
            <span className="card-badge promo">Oferta</span>
          ) : product.isFeatured ? (
            <span className="card-badge featured">Destaque</span>
          ) : null}

          {isLowStock && (
            <span className="card-stock-pill">Restam {product.stock} un.</span>
          )}

          <img
            src={product.image || FALLBACK_IMAGE}
            alt={product.name}
            width={320}
            height={400}
            loading={index < 4 ? 'eager' : 'lazy'}
            decoding="async"
            onError={(e) => {
              if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
            }}
          />
        </button>

        <div className="product-info">
          {(product.category || product.brand) && (
            <span className="product-category-tag">
              {product.brand || product.category}
            </span>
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
            {isOutOfStock ? 'Indisponível' : 'Adicionar à sacola'}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="storefront-container">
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

      {/* ANNOUNCEMENT BAR */}
      <div className="announcement-bar">
        <span>Retirada grátis na loja física</span>
        <span className="announcement-sep">|</span>
        <span>Estoque sincronizado em tempo real</span>
        <span className="announcement-sep">|</span>
        <span>Pix e Cartão</span>
      </div>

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
            <img src="/logo.jpeg" alt="May Cosméticos" width={44} height={44} className="header-logo-image" />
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
              className="header-link-btn"
              aria-label="Instagram May Cosméticos"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
              </svg>
              <span>Instagram</span>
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
              <ShoppingBag size={17} strokeWidth={1.8} />
              <span>Sacola</span>
              {cartItemCount > 0 && <span className="cart-count-pill">{cartItemCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN */}
      <main className="main-content">
        {/* HERO EDITORIAL DARK LUXURY + MOSAICO VIVO DE PRODUTOS */}
        <section className="hero-editorial">
          <div className="hero-editorial-copy">
            <div className="hero-kicker">
              <span className="live-dot" />
              {isSyncedLive ? 'Estoque sincronizado ao vivo com a loja física' : 'Curadoria de Beleza & Skincare'}
            </div>
            <h1 className="hero-title">Floresça a sua melhor versão</h1>
            <p className="hero-desc">
              Cosméticos originais, skincare e perfumaria selecionados para a sua rotina. Compre online com envio rápido ou retire gratuitamente na nossa loja física.
            </p>
            <div className="hero-cta-row">
              <button
                type="button"
                className="btn-primary-editorial"
                onClick={() => catalogRef.current?.scrollIntoView({ behavior: 'smooth' })}
              >
                Explorar catálogo <ArrowRight size={16} />
              </button>
              {promoProducts.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary-editorial"
                  onClick={() => {
                    setShowPromosOnly(true);
                    setSelectedCategory('Todos');
                    catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  Ofertas da semana ({promoProducts.length})
                </button>
              )}
            </div>
          </div>

          <div className="hero-showcase-panel">
            {heroShowcaseProducts.length >= 3 && (
              <div className="hero-collage">
                <button
                  type="button"
                  className="hero-collage-main"
                  onClick={() => openProductDetails(heroShowcaseProducts[0])}
                >
                  <img
                    src={heroShowcaseProducts[0].image || FALLBACK_IMAGE}
                    alt={heroShowcaseProducts[0].name}
                    loading="eager"
                  />
                  <div className="hero-collage-caption">
                    {heroShowcaseProducts[0].name} · R$ {getEffectivePrice(heroShowcaseProducts[0]).toFixed(2)}
                  </div>
                </button>
                <div className="hero-collage-stack">
                  {heroShowcaseProducts.slice(1, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="hero-collage-mini"
                      onClick={() => openProductDetails(item)}
                    >
                      <img src={item.image || FALLBACK_IMAGE} alt={item.name} loading="eager" />
                      <div className="hero-collage-caption">
                        {item.name} · R$ {getEffectivePrice(item).toFixed(2)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="hero-store-glass">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <MapPin size={14} color="#e4c39b" /> {storeAddress}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={14} color="#e4c39b" /> {storeHours}
              </span>
            </div>
          </div>
        </section>

        {/* TRUST STRIP */}
        <section className="trust-strip" aria-label="Diferenciais da loja">
          <div className="trust-strip-item">
            <div className="trust-strip-icon"><Store size={18} /></div>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>Retire na Loja</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>Grátis no balcão</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <div className="trust-strip-icon"><QrCode size={18} /></div>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>Pix &amp; Cartão</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>Checkout seguro</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <div className="trust-strip-icon"><Truck size={18} /></div>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>Entrega Rápida</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>Envio ágil na região</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <div className="trust-strip-icon"><ShieldCheck size={18} /></div>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>100% Originais</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>Curadoria May</div>
            </div>
          </div>
        </section>

        {/* BANDA CURADA DE OFERTAS */}
        {!loading && !showPromosOnly && !searchTerm && selectedCategory === 'Todos' && promoProducts.length > 0 && (
          <section className="curated-band" aria-label="Ofertas em destaque">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '10px', marginBottom: '1.25rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--accent-burgundy)', marginBottom: '4px' }}>
                  Seleção Especial
                </div>
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', fontWeight: 600, color: 'var(--ink-primary)', lineHeight: 1.1 }}>
                  Ofertas da Semana
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPromosOnly(true)}
                style={{ background: 'none', border: 'none', color: 'var(--ink-primary)', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', textDecoration: 'underline' }}
              >
                Ver todas ({promoProducts.length}) <ArrowRight size={14} />
              </button>
            </div>
            <div className="products-grid">
              {promoProducts.slice(0, 4).map((product, idx) => renderProductCard(product, idx))}
            </div>
          </section>
        )}

        {/* BUSCA, CATEGORIAS E ORDENAÇÃO */}
        <section ref={catalogRef} className="filter-toolbar" aria-label="Busca e filtros">
          <div className="search-sort-row">
            <div className="search-box">
              <Search size={17} strokeWidth={1.75} className="search-icon" />
              <label htmlFor="store-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
                Buscar cosmético
              </label>
              <input
                id="store-search"
                type="search"
                placeholder="Buscar por produto, marca ou benefício..."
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
                  <X size={15} />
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
              <option value="destaques">Ordenar: Destaques</option>
              <option value="preco_asc">Menor preço</option>
              <option value="preco_desc">Maior preço</option>
              <option value="nome_asc">Nome (A–Z)</option>
              <option value="nome_desc">Nome (Z–A)</option>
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
                Ofertas ({promoProducts.length})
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              <span>
                {displayProducts.length} {displayProducts.length === 1 ? 'produto' : 'produtos'}
                {searchTerm ? ` encontrados para "${searchTerm}"` : ''}
              </span>
              {showPromosOnly && (
                <button
                  type="button"
                  onClick={() => setShowPromosOnly(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--ink-primary)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', fontSize: '0.8rem' }}
                >
                  Mostrar todo o catálogo
                </button>
              )}
            </div>
          )}
        </section>

        {/* GRID DE PRODUTOS */}
        {loading ? (
          <div className="products-grid" aria-busy="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="skeleton-card">
                <div className="skeleton-box" style={{ width: '100%', aspectRatio: '4 / 5', borderRadius: '14px' }} />
                <div className="skeleton-box" style={{ height: '14px', width: '75%', borderRadius: '6px' }} />
                <div className="skeleton-box" style={{ height: '18px', width: '40%', borderRadius: '6px' }} />
                <div className="skeleton-box" style={{ height: '40px', width: '100%', borderRadius: '10px' }} />
              </div>
            ))}
          </div>
        ) : displayProducts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '4rem 1rem', background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border-hairline)' }}>
            <p style={{ fontSize: '1rem', color: 'var(--ink-primary)', fontWeight: 500, marginBottom: '14px' }}>
              Nenhum produto encontrado para este filtro.
            </p>
            <button
              type="button"
              className="btn-primary-editorial"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('Todos');
                setShowPromosOnly(false);
              }}
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <>
            <div className="products-grid">
              {displayProducts.slice(0, visibleCount).map((product, idx) => renderProductCard(product, idx))}
            </div>

            {displayProducts.length > visibleCount && (
              <div style={{ textAlign: 'center', marginTop: '2.25rem' }}>
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  style={{
                    minHeight: '46px',
                    padding: '0 28px',
                    borderRadius: '999px',
                    border: '1px solid var(--ink-primary)',
                    background: 'transparent',
                    color: 'var(--ink-primary)',
                    fontWeight: 600,
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  Carregar mais produtos (mostrando {visibleCount} de {displayProducts.length})
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* STICKY CART BAR */}
      {cartItemCount > 0 && !isCartOpen && !selectedProductDetails && (
        <button
          type="button"
          className="sticky-cart-bar"
          onClick={() => {
            setCheckoutMode('cart');
            setIsCartOpen(true);
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600, fontSize: '0.88rem' }} className="tabular-nums">
            <ShoppingBag size={17} />
            {cartItemCount} {cartItemCount === 1 ? 'item' : 'itens'} · R$ {cartTotal.toFixed(2)}
          </span>
          <span style={{ background: '#ffffff', color: 'var(--ink-primary)', padding: '7px 14px', borderRadius: '999px', fontWeight: 600, fontSize: '0.8rem' }}>
            Finalizar
          </span>
        </button>
      )}

      {/* DRAWER SACOLA & CHECKOUT */}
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
                  ? `Sacola (${cartItemCount})`
                  : checkoutMode === 'customer'
                    ? 'Dados do Pedido'
                    : 'Pagamento Pix'}
              </h2>
              <button type="button" className="icon-close-btn" aria-label="Fechar" onClick={() => setIsCartOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {checkoutMode === 'cart' && (
              <>
                <div className="cart-items">
                  {cart.length === 0 ? (
                    <div className="empty-cart">
                      <ShoppingBag size={36} strokeWidth={1.4} style={{ opacity: 0.35, marginBottom: '10px' }} />
                      <p style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>Sua sacola está vazia</p>
                      <p style={{ fontSize: '0.84rem', marginTop: '4px' }}>Adicione produtos para continuar.</p>
                    </div>
                  ) : (
                    <>
                      {cart.map((item) => {
                        const unitPrice = getEffectivePrice(item.product);
                        const atMaxStock = item.product.stock !== undefined && item.quantity >= item.product.stock;

                        return (
                          <div key={item.product.id} className="cart-item">
                            <img
                              src={item.product.image || FALLBACK_IMAGE}
                              alt={item.product.name}
                              width={60}
                              height={72}
                              decoding="async"
                              onError={(e) => {
                                if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
                              }}
                            />
                            <div className="item-details">
                              <h4>{item.product.name}</h4>
                              <p>R$ {(unitPrice * item.quantity).toFixed(2)}</p>
                              <div className="quantity-controls">
                                <button type="button" aria-label="Diminuir" onClick={() => updateQuantity(item.product.id, -1)}>
                                  <Minus size={14} />
                                </button>
                                <span style={{ fontWeight: 600, minWidth: '20px', textAlign: 'center', fontSize: '0.85rem' }}>{item.quantity}</span>
                                <button type="button" aria-label="Aumentar" disabled={atMaxStock} onClick={() => updateQuantity(item.product.id, 1)}>
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>
                            <button type="button" className="remove-item" aria-label="Remover item" onClick={() => removeFromCart(item.product.id)}>
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })}

                      {/* CUPOM */}
                      <div style={{ background: 'var(--bg-surface)', padding: '12px', borderRadius: '12px', border: '1px solid var(--border-hairline)' }}>
                        <label htmlFor="coupon-input" style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                          <Tag size={14} /> Cupom de desconto
                        </label>
                        {appliedCoupon ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '8px 12px', borderRadius: '8px', color: '#166534', fontSize: '0.82rem', fontWeight: 600 }}>
                            <span>{appliedCoupon.code} (-R$ {couponDiscount.toFixed(2)})</span>
                            <button type="button" onClick={() => setAppliedCoupon(null)} style={{ background: 'none', border: 'none', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: '0.78rem' }}>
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
                              placeholder="Código do cupom"
                              style={{ flex: 1, height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border-hairline)', fontSize: '0.84rem', textTransform: 'uppercase' }}
                            />
                            <button
                              type="button"
                              disabled={couponLoading || !couponInput.trim()}
                              onClick={handleApplyCoupon}
                              style={{ height: '38px', padding: '0 14px', borderRadius: '8px', border: 'none', background: 'var(--ink-primary)', color: '#fff', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                            >
                              {couponLoading ? '...' : 'Aplicar'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* CROSS-SELL */}
                      {crossSellProducts.length > 0 && (
                        <div style={{ marginTop: '4px' }}>
                          <p style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--ink-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                            Complete sua rotina
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {crossSellProducts.map((p) => (
                              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--bg-surface)', padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border-hairline)' }}>
                                <img src={p.image || FALLBACK_IMAGE} alt={p.name} width={40} height={48} style={{ width: 40, height: 48, borderRadius: '6px', objectFit: 'cover' }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: '0.8rem', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-primary)' }} className="tabular-nums">R$ {getEffectivePrice(p).toFixed(2)}</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addToCart(p)}
                                  style={{ height: '32px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-page)', color: 'var(--ink-primary)', fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer' }}
                                >
                                  Adicionar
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: '#15803d', fontWeight: 600, marginBottom: '6px' }} className="tabular-nums">
                        <span>Desconto ({appliedCoupon?.code})</span>
                        <span>- R$ {couponDiscount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="cart-total">
                      <span>Total</span>
                      <span>R$ {cartTotal.toFixed(2)}</span>
                    </div>

                    {hasPixOnlyPromo && (
                      <div style={{ background: '#fffbeb', color: '#92400e', padding: '8px 10px', borderRadius: '8px', fontSize: '0.78rem', marginBottom: '10px', border: '1px solid #fde68a' }}>
                        Item com oferta exclusiva para PIX na sacola.
                      </div>
                    )}

                    <div className="cart-footer-buttons">
                      {!hasPixOnlyPromo && (
                        <button type="button" className="checkout-btn-infinitepay" onClick={() => handleStartCheckout('cartao')}>
                          <CreditCard size={17} /> Pagar com Cartão
                        </button>
                      )}
                      {pixKey && (
                        <button type="button" className="checkout-btn-pix" onClick={() => handleStartCheckout('pix')}>
                          <QrCode size={17} /> Pagar com Pix
                        </button>
                      )}
                      <button type="button" className="checkout-btn" onClick={() => handleStartCheckout('whatsapp')}>
                        <MessageCircle size={17} /> Finalizar pelo WhatsApp
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {checkoutMode === 'customer' && (
              <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, overflowY: 'auto' }}>
                <div style={{ background: 'var(--bg-surface)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="tabular-nums">
                  <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                    {cartItemCount} {cartItemCount === 1 ? 'item' : 'itens'}
                  </span>
                  <strong style={{ color: 'var(--ink-primary)', fontSize: '1rem' }}>R$ {cartTotal.toFixed(2)}</strong>
                </div>

                {/* Modalidade: Entrega vs Retirada na Loja Física */}
                <div>
                  <span style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--ink-primary)', display: 'block', marginBottom: '6px' }}>
                    Como prefere receber?
                  </span>
                  <div className="delivery-toggle">
                    <button
                      type="button"
                      className={`delivery-option ${deliveryType === 'entrega' ? 'active' : ''}`}
                      onClick={() => setDeliveryType('entrega')}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><Truck size={15} /> Entrega</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 400, opacity: 0.85 }}>No seu endereço</span>
                    </button>
                    <button
                      type="button"
                      className={`delivery-option ${deliveryType === 'retirada' ? 'active' : ''}`}
                      onClick={() => setDeliveryType('retirada')}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><Store size={15} /> Retirar na Loja</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 400, opacity: 0.85 }}>Grátis · Loja física</span>
                    </button>
                  </div>
                </div>

                {deliveryType === 'retirada' && (
                  <div style={{ background: 'var(--bg-subtle)', padding: '10px 12px', borderRadius: '10px', fontSize: '0.8rem', color: 'var(--ink-secondary)', border: '1px solid var(--border-hairline)' }}>
                    <strong style={{ color: 'var(--ink-primary)', display: 'block', marginBottom: '2px' }}>Ponto de retirada:</strong>
                    {storeAddress} · {storeHours}
                  </div>
                )}

                <div>
                  <label htmlFor="checkout-name" style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--ink-primary)', display: 'block', marginBottom: '5px' }}>
                    Nome completo *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Seu nome"
                    value={customerInfo.name}
                    onChange={(e) => setCustomerInfo({ ...customerInfo, name: e.target.value })}
                    style={{ width: '100%', height: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid var(--border-hairline)', fontSize: '0.9rem', background: '#fff' }}
                  />
                </div>

                <div>
                  <label htmlFor="checkout-phone" style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--ink-primary)', display: 'block', marginBottom: '5px' }}>
                    WhatsApp (com DDD) *
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="(75) 98888-8888"
                    value={customerInfo.phone}
                    onChange={(e) => setCustomerInfo({ ...customerInfo, phone: formatPhoneMask(e.target.value) })}
                    style={{ width: '100%', height: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid var(--border-hairline)', fontSize: '0.9rem', background: '#fff' }}
                  />
                </div>

                {deliveryType === 'entrega' && (
                  <div>
                    <label htmlFor="checkout-address" style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--ink-primary)', display: 'block', marginBottom: '5px' }}>
                      Endereço de entrega
                    </label>
                    <input
                      id="checkout-address"
                      type="text"
                      autoComplete="street-address"
                      placeholder="Rua, número, bairro..."
                      value={customerInfo.address}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, address: e.target.value })}
                      style={{ width: '100%', height: '44px', padding: '0 12px', borderRadius: '10px', border: '1px solid var(--border-hairline)', fontSize: '0.9rem', background: '#fff' }}
                    />
                  </div>
                )}

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '12px' }}>
                  <button type="button" className="checkout-btn-infinitepay" disabled={isCheckoutLoading} onClick={handleProceedPayment}>
                    {isCheckoutLoading ? <span className="spinner-small" /> : 'Continuar para pagamento'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode('cart')}
                    style={{ height: '38px', background: 'transparent', border: 'none', color: 'var(--ink-secondary)', fontWeight: 500, cursor: 'pointer', fontSize: '0.84rem' }}
                  >
                    Voltar para a sacola
                  </button>
                </div>
              </div>
            )}

            {checkoutMode === 'pix' && (
              <div style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, overflowY: 'auto' }}>
                <p style={{ color: 'var(--ink-secondary)', fontSize: '0.86rem', marginBottom: '14px' }}>
                  Escaneie o QR Code no aplicativo do seu banco ou copie o código Pix abaixo:
                </p>

                <div style={{ background: '#fff', padding: '14px', borderRadius: '14px', border: '1px solid var(--border-hairline)', marginBottom: '14px' }}>
                  {pixPayload ? <QRCodeSVG value={pixPayload} size={186} /> : <div style={{ width: 186, height: 186 }} />}
                </div>

                <p style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--ink-primary)', marginBottom: '14px' }} className="tabular-nums">
                  R$ {cartTotal.toFixed(2)}
                </p>

                {pixPayload && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(pixPayload).catch(() => {});
                      setPixCopied(true);
                      showToast({ message: 'Código Pix copiado' });
                      setTimeout(() => setPixCopied(false), 3000);
                    }}
                    style={{
                      height: '42px',
                      padding: '0 20px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-hairline)',
                      background: pixCopied ? '#f0fdf4' : '#fff',
                      color: pixCopied ? '#15803d' : 'var(--ink-primary)',
                      fontWeight: 600,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '20px'
                    }}
                  >
                    {pixCopied ? <><Check size={16} /> Código copiado</> : 'Copiar código Pix'}
                  </button>
                )}

                <div style={{ marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button type="button" className="checkout-btn" onClick={() => handleWhatsAppOrder(true)}>
                    <MessageCircle size={17} /> Enviar comprovante no WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode('cart')}
                    style={{ height: '38px', background: 'transparent', border: 'none', color: 'var(--ink-secondary)', fontWeight: 500, cursor: 'pointer', fontSize: '0.84rem' }}
                  >
                    Voltar para a sacola
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL EDITORIAL DE DETALHES (2 COLUNAS NO DESKTOP) */}
      {selectedProductDetails && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes de ${selectedProductDetails.name}`}
          onClick={closeProductDetails}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <button
                type="button"
                onClick={() => handleShareProduct(selectedProductDetails)}
                className="header-link-btn"
                style={{ minHeight: '36px', fontSize: '0.78rem' }}
              >
                <Share2 size={14} /> Compartilhar
              </button>
              <button type="button" className="icon-close-btn" aria-label="Fechar" onClick={closeProductDetails}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-grid">
              <div style={{ width: '100%', aspectRatio: '4 / 5', borderRadius: '14px', overflow: 'hidden', position: 'relative', background: 'var(--bg-page)', border: '1px solid var(--border-hairline)' }}>
                {selectedProductDetails.isPromotion && getDiscountPercent(selectedProductDetails) > 0 && (
                  <span className="card-badge promo">-{getDiscountPercent(selectedProductDetails)}%</span>
                )}
                <img
                  src={selectedProductDetails.image || FALLBACK_IMAGE}
                  alt={selectedProductDetails.name}
                  decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onError={(e) => {
                    if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {(selectedProductDetails.category || selectedProductDetails.brand) && (
                  <span className="product-category-tag">
                    {[selectedProductDetails.category, selectedProductDetails.brand].filter(Boolean).join(' · ')}
                  </span>
                )}

                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.85rem', fontWeight: 600, lineHeight: 1.15, color: 'var(--ink-primary)' }}>
                  {selectedProductDetails.name}
                </h2>

                <div className="product-price-row">
                  {selectedProductDetails.isPromotion && selectedProductDetails.promotionalPrice ? (
                    <>
                      <span className="price-old" style={{ fontSize: '0.95rem' }}>R$ {selectedProductDetails.price.toFixed(2)}</span>
                      <span className="price-current promo" style={{ fontSize: '1.55rem' }}>R$ {selectedProductDetails.promotionalPrice.toFixed(2)}</span>
                    </>
                  ) : (
                    <span className="price-current" style={{ fontSize: '1.55rem' }}>R$ {selectedProductDetails.price.toFixed(2)}</span>
                  )}
                </div>

                {selectedProductDetails.stock !== undefined && (
                  <div style={{ fontSize: '0.78rem', color: selectedProductDetails.stock > 0 ? '#15803d' : '#b91c1c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="live-dot" style={{ background: selectedProductDetails.stock > 0 ? '#16a34a' : '#dc2626' }} />
                    {selectedProductDetails.stock > 0
                      ? `Em estoque (${selectedProductDetails.stock} un. disponíveis na loja física e online)`
                      : 'Produto esgotado no momento'}
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--border-hairline)', borderBottom: '1px solid var(--border-hairline)', padding: '14px 0' }}>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)', lineHeight: 1.7, whiteSpace: 'pre-line' }}>
                    {selectedProductDetails.description ||
                      'Fórmula selecionada para realçar sua beleza natural com toque suave e cuidado diário.'}
                  </p>
                </div>

                {selectedProductDetails.stock !== undefined && selectedProductDetails.stock <= 0 ? (
                  <button type="button" className="add-to-cart-btn" disabled>
                    Produto indisponível
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--border-hairline)', borderRadius: '10px', padding: '3px' }}>
                        <button
                          type="button"
                          aria-label="Diminuir quantidade"
                          onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                          style={{ width: '34px', height: '34px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Minus size={15} />
                        </button>
                        <span style={{ minWidth: '26px', textAlign: 'center', fontWeight: 600, fontSize: '0.9rem' }}>{modalQty}</span>
                        <button
                          type="button"
                          aria-label="Aumentar quantidade"
                          disabled={selectedProductDetails.stock !== undefined && modalQty >= selectedProductDetails.stock}
                          onClick={() => setModalQty((q) => q + 1)}
                          style={{ width: '34px', height: '34px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Plus size={15} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="add-to-cart-btn solid"
                        style={{ flex: 1, marginTop: 0, height: '44px' }}
                        onClick={() => {
                          addToCart(selectedProductDetails, modalQty);
                          closeProductDetails();
                        }}
                      >
                        Adicionar · R$ {(getEffectivePrice(selectedProductDetails) * modalQty).toFixed(2)}
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn-secondary-editorial"
                      style={{ width: '100%', justifyContent: 'center', borderRadius: '10px' }}
                      onClick={() => {
                        const msg = `Olá May! Gostaria de reservar/comprar ${modalQty}x ${selectedProductDetails.name} (R$ ${(getEffectivePrice(selectedProductDetails) * modalQty).toFixed(2)}).`;
                        window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      <MessageCircle size={16} /> Comprar pelo WhatsApp
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer className="footer" style={{ paddingBottom: cartItemCount > 0 ? '96px' : '2.5rem' }}>
        <div className="footer-inner">
          <div>
            <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
              May Cosméticos
            </div>
            <p style={{ marginTop: '4px', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              {storeAddress} · {storeHours}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: 'none',
                border: '1px solid var(--border-hairline)',
                borderRadius: '999px',
                padding: '6px 12px',
                fontSize: '0.75rem',
                fontWeight: 500,
                color: 'var(--ink-muted)',
                cursor: 'pointer'
              }}
            >
              <Lock size={12} /> Gestão &amp; PDV
            </button>
            <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              &copy; {new Date().getFullYear()} May Cosméticos. Todos os direitos reservados.
            </p>
          </div>
        </div>
      </footer>

      <BottomNav />
    </div>
  );
}
