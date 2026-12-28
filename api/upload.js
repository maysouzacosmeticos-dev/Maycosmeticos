import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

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
    initializeApp({ credential: cert(firebaseConfig) });
  } catch (error) {
    console.error('Firebase Admin init error', error);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const imgbbKey = process.env.IMGBB_API_KEY;
  if (!imgbbKey) {
    return res.status(500).json({ error: 'IMGBB_API_KEY não configurada no servidor.' });
  }

  // Verificar token do Firebase Auth
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }

  try {
    if (getApps().length) {
      await getAuth().verifyIdToken(token);
    }

    const { imageBase64 } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Imagem inválida.' });
    }

    const body = new URLSearchParams();
    body.append('image', imageBase64);

    const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(imgbbKey)}`, {
      method: 'POST',
      body
    });

    const data = await response.json();
    if (!response.ok || !data?.data?.url) {
      return res.status(502).json({ error: 'Falha ao enviar imagem.' });
    }

    return res.status(200).json({ url: data.data.url });
  } catch (error) {
    console.error('Upload error:', error);
    return res.status(401).json({ error: 'Sessão inválida ou erro no upload.' });
  }
}
