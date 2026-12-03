import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import * as admin from 'firebase-admin';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import * as webpush from 'web-push';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carrega a configuração do Firebase Applet
let firebaseConfig: {
  projectId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
} = {};

try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }
} catch (e) {
  console.warn('[Server] Could not load firebase-applet-config.json:', e);
}

// Inicializa Firebase Admin de forma segura
let db: Firestore | null = null;
let adminFirestoreAvailable = false;
try {
  admin.initializeApp({
    credential: admin.applicationDefault(),
    projectId: firebaseConfig.projectId
  });
  db = firebaseConfig.firestoreDatabaseId
    ? getFirestore(firebaseConfig.firestoreDatabaseId)
    : getFirestore();
  adminFirestoreAvailable = Boolean(db);
} catch (e) {
  console.warn('[Server] Firebase Admin init notice:', e);
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = String((err as { message?: unknown }).message || '').toLowerCase();
  return (
    code === 7 ||
    code === 'permission-denied' ||
    msg.includes('permission_denied') ||
    msg.includes('permission-denied') ||
    msg.includes('insufficient permissions')
  );
}

const app = express();
app.set('trust proxy', true);
const port = parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ===============================================================
// Banco de Dados Local Seguro do Servidor para Sincronização Cross-Device
// ===============================================================
const DATA_DIR = path.resolve(__dirname, 'data');
const STORES_FILE = path.join(DATA_DIR, 'stores-db.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders-db.json');
const SYSTEM_CONFIG_FILE = path.join(DATA_DIR, 'system-config.json');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts-db.json');
const PUSH_CONFIG_FILE = path.join(DATA_DIR, 'push-config.json');
const PUSH_SUBSCRIPTIONS_FILE = path.join(DATA_DIR, 'push-subscriptions.json');

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (e) {
  console.warn('[Server DB] Could not ensure data dir:', e);
}

// ===============================================================
// Configuração de Web Push (VAPID) para Notificações em 2º Plano / Tela Desligada
// ===============================================================
interface ServerPushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

interface StoredPushSubscription {
  key: string;
  endpoint: string;
  storeId: string;
  role: 'ceo' | 'customer';
  orderIds: string[];
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
      p256dh: string;
      auth: string;
    };
  };
  updatedAt: string;
}

let pushVapidConfig: ServerPushConfig = {
  publicKey: '',
  privateKey: '',
  subject: 'mailto:suporte@cardapp.us',
};

const memoryPushSubscriptions: Record<string, StoredPushSubscription> = {};
const recentPushDedup = new Map<string, number>();

function initWebPushConfig() {
  try {
    if (fs.existsSync(PUSH_CONFIG_FILE)) {
      const saved = JSON.parse(fs.readFileSync(PUSH_CONFIG_FILE, 'utf8'));
      if (saved?.publicKey && saved?.privateKey) {
        pushVapidConfig = {
          publicKey: String(saved.publicKey),
          privateKey: String(saved.privateKey),
          subject: String(saved.subject || 'mailto:suporte@cardapp.us'),
        };
      }
    }
    if (!pushVapidConfig.publicKey || !pushVapidConfig.privateKey) {
      const generated = webpush.generateVAPIDKeys();
      pushVapidConfig = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: 'mailto:suporte@cardapp.us',
      };
      fs.writeFileSync(PUSH_CONFIG_FILE, JSON.stringify(pushVapidConfig, null, 2), 'utf8');
    }
    webpush.setVapidDetails(
      pushVapidConfig.subject,
      pushVapidConfig.publicKey,
      pushVapidConfig.privateKey
    );
  } catch (e) {
    console.warn('[Server Push] Notice initializing VAPID keys:', e);
  }
}

function loadPushSubscriptionsFromDisk() {
  try {
    if (fs.existsSync(PUSH_SUBSCRIPTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PUSH_SUBSCRIPTIONS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        Object.assign(memoryPushSubscriptions, parsed);
      }
    }
  } catch (e) {
    console.warn('[Server Push] Notice reading subscriptions:', e);
  }
}

function savePushSubscriptionsToDisk() {
  try {
    fs.writeFileSync(
      PUSH_SUBSCRIPTIONS_FILE,
      JSON.stringify(memoryPushSubscriptions, null, 2),
      'utf8'
    );
  } catch (e) {
    console.warn('[Server Push] Notice writing subscriptions:', e);
  }
}

initWebPushConfig();
loadPushSubscriptionsFromDisk();

function buildCustomerOrderPushCopy(order: any, status: string): { title: string; body: string } {
  const deliveryType = order?.customer?.deliveryType || 'delivery';
  const tableNumber = order?.customer?.tableNumber || 'sua mesa';
  const rawId = String(order?.displayId || '#00001');
  const idStr = rawId.startsWith('#') ? rawId : `#${rawId}`;

  if (deliveryType === 'mesa') {
    switch (status) {
      case 'recebido':
        return {
          title: `Pedido ${idStr} Na Cozinha!`,
          body: `Sua comanda da ${tableNumber} foi confirmada e já está na cozinha.`,
        };
      case 'em_producao':
        return {
          title: `👨‍🍳 Pedido ${idStr} Em Preparo!`,
          body: `O chef está preparando seu pedido para a ${tableNumber}.`,
        };
      case 'em_rota':
        return {
          title: `🍽️ Saindo para sua Mesa!`,
          body: `Seu pedido ${idStr} acabou de sair para a ${tableNumber}!`,
        };
      case 'finalizado':
        return {
          title: `✅ Pedido ${idStr} Servido!`,
          body: `Pedido entregue na ${tableNumber}. Bom apetite!`,
        };
    }
  }

  if (deliveryType === 'retirada') {
    switch (status) {
      case 'recebido':
        return {
          title: `Pedido ${idStr} Recebido!`,
          body: 'Seu pedido de retirada no balcão foi confirmado pela loja.',
        };
      case 'em_producao':
        return {
          title: `👨‍🍳 Pedido ${idStr} Em Preparo!`,
          body: 'Estamos preparando seu pedido para retirada no balcão.',
        };
      case 'em_rota':
        return {
          title: `🛍️ Pronto para Retirada!`,
          body: `Seu pedido ${idStr} está pronto no balcão. Pode retirar!`,
        };
      case 'finalizado':
        return {
          title: `✅ Pedido ${idStr} Retirado!`,
          body: 'Pedido retirado com sucesso. Muito obrigado!',
        };
    }
  }

  switch (status) {
    case 'recebido':
      return {
        title: `Pedido ${idStr} Confirmado!`,
        body: 'Recebemos seu pedido e ele já foi enviado para a produção.',
      };
    case 'em_producao':
      return {
        title: `👨‍🍳 Pedido ${idStr} Na Cozinha!`,
        body: 'Seu prato está sendo preparado com ingredientes frescos.',
      };
    case 'em_rota':
      return {
        title: `🛵 Saiu para Entrega!`,
        body: `O entregador já está a caminho com seu pedido ${idStr}!`,
      };
    case 'finalizado':
      return {
        title: `✅ Pedido ${idStr} Entregue!`,
        body: 'Pedido entregue com sucesso. Bom apetite!',
      };
    default:
      return {
        title: `Atualização no Pedido ${idStr}`,
        body: `O status do seu pedido mudou para ${status}.`,
      };
  }
}

