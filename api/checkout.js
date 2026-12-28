import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

let firebaseConfig;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    firebaseConfig = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  }
} catch (e) {
  console.error("Error parsing FIREBASE_SERVICE_ACCOUNT", e);
}

if (!getApps().length && firebaseConfig) {
  try {
    initializeApp({
      credential: cert(firebaseConfig)
    });
  } catch (error) {
    console.error('Firebase Admin initialization error', error.stack);
  }
}

const db = getApps().length ? getFirestore() : null;

const escapeMarkdown = (text = '') =>
  String(text).replace(/([_*[\]()~`>#+\-=|{}.!])/g, '\\$1');

async function getTelegramConfig() {
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    return {
      telegramToken: process.env.TELEGRAM_BOT_TOKEN,
      telegramChatId: process.env.TELEGRAM_CHAT_ID
    };
  }
  if (!db) return null;
  const privateSnap = await db.collection("settings_private").doc("telegram").get();
  if (privateSnap.exists) {
    const data = privateSnap.data();
    if (data?.telegramToken && data?.telegramChatId) return data;
  }
  // Fallback legado caso ainda não migrado
  const legacySnap = await db.collection("settings").doc("store").get();
  if (legacySnap.exists) {
    const data = legacySnap.data();
    if (data?.telegramToken && data?.telegramChatId) return data;
  }
  return null;
}

export default async function handler(req, res) {
  const allowedOrigins = [
    'https://resonant-queijadas-a99c55.netlify.app',
    'https://maycosmeticos.vercel.app',
    'http://localhost:5173',
    'http://localhost:4173'
  ];
  const origin = req.headers.origin;

  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!db) {
    return res.status(500).json({ error: 'Serviço temporariamente indisponível.' });
  }

  try {
    const { items, customerInfo, couponCode, deliveryType } = req.body || {};
    const safeDeliveryType = deliveryType === 'retirada' ? 'retirada' : 'entrega';
    const method = ['InfinitePay', 'WhatsApp', 'Pix'].includes(req.body?.method)
      ? req.body.method
      : 'InfinitePay';

    if (!items || !Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'Carrinho inválido ou vazio.' });
    }
    if (!customerInfo || !customerInfo.phone || String(customerInfo.phone).replace(/\D/g, '').length < 8) {
      return res.status(400).json({ error: 'Telefone/WhatsApp válido é obrigatório.' });
    }

    const validatedItems = [];
    let cartTotalCalc = 0;

    for (const item of items) {
      const qty = Number(item?.quantity);
      if (!item?.id || typeof item.id !== 'string' || !Number.isInteger(qty) || qty <= 0 || qty > 100) {
        return res.status(400).json({ error: 'Quantidade ou identificador de produto inválido.' });
      }

      const productRef = db.collection('products').doc(item.id);
      const productSnap = await productRef.get();

      if (!productSnap.exists) {
        return res.status(404).json({ error: `Produto não encontrado.` });
      }

      const productData = productSnap.data();

      if (typeof productData.stock === 'number' && productData.stock < qty) {
        return res.status(400).json({
          error: `Estoque insuficiente para "${productData.name}". Disponível: ${Math.max(0, productData.stock)}.`
        });
      }

      if (productData.isPromotion && productData.promoPaymentMethod === 'pix_only' && method === 'InfinitePay') {
        return res.status(400).json({
          error: `O item "${productData.name}" está em oferta exclusiva para PIX.`
        });
      }

      const effectivePrice =
        productData.isPromotion && Number(productData.promotionalPrice) > 0
          ? Number(productData.promotionalPrice)
          : Number(productData.price);

      if (!Number.isFinite(effectivePrice) || effectivePrice <= 0) {
        return res.status(400).json({ error: `Preço inválido para "${productData.name}".` });
      }

      const priceInCents = Math.round(effectivePrice * 100);
      cartTotalCalc += effectivePrice * qty;

      validatedItems.push({
        id: item.id,
        description: productData.name || 'Produto',
        price: priceInCents,
        quantity: qty,
        originalPrice: effectivePrice,
        cost: Number(productData.cost) || 0
      });
    }

    // Validação de cupom no servidor (opcional)
    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode && typeof couponCode === 'string' && couponCode.trim()) {
      const normalizedCode = couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (normalizedCode) {
        const couponRef = db.collection('coupons').doc(normalizedCode);
        const couponSnap = await couponRef.get();
        if (couponSnap.exists) {
          const c = couponSnap.data();
          const now = Date.now();
          const notExpired = !c.expiresAt || new Date(c.expiresAt).getTime() >= now;
          const underLimit = !c.maxUses || (c.usedCount || 0) < c.maxUses;
          const meetsMin = !c.minOrder || cartTotalCalc >= Number(c.minOrder);

          if (c.active !== false && notExpired && underLimit && meetsMin) {
            if (c.type === 'percent') {
              discountAmount = Math.min(cartTotalCalc, (cartTotalCalc * Number(c.value || 0)) / 100);
            } else {
              discountAmount = Math.min(cartTotalCalc, Number(c.value || 0));
            }
            appliedCoupon = normalizedCode;
            await couponRef.update({ usedCount: FieldValue.increment(1) });
          }
        }
      }
    }

    const finalTotal = Math.max(0.01, Number((cartTotalCalc - discountAmount).toFixed(2)));

    // 1. Perfil do Cliente (Deduplicado por telefone)
    const customerId = String(customerInfo.phone).replace(/\D/g, "");
    const safeName = String(customerInfo.name || "Cliente Sem Nome").trim().slice(0, 120);
    const safePhone = String(customerInfo.phone || "").trim().slice(0, 30);
    const safeAddress = String(customerInfo.address || "").trim().slice(0, 250);

    const customerRef = db.collection("customers").doc(customerId);
    await customerRef.set({
      name: safeName,
      phone: safePhone,
      address: safeAddress,
      lastPurchase: new Date().toISOString()
    }, { merge: true });

    // 2. Criar Venda
    const newSaleRef = db.collection("sales").doc();
    const saleId = newSaleRef.id;

    await newSaleRef.set({
      date: new Date().toISOString(),
      items: validatedItems.map(vi => ({
        id: vi.id,
        name: vi.description,
        price: vi.originalPrice,
        cost: vi.cost,
        quantity: vi.quantity
      })),
      subtotal: Number(cartTotalCalc.toFixed(2)),
      discount: Number(discountAmount.toFixed(2)),
      couponCode: appliedCoupon,
      total: finalTotal,
      method,
      deliveryType: safeDeliveryType,
      source: 'Online',
      status: 'pendente',
      customerName: safeName,
      customerId,
      customerPhone: safePhone,
      customerAddress: safeAddress,
      amountPaid: 0,
      infinitePayOrderId: method === 'InfinitePay' ? saleId : null
    });

    const sendTelegramNotification = async (message) => {
      try {
        const cfg = await getTelegramConfig();
        if (cfg?.telegramToken && cfg?.telegramChatId) {
          await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: cfg.telegramChatId,
              text: message
            })
          });
        }
      } catch (e) {
        console.error("Erro ao enviar notificação do Telegram:", e);
      }
    };

    const couponLine = appliedCoupon ? `\nCupom: ${appliedCoupon} (-R$ ${discountAmount.toFixed(2)})` : '';
    const deliveryLine = safeDeliveryType === 'retirada' ? '\nModalidade: Retirada na Loja Física' : '\nModalidade: Entrega';

    if (method === 'WhatsApp' || method === 'Pix') {
      await sendTelegramNotification(
        `Novo Pedido (${method})\nCliente: ${safeName}\nTotal: R$ ${finalTotal.toFixed(2)}${couponLine}${deliveryLine}\n\nAguardando comprovante/confirmação.`
      );
      return res.status(200).json({ success: true, saleId, total: finalTotal, discount: discountAmount, couponCode: appliedCoupon });
    }

    // 3. Payload InfinitePay (redirect_url sanitizado contra Open Redirect)
    const safeOrigin = allowedOrigins.includes(origin) ? origin : "https://maycosmeticos.vercel.app";

    // Se houver desconto de cupom, distribuir proporcionalmente nos centavos dos itens
    const discountRatio = cartTotalCalc > 0 ? finalTotal / cartTotalCalc : 1;
    const payload = {
      handle: process.env.INFINITEPAY_HANDLE || "maycosmeticos26",
      redirect_url: safeOrigin,
      order_nsu: saleId,
      items: validatedItems.map(vi => ({
        id: vi.id,
        description: vi.description,
        price: Math.max(1, Math.round(vi.price * discountRatio)),
        quantity: vi.quantity
      }))
    };

    const response = await fetch("https://api.checkout.infinitepay.io/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    await sendTelegramNotification(
      `🛒 Novo Carrinho (Cartão)\nCliente: ${safeName}\nTotal: R$ ${finalTotal.toFixed(2)}${couponLine}\n\nAguardando pagamento via link.`
    );

    return res.status(response.status).json({ ...data, saleId, total: finalTotal, discount: discountAmount });
  } catch (error) {
    console.error("API Checkout Error:", error);
    return res.status(500).json({ error: "Não foi possível processar seu pedido. Tente novamente." });
  }
}
