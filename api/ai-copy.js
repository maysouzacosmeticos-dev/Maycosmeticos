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

function buildSmartFallbackCopy(name, category, brand) {
  const brandStr = brand ? ` da ${brand}` : '';
  const cat = (category || '').toLowerCase();

  if (cat.includes('cabelo')) {
    return `✨ Por que você vai amar ${name}${brandStr}:\nDesenvolvido para devolver brilho espelhado, maciez e movimento natural aos fios desde a primeira aplicação, sem pesar.\n\n💫 Principais Benefícios:\n• Nutrição profunda e controle de frizz\n• Fios mais alinhados, soltos e fáceis de desembaraçar\n• Perfume delicado que dura o dia todo\n• Ideal para sua rotina de cronograma capilar\n\n💡 Modo de Uso:\nAplique nos cabelos limpos e úmidos, distribuindo bem do comprimento às pontas. Deixe agir conforme indicado na embalagem e finalize como preferir.`;
  }
  if (cat.includes('maquiagem')) {
    return `✨ Por que você vai amar ${name}${brandStr}:\nAcabamento impecável, pigmentação na medida certa e conforto prolongado para realçar a sua beleza em qualquer ocasião.\n\n💫 Principais Benefícios:\n• Textura confortável de fácil aplicação e esfumado\n• Longa duração sem craquelar ou ressecar\n• Realce natural e sofisticado para dia ou noite\n• Essencial na sua nécessaire\n\n💡 Modo de Uso:\nAplique com pincel, esponja ou com a ponta dos dedos dando leves batidinhas até alcançar a cobertura desejada.`;
  }
  if (cat.includes('perfum')) {
    return `✨ Por que você vai amar ${name}${brandStr}:\nUma fragrância envolvente e inesquecível que traduz elegância, feminilidade e presença marcante por onde você passa.\n\n💫 Principais Benefícios:\n• Fixação prolongada na pele\n• Equilíbrio sofisticado de notas frescas e marcantes\n• Ideal para uso diário ou momentos especiais\n• Excelente opção também para presentear\n\n💡 Modo de Uso:\nBorrife a cerca de 15 cm da pele nos pontos de maior circulação (pulsos, pescoço e atrás das orelhas), sem esfregar.`;
  }
  if (cat.includes('skincare') || cat.includes('pele')) {
    return `✨ Por que você vai amar ${name}${brandStr}:\nCuidado facial de alta performance para manter a pele hidratada, luminosa e com toque aveludado todos os dias.\n\n💫 Principais Benefícios:\n• Hidratação equilibrada com absorção rápida\n• Auxilia na maciez, viço e uniformidade da pele\n• Textura leve que não deixa sensação pegajosa\n• Perfeito para a rotina de skincare manhã e noite\n\n💡 Modo de Uso:\nCom a pele limpa e seca, aplique uma pequena quantidade no rosto e pescoço com movimentos suaves ascendentes até completa absorção.`;
  }

  return `✨ Por que você vai amar ${name}${brandStr}:\nFórmula selecionada para transformar o seu ritual de autocuidado em um momento de prazer, entregando maciez, cuidado e perfumação prolongada.\n\n💫 Principais Benefícios:\n• Toque aveludado e sensação imediata de conforto\n• Absorção rápida para o dia a dia\n• Perfume delicado e envolvente\n• Qualidade garantida May Cosméticos\n\n💡 Modo de Uso:\nAplique uma quantidade adequada sobre a área desejada, massageando suavemente até completa absorção.`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }

  try {
    if (getApps().length) {
      await getAuth().verifyIdToken(token);
    }

    const { name, category = '', brand = '', price = '' } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Informe o nome do produto.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return res.status(200).json({
        copy: buildSmartFallbackCopy(name.trim(), category, brand),
        source: 'smart-template'
      });
    }

    const prompt = `Você é uma copywriter especialista em e-commerce de cosméticos e beleza no Brasil (loja May Cosméticos).
Crie uma descrição de produto altamente persuasiva, elegante e verdadeira (sem promessas médicas exageradas) em Português do Brasil para:
- Produto: ${name.trim()}
- Categoria: ${category || 'Cosméticos'}
- Marca: ${brand || 'Não informada'}
- Preço: ${price ? `R$ ${price}` : 'Não informado'}

Estruture exatamente em 3 blocos curtos com emojis sutis:
1. ✨ Por que você vai amar (2-3 linhas envolventes)
2. 💫 Principais Benefícios (4 tópicos curtos com "• ")
3. 💡 Modo de Uso (2-3 linhas práticas)

Retorne apenas o texto final pronto para colar na página do produto, sem markdown de negrito (**) nem introduções.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 500 }
        })
      }
    );

    if (!response.ok) {
      return res.status(200).json({
        copy: buildSmartFallbackCopy(name.trim(), category, brand),
        source: 'fallback'
      });
    }

    const data = await response.json();
    const generated = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    return res.status(200).json({
      copy: generated || buildSmartFallbackCopy(name.trim(), category, brand),
      source: generated ? 'gemini-ai' : 'fallback'
    });
  } catch (error) {
    console.error('AI Copy Error:', error);
    return res.status(500).json({ error: 'Erro ao gerar copywriting.' });
  }
}