async function dispatchWebPush(
  storeId: string,
  role: 'ceo' | 'customer',
  payload: Record<string, any>,
  filterOrderId?: string
): Promise<{ sent: number; failed: number }> {
  if (!pushVapidConfig.publicKey || !pushVapidConfig.privateKey) {
    return { sent: 0, failed: 0 };
  }

  const dedupKey = filterOrderId && payload.status
    ? `${storeId}:${role}:${filterOrderId}:${payload.status}`
    : '';
  if (dedupKey) {
    const lastSentAt = recentPushDedup.get(dedupKey) || 0;
    if (Date.now() - lastSentAt < 6000) {
      return { sent: 0, failed: 0 };
    }
    recentPushDedup.set(dedupKey, Date.now());
  }

  const targets = Object.values(memoryPushSubscriptions).filter((sub) => {
    if (sub.storeId !== storeId || sub.role !== role) return false;
    if (role === 'customer' && filterOrderId) {
      return Array.isArray(sub.orderIds) && sub.orderIds.includes(filterOrderId);
    }
    return true;
  });

  if (targets.length === 0) {
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  let removedAny = false;

  await Promise.all(
    targets.map(async (target) => {
      try {
        await webpush.sendNotification(
          target.subscription,
          JSON.stringify(payload),
          {
            TTL: 86400,
            urgency: 'high',
          }
        );
        sent++;
      } catch (err: any) {
        failed++;
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          delete memoryPushSubscriptions[target.key];
          removedAny = true;
        }
      }
    })
  );

  if (removedAny) {
    savePushSubscriptionsToDisk();
  }

  return { sent, failed };
}

interface ServerAccountEntry {
  id: string;
  userCode?: string;
  usernameLower: string;
  emailHash?: string;
  role: string;
  storeId: string;
  updatedAt: string;
  lastLoginAt?: string;
  encryptedRecord: any;
}

const memoryAccounts: Record<string, ServerAccountEntry> = {};

function loadAccountsFromDisk() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const data = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        Object.assign(memoryAccounts, data);
      }
    }
  } catch (e) {
    console.warn('[Server DB] Error reading accounts file:', e);
  }
}

function saveAccountsToDisk() {
  try {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(memoryAccounts, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Server DB] Error writing accounts file:', e);
  }
}

loadAccountsFromDisk();

function isValidAdminSyncRequest(req: express.Request): boolean {
  const provided = String(req.headers['x-cardapp-admin-proof'] || '').trim();
  if (!provided) return false;
  const baseHash = process.env.CARDAPP_ADMIN_HASH || 'cdp$sha256$01372b69ce4f125cd5c20f7a1aba364f';
  const expected = crypto
    .createHash('sha256')
    .update(`${baseHash}:cardapp_admin_sync`)
    .digest('hex');
  try {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

app.post('/api/accounts/sync', (req, res) => {
  try {
    const { encryptedRecord, emailHash, userCode, lastLoginAt, updatedAt } = req.body || {};
    if (
      !encryptedRecord ||
      typeof encryptedRecord !== 'object' ||
      typeof encryptedRecord.id !== 'string' ||
      !encryptedRecord.id.trim() ||
      typeof encryptedRecord.username !== 'string' ||
      !encryptedRecord.username.trim() ||
      encryptedRecord._encrypted !== true ||
      typeof encryptedRecord.payload !== 'string'
    ) {
      return res.status(400).json({ success: false, message: 'Dados de conta inválidos.' });
    }

    if (encryptedRecord.role === 'super_admin') {
      return res.json({ success: true });
    }

    const id = encryptedRecord.id.trim();
    const existing = memoryAccounts[id];
    const incomingUpdatedAt = String(
      updatedAt || encryptedRecord._updatedAt || new Date().toISOString()
    );
    const incomingLastLoginAt = lastLoginAt
      ? String(lastLoginAt)
      : existing?.lastLoginAt;

    memoryAccounts[id] = {
      id,
      userCode: typeof userCode === 'string' && userCode.trim()
        ? userCode.trim().toUpperCase()
        : existing?.userCode,
      usernameLower: encryptedRecord.username.trim().toLowerCase(),
      emailHash: typeof emailHash === 'string' && emailHash.trim()
        ? emailHash.trim().toLowerCase()
        : existing?.emailHash,
      role: 'store_admin',
      storeId: String(encryptedRecord.storeId || existing?.storeId || ''),
      updatedAt: incomingUpdatedAt,
      ...(incomingLastLoginAt ? { lastLoginAt: incomingLastLoginAt } : {}),
      encryptedRecord,
    };

    saveAccountsToDisk();
    return res.json({ success: true });
  } catch (err) {
    console.error('[Server DB] Error syncing account:', err);
    return res.status(500).json({ success: false, message: 'Erro ao sincronizar conta.' });
  }
});

app.post('/api/accounts/lookup', (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const emailHash = String(req.body?.emailHash || '').trim().toLowerCase();
    if (!identifier && !emailHash) {
      return res.status(400).json({ success: false, message: 'Identificador obrigatório.' });
    }

    const cleanLower = identifier.toLowerCase();
    const cleanCode = identifier.toUpperCase().replace(/[^A-Z0-9]/g, '');

    const found = Object.values(memoryAccounts).find(
      (entry) =>
        (cleanLower && entry.usernameLower === cleanLower) ||
        (emailHash && entry.emailHash === emailHash) ||
        (cleanCode && entry.userCode === cleanCode)
    );

    if (!found) {
      return res.status(404).json({ success: false, message: 'Conta não encontrada.' });
    }

    return res.json({ success: true, account: found.encryptedRecord });
  } catch (err) {
    console.error('[Server DB] Error looking up account:', err);
    return res.status(500).json({ success: false, message: 'Erro ao buscar conta.' });
  }
});

app.get('/api/accounts', (req, res) => {
  try {
    if (!isValidAdminSyncRequest(req)) {
      return res.status(403).json({ success: false, message: 'Acesso restrito ao Administrador Geral.' });
    }
    const accounts = Object.values(memoryAccounts).map((entry) => entry.encryptedRecord);
    return res.json({ success: true, accounts });
  } catch (err) {
    console.error('[Server DB] Error listing accounts:', err);
    return res.status(500).json({ success: false, message: 'Erro ao listar contas.' });
  }
});

app.delete('/api/accounts/:id', (req, res) => {
  try {
    if (!isValidAdminSyncRequest(req)) {
      return res.status(403).json({ success: false, message: 'Acesso restrito ao Administrador Geral.' });
    }
    const id = String(req.params.id || '').trim();
    if (id && memoryAccounts[id]) {
      delete memoryAccounts[id];
      saveAccountsToDisk();
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('[Server DB] Error deleting account:', err);
    return res.status(500).json({ success: false, message: 'Erro ao excluir conta.' });
  }
});

interface ServerSystemConfig {
  supportWhatsapp: string;
  plans?: any[];
  landingConfig?: Record<string, any> | null;
  updatedAt: string;
}

const memorySystemConfig: ServerSystemConfig = {
  supportWhatsapp: '5584986113980',
  plans: [],
  landingConfig: null,
  updatedAt: '',
};

function loadSystemConfigFromDisk() {
  try {
    if (fs.existsSync(SYSTEM_CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(SYSTEM_CONFIG_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        const phone = String(data.supportWhatsapp || '').replace(/\D/g, '');
        memorySystemConfig.supportWhatsapp = phone || '5584986113980';
        if (Array.isArray(data.plans)) {
          memorySystemConfig.plans = data.plans;
        }
        if (data.landingConfig && typeof data.landingConfig === 'object') {
          memorySystemConfig.landingConfig = data.landingConfig;
        }
        memorySystemConfig.updatedAt = String(data.updatedAt || '');
      }
    } else {
      memorySystemConfig.supportWhatsapp = '5584986113980';
    }
  } catch (e) {
    console.warn('[Server DB] Error reading system-config file:', e);
    memorySystemConfig.supportWhatsapp = '5584986113980';
  }
}

function saveSystemConfigToDisk() {
  try {
    fs.writeFileSync(SYSTEM_CONFIG_FILE, JSON.stringify(memorySystemConfig, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Server DB] Error writing system-config file:', e);
  }
}

loadSystemConfigFromDisk();

const SERVER_CRYPTO_KEY = 'CARDAPP_PLATFORM_ENCRYPTION_SECRET_KEY_2026';

function computeServerStreamByte(key: string, salt: string, index: number): number {
  const keyCode = key.charCodeAt(index % key.length);
  const saltCode = salt.charCodeAt((index * 7 + 3) % salt.length);
  return ((keyCode * 31 + saltCode * 17 + (index & 0xff) * 13) ^ (keyCode >>> 2)) & 0xff;
}

function decryptServerString(encryptedText: string): string {
  if (!encryptedText || typeof encryptedText !== 'string' || !encryptedText.startsWith('enc$')) {
    return encryptedText;
  }
  if (encryptedText.startsWith('enc$v2$')) {
    try {
      const rest = encryptedText.slice('enc$v2$'.length);
      const sepIdx = rest.indexOf('$');
      if (sepIdx > 0) {
        const salt = rest.slice(0, sepIdx);
        const b64 = rest.slice(sepIdx + 1);
        const encBytes = Buffer.from(b64, 'base64');
        const decBytes = Buffer.alloc(encBytes.length);
        for (let i = 0; i < encBytes.length; i++) {
          decBytes[i] = encBytes[i] ^ computeServerStreamByte(SERVER_CRYPTO_KEY, salt, i);
        }
        const parsed = JSON.parse(decBytes.toString('utf8'));
        if (parsed && typeof parsed.t !== 'undefined') {
          return String(parsed.t);
        }
      }
    } catch {
      return encryptedText;
    }
  }
  try {
    const encBytes = Buffer.from(encryptedText.slice(4), 'base64');
    const decBytes = Buffer.alloc(encBytes.length);
    for (let i = 0; i < encBytes.length; i++) {
      decBytes[i] = encBytes[i] ^ SERVER_CRYPTO_KEY.charCodeAt(i % SERVER_CRYPTO_KEY.length);
    }
    const parsed = JSON.parse(decBytes.toString('utf8'));
    if (parsed && typeof parsed.t !== 'undefined') {
      return String(parsed.t);
    }
  } catch {}
  return encryptedText;
}

function decryptFirestorePayloadServer<T>(docData: any): T {
  if (!docData || typeof docData !== 'object') return docData as T;
  if (docData._encrypted && typeof docData.payload === 'string') {
    try {
      const rawJson = decryptServerString(docData.payload);
      return JSON.parse(rawJson) as T;
    } catch {
      return docData as T;
    }
  }
  return docData as T;
}

function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreRestValue);
  }
  if ('mapValue' in val) {
    return decodeFirestoreRestFields(val.mapValue?.fields || {});
  }
  return undefined;
}

function decodeFirestoreRestFields(fields: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreRestValue(v);
  }
  return out;
}

