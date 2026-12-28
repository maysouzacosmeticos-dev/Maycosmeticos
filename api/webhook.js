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
  const legacySnap = await db.collection("settings").doc("store").get();
  if (legacySnap.exists) {
    const data = legacySnap.data();
    if (data?.telegramToken && data?.telegramChatId) return data;
  }
  return null;
}

async function verifyInfinitePayOrder(orderNsu, transactionNsu, slug) {
  if (!transactionNsu && !slug) return false;
  try {
    const handle = process.env.INFINITEPAY_HANDLE || "maycosmeticos26";
    const res = await fetch("https://api.infinitepay.io/invoices/public/checkout/payment_check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handle,
        order_nsu: orderNsu,
        transaction_nsu: transactionNsu,
        slug
      })
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.paid === true || data?.success === true);
  } catch (e) {
    console.error("InfinitePay verification error:", e);
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!db) {
    return res.status(500).json({ error: 'Serviço indisponível.' });
  }

  try {
    // 1. Verificação opcional de segredo do webhook via header ou query
    const expectedSecret = process.env.INFINITEPAY_WEBHOOK_SECRET;
    if (expectedSecret) {
      const provided = req.headers['x-webhook-secret'] || req.query?.secret;
      if (provided !== expectedSecret) {
        return res.status(401).json({ error: 'Unauthorized webhook' });
      }
    }

    const payload = req.body || {};
    const saleId = payload.order_nsu || payload.metadata?.order_nsu || payload.id;
    const status = payload.status || payload.state;
    const transactionNsu = payload.transaction_nsu || payload.metadata?.transaction_nsu;
    const slug = payload.slug || payload.invoice_slug;

    if (!saleId || typeof saleId !== 'string') {
      return res.status(400).json({ error: 'Missing order ID in webhook' });
    }

    const isPaidStatus = status === 'approved' || status === 'paid' || status === 'settled' || payload.paid === true;
    if (!isPaidStatus) {
      return res.status(200).json({ received: true, ignored: true });
    }

    // 2. Validação server-to-server com InfinitePay quando não há segredo explícito
    if (!expectedSecret) {
      const verified = await verifyInfinitePayOrder(saleId, transactionNsu, slug);
      if (!verified) {
        console.warn(`Webhook rejeitado: pagamento não confirmado pela InfinitePay para saleId=${saleId}`);
        return res.status(403).json({ error: 'Payment could not be verified with provider' });
      }
    }

    const saleRef = db.collection('sales').doc(saleId);
    let wasUpdated = false;

    await db.runTransaction(async (transaction) => {
      const saleDoc = await transaction.get(saleRef);
      if (!saleDoc.exists) {
        throw new Error("Sale not found");
      }

      const saleData = saleDoc.data();
      if (saleData.status === 'pago') {
        return;
      }

      const paidAmount = Number(saleData.total) || 0;

      transaction.update(saleRef, {
        status: 'pago',
        amountPaid: paidAmount,
        paidAt: new Date().toISOString(),
        transactionNsu: transactionNsu || null
      });

      if (saleData.customerId) {
        const customerRef = db.collection('customers').doc(saleData.customerId);
        transaction.set(customerRef, {
          totalGasto: FieldValue.increment(paidAmount),
          lastPurchase: new Date().toISOString()
        }, { merge: true });
      }

      if (saleData.items && Array.isArray(saleData.items)) {
        for (const item of saleData.items) {
          if (item.id && Number(item.quantity) > 0) {
            const productRef = db.collection('products').doc(item.id);
            transaction.update(productRef, {
              stock: FieldValue.increment(-Number(item.quantity))
            });
          }
        }
      }

      wasUpdated = true;
    });

    if (wasUpdated) {
      const cfg = await getTelegramConfig();
      if (cfg?.telegramToken && cfg?.telegramChatId) {
        await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: cfg.telegramChatId,
            text: `✅ Pagamento Confirmado (Cartão)\nPedido: ${saleId}\nEstoque e CRM atualizados automaticamente.`
          })
        }).catch(() => {});
      }
    }

    return res.status(200).json({ received: true, updated: wasUpdated });
  } catch (error) {
    console.error("Webhook Error:", error);
    return res.status(500).json({ error: "Internal Server Error" });
  }
}