function buildFirestoreRestUrl(docOrColPath: string): string | null {
  const projectId = firebaseConfig.projectId;
  if (!projectId) return null;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const encodedPath = docOrColPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const keyParam = firebaseConfig.apiKey
    ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}`
    : '';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/${encodedPath}${keyParam}`;
}

async function fetchPublicFirestoreDocRest(docPath: string): Promise<Record<string, any> | null> {
  const url = buildFirestoreRestUrl(docPath);
  if (!url) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, any> };
    if (!json || !json.fields) return null;
    return decodeFirestoreRestFields(json.fields);
  } catch {
    return null;
  }
}

async function fetchPublicFirestoreCollectionRest(colPath: string): Promise<Record<string, any>[]> {
  const baseUrl = buildFirestoreRestUrl(colPath);
  if (!baseUrl) return [];
  const sep = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${sep}pageSize=100`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const json = (await res.json()) as { documents?: Array<{ fields?: Record<string, any> }> };
    if (!Array.isArray(json?.documents)) return [];
    return json.documents
      .filter((d) => d && d.fields)
      .map((d) => decodeFirestoreRestFields(d.fields));
  } catch {
    return [];
  }
}

app.get('/api/system-config', async (_req, res) => {
  try {
    let hydratedFromAdmin = false;
    if (db && adminFirestoreAvailable) {
      try {
        const snap = await db.collection('systemConfig').doc('platformSettings').get();
        if (snap.exists) {
          const data = snap.data() as any;
          if (data?.supportWhatsapp) {
            memorySystemConfig.supportWhatsapp = String(data.supportWhatsapp).replace(/\D/g, '');
            memorySystemConfig.updatedAt = String(data.updatedAt || new Date().toISOString());
          }
        }
        const plansSnap = await db.collection('systemConfig').doc('subscriptionPlans').get();
        if (plansSnap.exists) {
          const pData = plansSnap.data() as any;
          if (Array.isArray(pData?.plans)) {
            memorySystemConfig.plans = pData.plans;
          }
          if (pData?.landingConfig && typeof pData.landingConfig === 'object') {
            memorySystemConfig.landingConfig = pData.landingConfig;
          }
        }
        saveSystemConfigToDisk();
        hydratedFromAdmin = true;
      } catch (e) {
        if (isPermissionDeniedError(e)) {
          adminFirestoreAvailable = false;
        }
      }
    }
    if (!hydratedFromAdmin && (!memorySystemConfig.plans || memorySystemConfig.plans.length === 0)) {
      const publicPlansDoc = await fetchPublicFirestoreDocRest('systemConfig/subscriptionPlans');
      if (publicPlansDoc) {
        if (Array.isArray(publicPlansDoc.plans)) {
          memorySystemConfig.plans = publicPlansDoc.plans;
        }
        if (publicPlansDoc.landingConfig && typeof publicPlansDoc.landingConfig === 'object') {
          memorySystemConfig.landingConfig = publicPlansDoc.landingConfig;
        }
        saveSystemConfigToDisk();
      }
    }
    return res.json({
      success: true,
      supportWhatsapp: memorySystemConfig.supportWhatsapp || '5584986113980',
      plans: memorySystemConfig.plans || [],
      landingConfig: memorySystemConfig.landingConfig || null,
      updatedAt: memorySystemConfig.updatedAt || '',
    });
  } catch {
    return res.status(500).json({
      success: false,
      supportWhatsapp: '5584986113980',
      plans: [],
      landingConfig: null,
    });
  }
});

app.post('/api/system-config', async (req, res) => {
  try {
    const hasPhoneField =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'supportWhatsapp');
    if (hasPhoneField) {
      const rawPhone = String(req.body.supportWhatsapp || '').replace(/\D/g, '');
      let normalized = rawPhone || '5584986113980';
      if (normalized.startsWith('0') && (normalized.length === 11 || normalized.length === 12)) {
        normalized = normalized.slice(1);
      }
      if (normalized && !normalized.startsWith('55') && (normalized.length === 10 || normalized.length === 11)) {
        normalized = `55${normalized}`;
      }
      memorySystemConfig.supportWhatsapp = normalized;
    }

    if (Array.isArray(req.body?.plans)) {
      memorySystemConfig.plans = req.body.plans;
    }
    if (req.body?.landingConfig && typeof req.body.landingConfig === 'object') {
      memorySystemConfig.landingConfig = req.body.landingConfig;
    }
    memorySystemConfig.updatedAt = new Date().toISOString();
    saveSystemConfigToDisk();

    if (db && adminFirestoreAvailable) {
      try {
        if (hasPhoneField) {
          await db.collection('systemConfig').doc('platformSettings').set(
            {
              supportWhatsapp: memorySystemConfig.supportWhatsapp,
              updatedAt: memorySystemConfig.updatedAt,
            },
            { merge: true }
          );
        }
        if (Array.isArray(memorySystemConfig.plans) || memorySystemConfig.landingConfig) {
          const payload: Record<string, any> = {
            updatedAt: memorySystemConfig.updatedAt,
          };
          if (Array.isArray(memorySystemConfig.plans)) {
            payload.plans = memorySystemConfig.plans;
          }
          if (memorySystemConfig.landingConfig) {
            payload.landingConfig = memorySystemConfig.landingConfig;
          }
          await db.collection('systemConfig').doc('subscriptionPlans').set(payload, { merge: true });
        }
      } catch (e) {
        if (isPermissionDeniedError(e)) {
          adminFirestoreAvailable = false;
        } else {
          console.warn('[Server DB] Firestore systemConfig sync notice:', e);
        }
      }
    }

    return res.json({
      success: true,
      supportWhatsapp: memorySystemConfig.supportWhatsapp,
      plans: memorySystemConfig.plans || [],
      updatedAt: memorySystemConfig.updatedAt,
    });
  } catch (err) {
    console.error('[Server DB] Error updating system config:', err);
    return res.status(500).json({ success: false, message: 'Erro ao salvar configuração do sistema.' });
  }
});

interface ServerStoreData {
  storeId: string;
  storeName: string;
  slug: string;
  previousSlugs?: string[];
  settings?: any;
  categories?: any[];
  products?: any[];
  updatedAt: string;
}

const memoryStores: Record<string, ServerStoreData> = {};
const memoryOrders: Record<string, any[]> = {};

function loadStoresFromDisk() {
  try {
    if (fs.existsSync(STORES_FILE)) {
      const data = JSON.parse(fs.readFileSync(STORES_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        Object.assign(memoryStores, data);
      }
    }
  } catch (e) {
    console.warn('[Server DB] Error reading stores file:', e);
  }
}

function saveStoresToDisk() {
  try {
    fs.writeFileSync(STORES_FILE, JSON.stringify(memoryStores, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Server DB] Error writing stores file:', e);
  }
}

function loadOrdersFromDisk() {
  try {
    if (fs.existsSync(ORDERS_FILE)) {
      const data = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        Object.assign(memoryOrders, data);
      }
    }
  } catch (e) {
    console.warn('[Server DB] Error reading orders file:', e);
  }
}

function saveOrdersToDisk() {
  try {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(memoryOrders, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Server DB] Error writing orders file:', e);
  }
}

loadStoresFromDisk();
loadOrdersFromDisk();

function slugify(name: string): string {
  return (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function cleanTargetParam(rawTarget: string): string {
  let rawParam = String(rawTarget || '');
  try {
    rawParam = decodeURIComponent(rawParam);
  } catch {}
  rawParam = rawParam.replace(/^https?:\/\//i, '');
  rawParam = rawParam.replace(/^(?:www\.)?cardapp[^\/]*\//i, '');
  return rawParam.trim().replace(/^\/+|[\s/.,;!?)"']+$/g, '');
}

// API: Sincronizar dados completos da loja do CEO para o servidor
app.post('/api/stores/sync', async (req, res) => {
  try {
    const { storeId, storeName, settings, categories, products, slug: customSlug } = req.body || {};
    if (
      !storeId ||
      typeof storeId !== 'string' ||
      storeId.length > 120 ||
      storeId.includes('..') ||
      storeId.includes('/') ||
      storeId === '__proto__' ||
      storeId === 'constructor' ||
      storeId === 'prototype'
    ) {
      return res.status(400).json({ success: false, message: 'storeId inválido.' });
    }

    const existing = memoryStores[storeId] || ({} as Partial<ServerStoreData>);
    const incomingName = (storeName || settings?.storeName || '').trim();
    const existingName = (existing.storeName || '').trim();
    const cleanName =
      (incomingName && incomingName !== 'Minha Loja' ? incomingName : '') ||
      (existingName && existingName !== 'Minha Loja' ? existingName : '') ||
      incomingName ||
      existingName ||
      'Minha Loja';

    const nameSlug = slugify(cleanName);
    const customSlugClean = slugify(customSlug || '');
    const resolvedSlug =
      (customSlugClean && customSlugClean !== 'minha-loja' ? customSlugClean : '') ||
      (nameSlug && nameSlug !== 'minha-loja' ? nameSlug : '') ||
      existing.slug ||
      slugify(storeId);

    const slugHistorySet = new Set<string>(
      [
        ...(Array.isArray(existing.previousSlugs) ? existing.previousSlugs : []),
        existing.slug || '',
        resolvedSlug,
        nameSlug,
        customSlugClean,
      ]
        .map((s) => (s || '').trim().toLowerCase())
        .filter((s) => s.length >= 2 && s !== 'minha-loja')
    );

    const mergedSettings =
      settings !== undefined
        ? {
            ...(existing.settings || {}),
            ...settings,
            storeName:
              settings?.storeName && settings.storeName.trim() !== 'Minha Loja'
                ? settings.storeName.trim()
                : cleanName,
          }
        : existing.settings;

    const updatedStore: ServerStoreData = {
      storeId,
      storeName: cleanName,
      slug: resolvedSlug,
      previousSlugs: Array.from(slugHistorySet),
      settings: mergedSettings,
      categories: Array.isArray(categories) ? categories : existing.categories || [],
      products: Array.isArray(products) ? products : existing.products || [],
      updatedAt: new Date().toISOString(),
    };

    memoryStores[storeId] = updatedStore;
    saveStoresToDisk();

    // Persistir permanentemente no Firestore Admin SDK quando disponível
    if (db && adminFirestoreAvailable) {
      try {
        await db.collection('stores').doc(storeId).set({
          id: storeId,
          storeName: cleanName,
          slug: resolvedSlug,
          updatedAt: updatedStore.updatedAt,
          settings: mergedSettings || {},
          categories: updatedStore.categories,
          products: updatedStore.products,
        }, { merge: true });

        if (resolvedSlug) {
          await db.collection('storeSlugs').doc(resolvedSlug).set({
            slug: resolvedSlug,
            storeId,
            storeName: cleanName,
            updatedAt: updatedStore.updatedAt,
          }, { merge: true });
        }

        for (const ps of slugHistorySet) {
          if (ps && ps !== resolvedSlug) {
            await db.collection('storeSlugs').doc(ps).set({
              slug: ps,
              storeId,
              storeName: cleanName,
              updatedAt: updatedStore.updatedAt,
            }, { merge: true });
          }
        }
      } catch (cloudErr) {
        if (isPermissionDeniedError(cloudErr)) {
          adminFirestoreAvailable = false;
        } else {
          console.warn('[Server DB] Error persisting store to cloud Firestore:', cloudErr);
        }
      }
    }

    return res.json({ success: true, store: updatedStore });
  } catch (err) {
    console.error('[Server DB] Error syncing store:', err);
    return res.status(500).json({ success: false, message: 'Erro ao salvar loja no servidor.' });
  }
});

const RESERVED_SERVER_ROUTE_SLUGS = new Set([
  'login',
  'entrar',
  'cadastro',
  'registrar',
  'register',
  'ceo',
  'admin',
  'cliente',
  'cardapio',
  'menu',
  'demo',
  'landing',
  'api',
  'assets',
  'favicon.svg',
  'manifest.json',
  'sw.js',
]);

function findServerStoreByTarget(rawTarget: string): ServerStoreData | null {
  const target = cleanTargetParam(rawTarget);
  if (!target || target === 'default_store' || target === 'master_admin') {
    return null;
  }

  const targetLower = target.toLowerCase();
  const targetSlug = slugify(target);

  if (memoryStores[target]) {
    return memoryStores[target];
  }

  for (const s of Object.values(memoryStores)) {
    const storeSlug = (s.slug || '').toLowerCase();
    const nameSlug = slugify(s.storeName);
    const prevSlugs = Array.isArray(s.previousSlugs) ? s.previousSlugs : [];

    if (
      s.storeId === target ||
      s.storeId.toLowerCase() === targetLower ||
      storeSlug === targetLower ||
      (targetSlug.length >= 2 && storeSlug === targetSlug) ||
      (targetSlug.length >= 2 && nameSlug === targetSlug) ||
      prevSlugs.some((ps) => ps === targetLower || (targetSlug.length >= 2 && ps === targetSlug))
    ) {
      return s;
    }
  }

  return null;
}

async function hydrateStoreFromPublicFirestoreRest(
  storeId: string,
  fallbackStoreName?: string,
  extraSlug?: string
): Promise<ServerStoreData | null> {
  const cleanId = (storeId || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,140}$/.test(cleanId)) return null;

  const [rootDoc, encSettingsDoc, encCategories, encProducts] = await Promise.all([
    fetchPublicFirestoreDocRest(`stores/${cleanId}`),
    fetchPublicFirestoreDocRest(`stores/${cleanId}/settings/current`),
    fetchPublicFirestoreCollectionRest(`stores/${cleanId}/categories`),
    fetchPublicFirestoreCollectionRest(`stores/${cleanId}/products`),
  ]);

  if (!rootDoc && !encSettingsDoc && encCategories.length === 0 && encProducts.length === 0) {
    return null;
  }

  const decSettings = encSettingsDoc
    ? decryptFirestorePayloadServer<Record<string, any>>(encSettingsDoc)
    : null;
  const decCategories = encCategories
    .map((c) => decryptFirestorePayloadServer<Record<string, any>>(c))
    .filter((c) => c && typeof c === 'object');
  const decProducts = encProducts
    .map((p) => decryptFirestorePayloadServer<Record<string, any>>(p))
    .filter((p) => p && typeof p === 'object');

  const storeName =
    (decSettings?.storeName && decSettings.storeName !== 'Minha Loja' ? decSettings.storeName : '') ||
    (rootDoc?.storeName && rootDoc.storeName !== 'Minha Loja' ? rootDoc.storeName : '') ||
    fallbackStoreName ||
    'Minha Loja';
  const mainSlug = slugify(storeName) || extraSlug || slugify(cleanId);
  const prevSlugs = Array.from(
    new Set([mainSlug, extraSlug || ''].filter((s) => Boolean(s) && s.length >= 2))
  );

  const loaded: ServerStoreData = {
    storeId: cleanId,
    storeName,
    slug: mainSlug,
    previousSlugs: prevSlugs,
    settings: decSettings || { storeName },
    categories: decCategories,
    products: decProducts,
    updatedAt: String(decSettings?.updatedAt || rootDoc?.updatedAt || new Date().toISOString()),
  };
  memoryStores[cleanId] = loaded;
  saveStoresToDisk();
  return loaded;
}

// Resolução com fallback no Firestore Admin SDK ou Firestore Public REST API quando a loja não está na memória do processo
async function findServerStoreByTargetAsync(rawTarget: string): Promise<ServerStoreData | null> {
  const inMem = findServerStoreByTarget(rawTarget);
  if (inMem) return inMem;

  const target = cleanTargetParam(rawTarget);
  if (!target || target === 'default_store' || target === 'master_admin') {
    return null;
  }

  const targetLower = target.toLowerCase();
  const targetSlug = slugify(target);

  if (db && adminFirestoreAvailable) {
    try {
      // 1. Tentar carregar pelo slug registrado
      if (targetSlug && targetSlug.length >= 2) {
        const slugDoc = await db.collection('storeSlugs').doc(targetSlug).get();
        if (slugDoc.exists) {
          const sData = slugDoc.data();
          if (sData?.storeId) {
            const storeDoc = await db.collection('stores').doc(sData.storeId).get();
            if (storeDoc.exists) {
              const fullData = storeDoc.data() as any;
              const loaded: ServerStoreData = {
                storeId: sData.storeId,
                storeName: fullData?.storeName || sData?.storeName || 'Minha Loja',
                slug: targetSlug,
                previousSlugs: [targetSlug],
                settings: fullData?.settings || { storeName: fullData?.storeName || sData?.storeName },
                categories: Array.isArray(fullData?.categories) ? fullData.categories : [],
                products: Array.isArray(fullData?.products) ? fullData.products : [],
                updatedAt: fullData?.updatedAt || new Date().toISOString(),
              };
              memoryStores[sData.storeId] = loaded;
              saveStoresToDisk();
              return loaded;
            }
          }
        }
      }

      // 2. Tentar carregar diretamente pelo storeId
      const directDoc = await db.collection('stores').doc(target).get();
      if (directDoc.exists) {
        const fullData = directDoc.data() as any;
        const sName = fullData?.storeName || 'Minha Loja';
        const sSlug = fullData?.slug || slugify(sName);
        const loaded: ServerStoreData = {
          storeId: target,
          storeName: sName,
          slug: sSlug,
          previousSlugs: [sSlug],
          settings: fullData?.settings || { storeName: sName },
          categories: Array.isArray(fullData?.categories) ? fullData.categories : [],
          products: Array.isArray(fullData?.products) ? fullData.products : [],
          updatedAt: fullData?.updatedAt || new Date().toISOString(),
        };
        memoryStores[target] = loaded;
        saveStoresToDisk();
        return loaded;
      }

      // 3. Scan em lojas no Firestore
      const snap = await db.collection('stores').limit(60).get();
      for (const d of snap.docs) {
        const full = d.data() as any;
        const sName = full?.storeName || '';
        const sSlug = full?.slug || slugify(sName);
        if (
          d.id === target ||
          d.id.toLowerCase() === targetLower ||
          sSlug === targetLower ||
          (targetSlug.length >= 2 && sSlug === targetSlug) ||
          (targetSlug.length >= 2 && slugify(sName) === targetSlug)
        ) {
          const loaded: ServerStoreData = {
            storeId: d.id,
            storeName: sName || 'Minha Loja',
            slug: sSlug,
            previousSlugs: [sSlug],
            settings: full?.settings || { storeName: sName },
            categories: Array.isArray(full?.categories) ? full.categories : [],
            products: Array.isArray(full?.products) ? full.products : [],
            updatedAt: full?.updatedAt || new Date().toISOString(),
          };
          memoryStores[d.id] = loaded;
          saveStoresToDisk();
          return loaded;
        }
      }
    } catch (e) {
      if (isPermissionDeniedError(e)) {
        adminFirestoreAvailable = false;
      } else {
        console.warn('[Server DB] Error querying Firestore fallback:', e);
      }
    }
  }

  // Fallback via API REST pública do Firestore (respeita estritamente as Security Rules públicas)
  try {
    const isValidDocId = /^[a-zA-Z0-9_-]{1,140}$/.test(target);
    const [slugDoc, directDoc] = await Promise.all([
      targetSlug && targetSlug.length >= 2
        ? fetchPublicFirestoreDocRest(`storeSlugs/${targetSlug}`)
        : Promise.resolve(null),
      isValidDocId
        ? fetchPublicFirestoreDocRest(`stores/${target}`)
        : Promise.resolve(null),
    ]);

    if (slugDoc?.storeId) {
      const hydrated = await hydrateStoreFromPublicFirestoreRest(
        String(slugDoc.storeId),
        slugDoc.storeName ? String(slugDoc.storeName) : undefined,
        targetSlug
      );
      if (hydrated) return hydrated;
    }

    if (directDoc?.id || (isValidDocId && target.startsWith('store_'))) {
      const hydrated = await hydrateStoreFromPublicFirestoreRest(
        target,
        directDoc?.storeName ? String(directDoc.storeName) : undefined,
        targetSlug
      );
      if (hydrated) return hydrated;
    }
  } catch (e) {
    console.warn('[Server DB] Public REST fallback notice:', e);
  }

  return null;
}

function resolveStoreImageSource(store: ServerStoreData): string {
  const logo = store.settings?.logoBase64;
  if (typeof logo === 'string' && (logo.startsWith('data:image/') || logo.startsWith('http://') || logo.startsWith('https://'))) {
    return logo;
  }
  if (Array.isArray(store.products)) {
    const prodWithImg = store.products.find(
      (p: any) =>
        typeof p?.image === 'string' &&
        (p.image.startsWith('data:image/') || p.image.startsWith('http://') || p.image.startsWith('https://'))
    );
    if (prodWithImg?.image) return prodWithImg.image;
  }
  return '';
}

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractStoreTargetFromExpressReq(req: express.Request): string {
  const qStore = typeof req.query?.store === 'string' ? req.query.store : '';
  const qLoja = typeof req.query?.loja === 'string' ? req.query.loja : '';
  const fromQuery = (qStore || qLoja).trim();
  if (fromQuery) return fromQuery;

  const cleanPath = (req.path || '').replace(/^\/+|\/+$/g, '');
  const firstSegment = cleanPath.split('/')[0] || '';
  if (
    firstSegment &&
    !firstSegment.includes('.') &&
    !RESERVED_SERVER_ROUTE_SLUGS.has(firstSegment.toLowerCase())
  ) {
    return firstSegment;
  }
  return '';
}

function resolveRequestBaseUrl(req: express.Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const rawProto = forwardedProto || req.protocol || 'https';
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || req.get('host') || '';
  if (host) {
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
    const proto = isLocalHost ? rawProto : 'https';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return String(process.env.APP_URL || '').replace(/\/+$/, '');
}

function parseDataUrlImage(imageSrc: string): { mimeType: string; buffer: Buffer } | null {
  const match = String(imageSrc || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) return null;
  try {
    return {
      mimeType: match[1].toLowerCase(),
      buffer: Buffer.from(match[2], 'base64'),
    };
  } catch {
    return null;
  }
}

function getImageDimensionsFromBuffer(
  mimeType: string,
  buf: Buffer
): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && buf.length >= 24) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          };
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          i += 2;
          continue;
        }
        if (i + 3 >= buf.length) break;
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // ignore malformed headers
  }
  return null;
}

function injectStoreOpenGraphHtml(
  html: string,
  store: ServerStoreData,
  req: express.Request
): string {
  const baseUrl = resolveRequestBaseUrl(req);
  const storeName = (store.storeName || store.settings?.storeName || 'Loja').trim();
  const safeStoreName = escapeHtmlAttr(storeName);
  const pageTitle = safeStoreName;
  const rawDesc =
    (store.settings?.tagline || '').trim() ||
    (store.settings?.address
      ? `${storeName} • ${store.settings.address} — Peça online agora.`
      : `${storeName} — Faça seu pedido online com praticidade.`);
  const safeDesc = escapeHtmlAttr(rawDesc.slice(0, 160));
  const canonicalUrl = escapeHtmlAttr(baseUrl ? `${baseUrl}${req.originalUrl}` : req.originalUrl);

  const imageSrc = resolveStoreImageSource(store);
  const parsedImg = imageSrc.startsWith('data:image/') ? parseDataUrlImage(imageSrc) : null;
  const imgDims = parsedImg ? getImageDimensionsFromBuffer(parsedImg.mimeType, parsedImg.buffer) : null;
  const imgMime = parsedImg?.mimeType || '';
  const versionToken = encodeURIComponent(
    crypto
      .createHash('md5')
      .update(`${store.updatedAt || ''}_${imageSrc.slice(0, 64)}`)
      .digest('hex')
      .slice(0, 10)
  );
  const slugOrId = encodeURIComponent(store.slug || store.storeId);
  const storeManifestUrl = escapeHtmlAttr(
    baseUrl
      ? `${baseUrl}/api/stores/${slugOrId}/manifest.json`
      : `/api/stores/${slugOrId}/manifest.json`
  );
  const ogImageUrl = imageSrc
    ? escapeHtmlAttr(
        baseUrl
          ? `${baseUrl}/api/stores/${slugOrId}/logo?v=${versionToken}`
          : `/api/stores/${slugOrId}/logo?v=${versionToken}`
      )
    : '';

  const themeColorRaw =
    typeof store.settings?.themeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(store.settings.themeColor.trim())
      ? store.settings.themeColor.trim().toUpperCase()
      : '#F59E0B';

  let nextHtml = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${pageTitle}</title>`)
    .replace(
      /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="theme-color" content="${escapeHtmlAttr(themeColorRaw)}" />`
    )
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="apple-mobile-web-app-title" content="${safeStoreName}" />`
    )
    .replace(
      /<link\s+rel="manifest"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="manifest" href="${storeManifestUrl}" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${canonicalUrl}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${pageTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${canonicalUrl}" />`
    )
    .replace(
      /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:site_name" content="${safeStoreName}" />`
    )
    .replace(
      /<meta\s+name="twitter:card"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:card" content="${ogImageUrl ? 'summary_large_image' : 'summary'}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${pageTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace('>CARDAPP</h1>', `>${safeStoreName}</h1>`)
    .replace(
      'Carregando cardápio e painel em tempo real...',
      `Carregando cardápio de ${safeStoreName}...`
    );

  if (ogImageUrl) {
    nextHtml = nextHtml
      .replace(
        /<link\s+rel="icon"[^>]*\/?>/i,
        `<link rel="icon"${imgMime ? ` type="${escapeHtmlAttr(imgMime)}"` : ''} href="${ogImageUrl}" />`
      )
      .replace(
        /<link\s+rel="apple-touch-icon"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="apple-touch-icon" href="${ogImageUrl}" />`
      );
  }

  const extraTags = [
    ogImageUrl
      ? [
          `<meta property="og:image" content="${ogImageUrl}" />`,
          `<meta property="og:image:url" content="${ogImageUrl}" />`,
          `<meta property="og:image:secure_url" content="${ogImageUrl}" />`,
          imgMime ? `<meta property="og:image:type" content="${escapeHtmlAttr(imgMime)}" />` : '',
          imgDims?.width ? `<meta property="og:image:width" content="${imgDims.width}" />` : '',
          imgDims?.height ? `<meta property="og:image:height" content="${imgDims.height}" />` : '',
          `<meta property="og:image:alt" content="${safeStoreName}" />`,
          `<meta name="twitter:image" content="${ogImageUrl}" />`,
          `<meta name="twitter:image:alt" content="${safeStoreName}" />`,
        ]
          .filter(Boolean)
          .join('\n    ')
      : '',
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Restaurant',
      name: storeName,
      description: rawDesc,
      url: baseUrl ? `${baseUrl}${req.originalUrl}` : req.originalUrl,
      ...(imageSrc && baseUrl ? { image: `${baseUrl}/api/stores/${slugOrId}/logo?v=${versionToken}` } : {}),
    })}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');

  if (extraTags) {
    nextHtml = nextHtml.replace('</head>', `    ${extraTags}\n  </head>`);
  }

  return nextHtml;
}

// API: Manifesto dinâmico exclusivo da loja (sem menção à marca da plataforma)
app.get('/api/stores/:target/manifest.json', async (req, res) => {
  try {
    const store = await findServerStoreByTargetAsync(req.params.target);
    if (!store) {
      return res.status(404).json({ name: 'Loja' });
    }
    const baseUrl = resolveRequestBaseUrl(req);
    const storeName = (store.storeName || store.settings?.storeName || 'Loja').trim();
    const slugOrId = encodeURIComponent(store.slug || store.storeId);
    const themeColor =
      typeof store.settings?.themeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(store.settings.themeColor.trim())
        ? store.settings.themeColor.trim().toUpperCase()
        : '#F59E0B';
    const imageSrc = resolveStoreImageSource(store);
    const logoUrl = imageSrc
      ? `${baseUrl}/api/stores/${slugOrId}/logo`
      : `${baseUrl}/pwa-192x192.png`;

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json({
      id: `/${slugOrId}`,
      name: storeName,
      short_name: storeName.slice(0, 14),
      description: (store.settings?.tagline || `${storeName} — Cardápio online`).slice(0, 140),
      start_url: `/${slugOrId}`,
      scope: '/',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: themeColor,
      icons: [
        { src: logoUrl, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: logoUrl, sizes: '512x512', type: 'image/png', purpose: 'any' },
      ],
    });
  } catch {
    return res.status(500).json({ name: 'Loja' });
  }
});

// API: Servir a logo da loja como arquivo de imagem HTTP real para prévias do WhatsApp e redes sociais
app.get('/api/stores/:target/logo', async (req, res) => {
  try {
    const store = await findServerStoreByTargetAsync(req.params.target);
    if (!store) {
      return res.status(404).send('Not found');
    }

    const imageSrc = resolveStoreImageSource(store);
    if (!imageSrc) {
      return res.status(404).send('Logo not found');
    }

    if (imageSrc.startsWith('http://') || imageSrc.startsWith('https://')) {
      return res.redirect(302, imageSrc);
    }

    const parsed = parseDataUrlImage(imageSrc);
    if (!parsed) {
      return res.status(404).send('Unsupported image format');
    }

    res.setHeader('Content-Type', parsed.mimeType);
    res.setHeader('Content-Length', parsed.buffer.length);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).send(parsed.buffer);
  } catch (err) {
    console.error('[Server DB] Error serving store logo:', err);
    return res.status(500).send('Error loading logo');
  }
});

// API: Obter dados da loja pelo slug ou storeId (acesso imediato para clientes cross-device)
app.get('/api/stores/:target', async (req, res) => {
  try {
    const store = await findServerStoreByTargetAsync(req.params.target);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Loja não encontrada.' });
    }
    return res.json({ success: true, store });
  } catch (err) {
    console.error('[Server DB] Error fetching store:', err);
    return res.status(500).json({ success: false, message: 'Erro ao consultar loja.' });
  }
});

// API: Endpoints de Web Push (Tela Desligada / Segundo Plano)
app.get('/api/push/vapid-public-key', (_req, res) => {
  if (!pushVapidConfig.publicKey) {
    return res.status(503).json({ success: false, message: 'Chave push indisponível.' });
  }
  return res.json({ success: true, publicKey: pushVapidConfig.publicKey });
});

app.post('/api/push/subscribe', (req, res) => {
  try {
    const { storeId, role, orderIds, subscription } = req.body || {};
    if (
      !storeId ||
      typeof storeId !== 'string' ||
      (role !== 'ceo' && role !== 'customer') ||
      !subscription?.endpoint ||
      !subscription?.keys?.p256dh ||
      !subscription?.keys?.auth
    ) {
      return res.status(400).json({ success: false, message: 'Assinatura push inválida.' });
    }

    const endpointHash = crypto
      .createHash('sha256')
      .update(`${storeId}::${role}::${subscription.endpoint}`)
      .digest('hex')
      .slice(0, 28);
    const existing = memoryPushSubscriptions[endpointHash];
    const incomingOrderIds = Array.isArray(orderIds)
      ? orderIds.filter((id: unknown) => typeof id === 'string' && id.trim())
      : [];
    const mergedOrderIds = Array.from(
      new Set([...(existing?.orderIds || []), ...incomingOrderIds])
    ).slice(-50);

    memoryPushSubscriptions[endpointHash] = {
      key: endpointHash,
      endpoint: subscription.endpoint,
      storeId,
      role,
      orderIds: mergedOrderIds,
      subscription: {
        endpoint: String(subscription.endpoint),
        expirationTime: subscription.expirationTime ?? null,
        keys: {
          p256dh: String(subscription.keys.p256dh),
          auth: String(subscription.keys.auth),
        },
      },
      updatedAt: new Date().toISOString(),
    };
    savePushSubscriptionsToDisk();
    return res.json({ success: true, subscribedOrders: mergedOrderIds.length });
  } catch (err) {
    console.error('[Server Push] Error saving subscription:', err);
    return res.status(500).json({ success: false, message: 'Erro ao salvar assinatura push.' });
  }
});

app.post('/api/push/unsubscribe', (req, res) => {
  try {
    const { endpoint, storeId, role } = req.body || {};
    if (!endpoint) {
      return res.status(400).json({ success: false, message: 'Endpoint obrigatório.' });
    }
    let removed = 0;
    for (const [k, v] of Object.entries(memoryPushSubscriptions)) {
      if (
        v.endpoint === endpoint &&
        (!storeId || v.storeId === storeId) &&
        (!role || v.role === role)
      ) {
        delete memoryPushSubscriptions[k];
        removed++;
      }
    }
    if (removed > 0) savePushSubscriptionsToDisk();
    return res.json({ success: true, removed });
  } catch {
    return res.status(500).json({ success: false });
  }
});

app.post('/api/push/notify-order-status', async (req, res) => {
  try {
    const { storeId, order } = req.body || {};
    if (!storeId || !order?.id || !order?.status) {
      return res.status(400).json({ success: false });
    }
    const copy = buildCustomerOrderPushCopy(order, order.status);
    const result = await dispatchWebPush(
      storeId,
      'customer',
      {
        title: copy.title,
        body: copy.body,
        url: `/?store=${encodeURIComponent(storeId)}`,
        tag: `order-${order.id}-${order.status}`,
        storeId,
        orderId: order.id,
        role: 'customer',
        status: order.status,
      },
      order.id
    );
    return res.json({ success: true, ...result });
  } catch {
    return res.status(500).json({ success: false });
  }
});

app.post('/api/push/test', async (req, res) => {
  try {
    const { storeId, role, delaySeconds } = req.body || {};
    if (!storeId || (role !== 'ceo' && role !== 'customer')) {
      return res.status(400).json({ success: false, message: 'Parâmetros inválidos.' });
    }
    const delayMs = Math.min(Math.max(Number(delaySeconds) || 0, 0), 15) * 1000;
    const storeName = memoryStores[storeId]?.storeName || 'CARDAPP';

    const sendNow = () =>
      dispatchWebPush(storeId, role, {
        title: role === 'ceo' ? `🔔 Teste Push CEO • ${storeName}` : `🔔 Teste Push • ${storeName}`,
        body: 'Notificação em segundo plano funcionando! Funciona mesmo com a tela desligada.',
        url: role === 'ceo' ? '/?view=ceo' : `/?store=${encodeURIComponent(storeId)}`,
        tag: `cardapp-test-${Date.now()}`,
        storeId,
        role,
      });

    if (delayMs > 0) {
      setTimeout(() => {
        sendNow().catch(() => {});
      }, delayMs);
      return res.json({ success: true, scheduledInMs: delayMs });
    }

    const result = await sendNow();
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Server Push] Error sending test push:', err);
    return res.status(500).json({ success: false, message: 'Erro ao enviar teste push.' });
  }
});

// API: Sincronizar Pedidos da Loja + Disparar Web Push Automático
app.post('/api/stores/:storeId/orders', (req, res) => {
  try {
    const { storeId } = req.params;
    const { order } = req.body;
    if (!storeId || !order?.id) {
      return res.status(400).json({ success: false, message: 'Dados do pedido inválidos.' });
    }

    if (!Array.isArray(memoryOrders[storeId])) {
      memoryOrders[storeId] = [];
    }

    const existingIdx = memoryOrders[storeId].findIndex((o: any) => o.id === order.id);
    const prevOrder = existingIdx > -1 ? memoryOrders[storeId][existingIdx] : null;

    if (existingIdx > -1) {
      memoryOrders[storeId][existingIdx] = order;
    } else {
      memoryOrders[storeId].unshift(order);
    }
    saveOrdersToDisk();

    // Dispara push em segundo plano (sem bloquear a resposta HTTP)
    const storeName = memoryStores[storeId]?.storeName || 'Sua Loja';
    if (!prevOrder && (!order.status || order.status === 'recebido')) {
      const displayId = String(order.displayId || '#00001');
      const totalFormatted = Number(order.total || 0).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });
      const deliveryLabel =
        order.customer?.deliveryType === 'mesa'
          ? `Mesa ${order.customer?.tableNumber || ''}`
          : order.customer?.deliveryType === 'retirada'
          ? 'Retirada no Balcão'
          : 'Entrega Delivery';

      dispatchWebPush(storeId, 'ceo', {
        title: `🛎️ Novo Pedido ${displayId} • ${storeName}`,
        body: `${order.customer?.name || 'Cliente'} • ${totalFormatted} (${deliveryLabel})`,
        url: '/?view=ceo',
        tag: `new-order-${order.id}`,
        storeId,
        orderId: order.id,
        role: 'ceo',
        status: order.status || 'recebido',
      }).catch(() => {});
    } else if ((!prevOrder && order.status && order.status !== 'recebido') || (prevOrder && prevOrder.status !== order.status)) {
      const copy = buildCustomerOrderPushCopy(order, order.status);
      dispatchWebPush(
        storeId,
        'customer',
        {
          title: copy.title,
          body: copy.body,
          url: `/?store=${encodeURIComponent(storeId)}`,
          tag: `order-${order.id}-${order.status}`,
          storeId,
          orderId: order.id,
          role: 'customer',
          status: order.status,
        },
        order.id
      ).catch(() => {});
    }

    return res.json({ success: true, order });
  } catch (err) {
    console.error('[Server DB] Error saving order:', err);
    return res.status(500).json({ success: false, message: 'Erro ao salvar pedido.' });
  }
});

// API: Listar Pedidos da Loja
app.get('/api/stores/:storeId/orders', (req, res) => {
  try {
    const { storeId } = req.params;
    const orders = memoryOrders[storeId] || [];
    return res.json({ success: true, orders });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao listar pedidos.' });
  }
});

// API: Rastreio de Pedido para o Cliente
app.get('/api/stores/:storeId/orders/:orderId', (req, res) => {
  try {
    const { storeId, orderId } = req.params;
    const orders = memoryOrders[storeId] || [];
    const found = orders.find((o: any) => o.id === orderId);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Pedido não encontrado.' });
    }
    return res.json({ success: true, order: found });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao consultar pedido.' });
  }
});

async function startServer() {
  const isPageNavigationCandidate = (req: express.Request): boolean => {
    const p = req.path || '/';
    if (
      p.startsWith('/api/') ||
      p.startsWith('/@') ||
      p.startsWith('/src/') ||
      p.startsWith('/node_modules/') ||
      p.startsWith('/assets/')
    ) {
      return false;
    }
    const lastSeg = p.split('/').pop() || '';
    if (lastSeg.includes('.')) {
      return false;
    }
    return true;
  };

  // Pré-aquecer lojas salvas no Firestore para a memória do servidor quando disponível
  if (db && adminFirestoreAvailable) {
    try {
      const snap = await db.collection('stores').limit(100).get();
      for (const d of snap.docs) {
        const full = d.data() as any;
        if (d.id && !memoryStores[d.id]) {
          const sName = full?.storeName || 'Minha Loja';
          const sSlug = full?.slug || slugify(sName);
          memoryStores[d.id] = {
            storeId: d.id,
            storeName: sName,
            slug: sSlug,
            previousSlugs: [sSlug],
            settings: full?.settings || { storeName: sName },
            categories: Array.isArray(full?.categories) ? full.categories : [],
            products: Array.isArray(full?.products) ? full.products : [],
            updatedAt: full?.updatedAt || new Date().toISOString(),
          };
        }
      }
      saveStoresToDisk();
      console.log(`[Server DB] Hydrated ${Object.keys(memoryStores).length} stores into memory.`);
    } catch (e) {
      if (isPermissionDeniedError(e)) {
        adminFirestoreAvailable = false;
      } else {
        console.warn('[Server DB] Startup Firestore hydration notice:', e);
      }
    }
  }

  // Servir /sw.js explicitamente com escopo raiz e sem cache antes de qualquer fallback SPA
  app.get('/sw.js', (_req, res) => {
    const prodSw = path.resolve(__dirname, 'dist', 'sw.js');
    const devSw = path.resolve(__dirname, 'public', 'sw.js');
    const finalSw = isProd && fs.existsSync(prodSw) ? prodSw : devSw;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(finalSw);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('*', async (req, res, next) => {
      if (!isPageNavigationCandidate(req)) {
        return next();
      }
      try {
        const target = extractStoreTargetFromExpressReq(req);
        const store = target ? await findServerStoreByTargetAsync(target) : null;
        if (!store) {
          return next();
        }
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const ogHtml = injectStoreOpenGraphHtml(rawHtml, store, req);
        const transformedHtml = await vite.transformIndexHtml(req.originalUrl, ogHtml);
        return res.status(200).set({ 'Content-Type': 'text/html' }).end(transformedHtml);
      } catch (err) {
        console.warn('[OG Dev Middleware] fallback:', err);
        return next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req, res) => {
      try {
        const distIndex = path.join(distPath, 'index.html');
        const rawHtml = fs.readFileSync(distIndex, 'utf8');
        const target = isPageNavigationCandidate(req)
          ? extractStoreTargetFromExpressReq(req)
          : '';
        const store = target ? await findServerStoreByTargetAsync(target) : null;
        if (store) {
          const ogHtml = injectStoreOpenGraphHtml(rawHtml, store, req);
          return res.status(200).set({ 'Content-Type': 'text/html' }).end(ogHtml);
        }
        return res.status(200).set({ 'Content-Type': 'text/html' }).end(rawHtml);
      } catch {
        return res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CARDAPP server running on http://0.0.0.0:${port}`);
  });
}

startServer();
