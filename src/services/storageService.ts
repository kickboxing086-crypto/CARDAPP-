import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
  serverTimestamp,
  WriteBatch,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { Product, Order, StoreSettings, OrderStatus, Category } from '../types';
import {
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_SETTINGS,
  INITIAL_CATEGORIES,
} from '../data/initialData';
import { encryptDataForFirestore, decryptDataFromFirestore, sha256HexAsync } from '../utils/crypto';
import { slugifyStoreName } from '../utils/constants';

let broadcastChannel: BroadcastChannel | null = null;
const localStorageQuotaFallbackKeys = new Set<string>();

try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel('cardapp_orders_realtime_sync');
    broadcastChannel.onmessage = (event) => {
      if (event.data?.type === 'ORDER_CREATED' || event.data?.type === 'DATA_UPDATED') {
        const targetStore = event.data?.storeId as string | undefined;
        if (targetStore) {
          localStorageQuotaFallbackKeys.delete(`cardapp_orders_${targetStore}`);
          localStorageQuotaFallbackKeys.delete(`cardapp_products_${targetStore}`);
        }
        storageService.notifyChange();
      }
    };
  }
} catch {
  // ignore
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key.startsWith('cardapp_')) {
      if (e.key) {
        localStorageQuotaFallbackKeys.delete(e.key);
      } else {
        localStorageQuotaFallbackKeys.clear();
      }
      storageService.notifyChange();
    }
  });

  window.addEventListener('focus', () => {
    storageService.notifyChange();
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        storageService.notifyChange();
      }
    });
  }
}

export function sanitizeForFirestore<T>(data: T): T {
  try {
    return JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

export function normalizeStoreSettings(parsed?: Partial<StoreSettings> | null): StoreSettings {
  if (!parsed || typeof parsed !== 'object') {
    return { ...INITIAL_SETTINGS };
  }
  const rawHex = typeof parsed.themeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.themeColor.trim())
    ? parsed.themeColor.trim().toUpperCase()
    : INITIAL_SETTINGS.themeColor || '#F59E0B';
  const rawSurface =
    parsed.themeSurface === 'claro' || parsed.themeSurface === 'suave' || parsed.themeSurface === 'escuro'
      ? parsed.themeSurface
      : INITIAL_SETTINGS.themeSurface || 'claro';

  return {
    ...INITIAL_SETTINGS,
    ...parsed,
    themeColor: rawHex,
    themeSurface: rawSurface,
    serviceModes: {
      ...INITIAL_SETTINGS.serviceModes,
      ...(parsed.serviceModes || {}),
    },
    paymentMethods: {
      ...INITIAL_SETTINGS.paymentMethods,
      ...(parsed.paymentMethods || {}),
    },
    operatingHours: {
      ...INITIAL_SETTINGS.operatingHours,
      ...(parsed.operatingHours || {}),
    },
    deliveryNeighborhoods: Array.isArray(parsed.deliveryNeighborhoods)
      ? parsed.deliveryNeighborhoods
      : INITIAL_SETTINGS.deliveryNeighborhoods,
    tables: Array.isArray(parsed.tables) ? parsed.tables : INITIAL_SETTINGS.tables,
  };
}

function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    localStorageQuotaFallbackKeys.delete(key);
    return true;
  } catch (err) {
    localStorageQuotaFallbackKeys.add(key);
    console.warn(`localStorage write warning (${key}):`, err);
    return false;
  }
}

const inMemoryProductsByStore: Record<string, Product[]> = {};
const inMemoryOrdersByStore: Record<string, Order[]> = {};
const inMemorySettingsByStore: Record<string, StoreSettings> = {};
const inMemoryCategoriesByStore: Record<string, Category[]> = {};
const inMemoryPendingOrdersByStore: Record<string, Record<string, number>> = {};
const inMemoryWriteKeysByStore: Record<string, string> = {};
const knownCloudStoreRoots = new Set<string>();
const ACTIVE_ORDER_ID_KEY = 'cardapp_active_order_id_v3';
const STORE_WRITE_KEY_PREFIX = 'cardapp_store_write_key_';

function generateRandomWriteKeyHex(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`
    .replace(/[^a-f0-9]/gi, 'a')
    .padEnd(48, '0')
    .slice(0, 48)
    .toLowerCase();
}

function logStructuredFirestoreIssue(error: unknown, operationType: OperationType, path: string | null) {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
    try {
      handleFirestoreError(error, operationType, path);
    } catch {
      // Structured FirestoreErrorInfo already logged by handleFirestoreError
    }
  } else {
    console.warn(`Firestore ${operationType} fallback (${path || 'unknown'}):`, msg);
  }
}

function compactOrderForStorage(order: Order): Order {
  return {
    ...order,
    items: (order.items || []).map((item) => ({
      ...item,
      product: item.product?.image ? { ...item.product, image: '' } : item.product,
    })),
  };
}

export const storageService = {
  currentStoreId: 'default_store',
  authRole: null as 'super_admin' | 'store_admin' | null,
  authStoreId: null as string | null,
  authUid: null as string | null,
  listeners: [] as (() => void)[],
  unsubscribers: [] as Unsubscribe[],
  watchedClientOrderKeys: new Set<string>(),

  setAuthContext(role: 'super_admin' | 'store_admin' | null, storeId: string | null) {
    const nextUid = auth.currentUser?.uid || null;
    const changed =
      this.authRole !== role ||
      this.authStoreId !== storeId ||
      this.authUid !== nextUid;
    this.authRole = role;
    this.authStoreId = storeId;
    this.authUid = nextUid;
    if (changed) {
      this.initFirestoreSync();
    }
  },

  canAccessStoreOrders(targetStore: string): boolean {
    if (!auth.currentUser) return false;
    if (this.authRole === 'super_admin') return true;
    return this.authRole === 'store_admin' && this.authStoreId === targetStore;
  },

  getProductsKey(): string {
    return `cardapp_products_${this.currentStoreId}`;
  },
  getOrdersKey(): string {
    return `cardapp_orders_${this.currentStoreId}`;
  },
  getSettingsKey(): string {
    return `cardapp_settings_${this.currentStoreId}`;
  },
  getCategoriesKey(): string {
    return `cardapp_categories_${this.currentStoreId}`;
  },

  setStoreId(storeId: string, initialStoreName?: string, initialPhone?: string) {
    const cleanId = storeId || 'default_store';
    const changed = this.currentStoreId !== cleanId;
    this.currentStoreId = cleanId;

    if (cleanId !== 'default_store' && cleanId !== 'master_admin') {
      const prodKey = this.getProductsKey();
      if (!Array.isArray(inMemoryProductsByStore[cleanId]) && localStorage.getItem(prodKey) === null) {
        inMemoryProductsByStore[cleanId] = [];
        safeSetLocalStorage(prodKey, JSON.stringify([]));
      }
      const ordKey = this.getOrdersKey();
      if (!Array.isArray(inMemoryOrdersByStore[cleanId]) && localStorage.getItem(ordKey) === null) {
        inMemoryOrdersByStore[cleanId] = [];
        safeSetLocalStorage(ordKey, JSON.stringify([]));
      }
      const catKey = this.getCategoriesKey();
      if (!Array.isArray(inMemoryCategoriesByStore[cleanId]) && localStorage.getItem(catKey) === null) {
        const defaultCats = [{ id: 'todos', name: 'Todos os itens' }];
        inMemoryCategoriesByStore[cleanId] = defaultCats;
        safeSetLocalStorage(catKey, JSON.stringify(defaultCats));
      }
      const setKey = this.getSettingsKey();
      if (!inMemorySettingsByStore[cleanId] && localStorage.getItem(setKey) === null) {
        const freshSettings: StoreSettings = normalizeStoreSettings({
          storeName: initialStoreName || 'Minha Loja',
          phoneWhatsapp: initialPhone || '',
          logoBase64: '',
          tagline: 'Cardápio Digital exclusivo com atendimento rápido e prático',
          instagramHandle: '',
          address: '',
          pixKey: '',
          deliveryNeighborhoods: [],
          isOpen: true,
        });
        inMemorySettingsByStore[cleanId] = freshSettings;
        safeSetLocalStorage(setKey, JSON.stringify(freshSettings));
      } else if (!inMemorySettingsByStore[cleanId]) {
        try {
          const raw = localStorage.getItem(setKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              inMemorySettingsByStore[cleanId] = normalizeStoreSettings(parsed);
            }
          }
        } catch {}
      }
    }

    if (changed) {
      this.initFirestoreSync();
      this.notifyChange();
    }
  },

  generateWriteKey(): string {
    return generateRandomWriteKeyHex();
  },

  getStoreWriteKey(storeId?: string): string | null {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return null;
    }
    const mem = inMemoryWriteKeysByStore[cleanId];
    if (typeof mem === 'string' && mem.length >= 32) {
      return mem;
    }
    try {
      const stored = localStorage.getItem(`${STORE_WRITE_KEY_PREFIX}${cleanId}`);
      if (stored && stored.trim().length >= 32) {
        inMemoryWriteKeysByStore[cleanId] = stored.trim();
        return stored.trim();
      }
    } catch {}
    return null;
  },

  setStoreWriteKey(storeId: string, writeKey?: string): string | null {
    const cleanId = (storeId || '').trim();
    const cleanKey = (writeKey || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin' || cleanKey.length < 32) {
      return null;
    }
    inMemoryWriteKeysByStore[cleanId] = cleanKey;
    safeSetLocalStorage(`${STORE_WRITE_KEY_PREFIX}${cleanId}`, cleanKey);
    return cleanKey;
  },

  ensureStoreWriteKey(storeId: string): string {
    const existing = this.getStoreWriteKey(storeId);
    if (existing) return existing;
    const created = this.generateWriteKey();
    this.setStoreWriteKey(storeId, created);
    return created;
  },

  canWriteStoreToFirestore(storeId?: string): boolean {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }
    return Boolean(auth.currentUser || this.getStoreWriteKey(cleanId));
  },

  async ensureStoreDocument(
    storeId?: string,
    storeName?: string,
    preferredWriteKey?: string
  ): Promise<boolean> {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }

    let resolvedName = (storeName || '').trim();
    if (!resolvedName || resolvedName === 'Minha Loja') {
      try {
        const memName = (inMemorySettingsByStore[cleanId]?.storeName || '').trim();
        if (memName && memName !== 'Minha Loja') {
          resolvedName = memName;
        } else {
          const stored = localStorage.getItem(`cardapp_settings_${cleanId}`);
          if (stored) {
            const parsedName = (JSON.parse(stored)?.storeName || '').trim();
            if (parsedName) resolvedName = parsedName;
          }
        }
      } catch {}
    }
    if (!resolvedName) resolvedName = 'Minha Loja';

    const isFirebaseBootstrapAdmin =
      auth.currentUser?.email?.toLowerCase() === 'kickboxing086@gmail.com' &&
      auth.currentUser?.emailVerified === true;

    let writeKey = preferredWriteKey
      ? this.setStoreWriteKey(cleanId, preferredWriteKey)
      : this.getStoreWriteKey(cleanId);

    const storeRootRef = doc(db, 'stores', cleanId);
    try {
      const rootSnap = await getDoc(storeRootRef);
      const slug = slugifyStoreName(resolvedName);
      const validSlug = Boolean(slug && slug.length >= 2 && slug !== 'minha-loja' && slug !== 'cardapp-digital');

      if (!rootSnap.exists()) {
        if (!writeKey) {
          writeKey = this.ensureStoreWriteKey(cleanId);
        }
        const writeKeyHash = await sha256HexAsync(writeKey);
        const batch = writeBatch(db);
        batch.set(storeRootRef, {
          id: cleanId,
          storeName: resolvedName.slice(0, 120),
          writeKeyHash,
          ...(auth.currentUser && !isFirebaseBootstrapAdmin ? { ownerUid: auth.currentUser.uid } : {}),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stores', cleanId, '_writeAuth', 'proof'), {
          proof: writeKey,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        knownCloudStoreRoots.add(cleanId);
        if (validSlug) {
          this.syncStoreSlug(cleanId, resolvedName).catch(() => {});
        }
        return true;
      }

      knownCloudStoreRoots.add(cleanId);
      const existingData = rootSnap.data() as {
        storeName?: string;
        ownerUid?: string;
        writeKeyHash?: string;
      };
      const existingHash = existingData?.writeKeyHash;
      const localHash = writeKey ? await sha256HexAsync(writeKey) : '';
      const hasValidProof = Boolean(writeKey && existingHash && localHash === existingHash);
      const hasFirebaseOwnerOrAdmin = Boolean(
        auth.currentUser &&
          (isFirebaseBootstrapAdmin ||
            !existingData?.ownerUid ||
            existingData.ownerUid === auth.currentUser.uid)
      );

      if (!hasValidProof && !hasFirebaseOwnerOrAdmin) {
        return false;
      }

      // Se a loja existente ainda não tinha writeKeyHash e o usuário autenticado é dono/admin, vincula um novo hash
      let nextHash = existingHash;
      if (!nextHash && hasFirebaseOwnerOrAdmin) {
        if (!writeKey) {
          writeKey = this.ensureStoreWriteKey(cleanId);
        }
        nextHash = await sha256HexAsync(writeKey);
      }

      const batch = writeBatch(db);
      batch.set(
        storeRootRef,
        {
          id: cleanId,
          storeName: resolvedName.slice(0, 120),
          ...(nextHash ? { writeKeyHash: nextHash } : {}),
          ...(auth.currentUser && !isFirebaseBootstrapAdmin ? { ownerUid: auth.currentUser.uid } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (writeKey && nextHash) {
        batch.set(doc(db, 'stores', cleanId, '_writeAuth', 'proof'), {
          proof: writeKey,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (validSlug) {
        this.syncStoreSlug(cleanId, resolvedName).catch(() => {});
      }
      return true;
    } catch (err) {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${cleanId}`);
      return false;
    }
  },

  async commitStoreBatch(
    storeId: string,
    populate: (batch: WriteBatch) => void,
    options?: {
      ensureRoot?: boolean;
      storeName?: string;
      pathForError?: string;
      operationType?: OperationType;
    }
  ): Promise<boolean> {
    const cleanId = (storeId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }

    try {
      if (options?.ensureRoot || !knownCloudStoreRoots.has(cleanId)) {
        const rootOk = await this.ensureStoreDocument(cleanId, options?.storeName);
        if (!rootOk) return false;
      }

      const writeKey = this.getStoreWriteKey(cleanId);
      if (!writeKey && !auth.currentUser) {
        return false;
      }

      const batch = writeBatch(db);
      if (writeKey) {
        batch.set(doc(db, 'stores', cleanId, '_writeAuth', 'proof'), {
          proof: writeKey,
          updatedAt: serverTimestamp(),
        });
      }
      populate(batch);
      await batch.commit();
      return true;
    } catch (err) {
      logStructuredFirestoreIssue(
        err,
        options?.operationType || OperationType.WRITE,
        options?.pathForError || `stores/${cleanId}`
      );
      return false;
    }
  },

  async syncStoreSlug(storeId?: string, storeName?: string): Promise<void> {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return;
    }
    const cleanName = (storeName || '').trim();
    const slug = slugifyStoreName(cleanName);
    if (!slug || slug.length < 2 || slug === 'minha-loja' || slug === 'cardapp-digital') {
      return;
    }
    try {
      let targetSlug = slug;
      const existingSnap = await getDoc(doc(db, 'storeSlugs', slug));
      if (existingSnap.exists()) {
        const existingOwnerStoreId = (existingSnap.data() as { storeId?: string })?.storeId;
        if (existingOwnerStoreId && existingOwnerStoreId !== cleanId) {
          const idSuffix = cleanId.replace(/[^a-z0-9]/gi, '').slice(-4).toLowerCase() || '2';
          targetSlug = `${slug.slice(0, 72)}-${idSuffix}`;
          const suffixSnap = await getDoc(doc(db, 'storeSlugs', targetSlug));
          if (suffixSnap.exists() && (suffixSnap.data() as { storeId?: string })?.storeId !== cleanId) {
            return;
          }
        }
      }
      await this.commitStoreBatch(
        cleanId,
        (batch) => {
          batch.set(
            doc(db, 'storeSlugs', targetSlug),
            {
              slug: targetSlug,
              storeId: cleanId,
              storeName: (cleanName || 'Minha Loja').slice(0, 120),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        },
        { ensureRoot: false, storeName: cleanName, pathForError: `storeSlugs/${targetSlug}` }
      );
    } catch {
      // ignore slug collision without blocking store creation
    }
  },

  async syncAllStoreDataToFirestore(storeId?: string, storeName?: string): Promise<boolean> {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }

    try {
      let localSettings: StoreSettings | null = inMemorySettingsByStore[cleanId] || null;
      if (!localSettings) {
        try {
          const rawSet = localStorage.getItem(`cardapp_settings_${cleanId}`);
          if (rawSet) localSettings = JSON.parse(rawSet);
        } catch {}
      }

      const localName = (localSettings?.storeName || '').trim();
      const paramName = (storeName || '').trim();
      const effectiveName =
        (localName && localName !== 'Minha Loja' ? localName : '') ||
        (paramName && paramName !== 'Minha Loja' ? paramName : '') ||
        localName ||
        paramName ||
        'Minha Loja';

      const rootOk = await this.ensureStoreDocument(cleanId, effectiveName);
      if (!rootOk) return false;

      if (localSettings) {
        const okSet = await this.commitStoreBatch(
          cleanId,
          (batch) => {
            batch.set(
              doc(db, 'stores', cleanId, 'settings', 'current'),
              encryptDataForFirestore(localSettings)
            );
          },
          {
            storeName: effectiveName,
            pathForError: `stores/${cleanId}/settings/current`,
          }
        );
        if (okSet) this.clearSettingsPending(cleanId);
      }

      try {
        let cats: Category[] | null = inMemoryCategoriesByStore[cleanId] || null;
        if (!cats) {
          const rawCats = localStorage.getItem(`cardapp_categories_${cleanId}`);
          if (rawCats) cats = JSON.parse(rawCats) as Category[];
        }
        if (Array.isArray(cats) && cats.length > 0) {
          let allCatsOk = true;
          for (let i = 0; i < cats.length; i += 6) {
            const chunk = cats.slice(i, i + 6);
            const ok = await this.commitStoreBatch(
              cleanId,
              (batch) => {
                chunk.forEach((cat) => {
                  if (cat?.id) {
                    batch.set(
                      doc(db, 'stores', cleanId, 'categories', cat.id),
                      encryptDataForFirestore(cat)
                    );
                  }
                });
              },
              { pathForError: `stores/${cleanId}/categories` }
            );
            if (!ok) allCatsOk = false;
          }
          if (allCatsOk) this.clearCategoriesPending(cleanId);
        }
      } catch {}

      try {
        const rawProds = localStorage.getItem(`cardapp_products_${cleanId}`);
        const prods = rawProds
          ? (JSON.parse(rawProds) as Product[])
          : inMemoryProductsByStore[cleanId] || null;
        if (Array.isArray(prods) && prods.length > 0) {
          const validChunks: { id: string; enc: any }[] = [];
          for (const prod of prods) {
            if (!prod?.id) continue;
            const enc = encryptDataForFirestore(prod);
            if (typeof enc?.payload === 'string' && enc.payload.length >= 495000) {
              console.warn(`Produto "${prod.name}" excede o limite de tamanho do Firestore.`);
              continue;
            }
            validChunks.push({ id: prod.id, enc });
          }
          for (let i = 0; i < validChunks.length; i += 6) {
            const chunk = validChunks.slice(i, i + 6);
            const ok = await this.commitStoreBatch(
              cleanId,
              (batch) => {
                chunk.forEach((item) => {
                  batch.set(doc(db, 'stores', cleanId, 'products', item.id), item.enc);
                });
              },
              { pathForError: `stores/${cleanId}/products` }
            );
            if (ok) {
              chunk.forEach((item) => this.clearProductPending(item.id, cleanId));
            }
          }
        }
      } catch {}
      this.syncStoreToServer(cleanId).catch(() => {});
      return true;
    } catch (err) {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${cleanId}`);
      return false;
    }
  },

  async syncStoreToServer(storeId?: string): Promise<boolean> {
    const cleanId = storeId || this.currentStoreId;
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }
    try {
      let settings: StoreSettings | undefined = inMemorySettingsByStore[cleanId];
      if (!settings) {
        const rawSettings = localStorage.getItem(`cardapp_settings_${cleanId}`);
        if (rawSettings) settings = normalizeStoreSettings(JSON.parse(rawSettings));
      }
      if (!settings && cleanId === this.currentStoreId) {
        settings = this.getSettings();
      }

      let categories: Category[] | undefined = inMemoryCategoriesByStore[cleanId];
      if (!categories) {
        const rawCategories = localStorage.getItem(`cardapp_categories_${cleanId}`);
        if (rawCategories) categories = JSON.parse(rawCategories);
      }
      if (!categories && cleanId === this.currentStoreId) {
        categories = this.getCategories();
      }

      let products: Product[] | undefined = inMemoryProductsByStore[cleanId];
      if (!products) {
        const rawProducts = localStorage.getItem(`cardapp_products_${cleanId}`);
        if (rawProducts) products = JSON.parse(rawProducts);
      }
      if (!products && cleanId === this.currentStoreId) {
        products = this.getProducts();
      }

      const effectiveName = (settings?.storeName || '').trim() || 'Minha Loja';
      const slug = slugifyStoreName(effectiveName);

      const res = await fetch('/api/stores/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: cleanId,
          storeName: effectiveName,
          slug,
          settings: settings || undefined,
          categories: Array.isArray(categories) ? categories : undefined,
          products: Array.isArray(products) ? products : undefined,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async resolveStoreTarget(
    param: string
  ): Promise<{ storeId: string; storeName?: string; fromServer?: boolean } | null> {
    let decoded = (param || '').trim();
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // keep raw
    }
    // Remove prefixos de protocolo e domínio caso a URL inteira tenha sido passada
    decoded = decoded.replace(/^https?:\/\//i, '');
    decoded = decoded.replace(/^(?:www\.)?cardapp[^\/]*\//i, '');
    const clean = decoded.trim().replace(/^\/+|[\s/.,;!?)"']+$/g, '');
    if (!clean || clean === 'default_store' || clean === 'master_admin') {
      return null;
    }

    const slug = slugifyStoreName(clean);
    const candidates = Array.from(
      new Set([
        clean,
        clean.toLowerCase(),
        ...(slug && slug.length >= 2 ? [slug] : []),
        clean.replace(/[\s_]+/g, '-').toLowerCase(),
      ].filter((c) => Boolean(c) && c.length >= 2 && c !== 'minha-loja'))
    );

    const hydrateServerPayload = (s: any): { storeId: string; storeName?: string; fromServer: true } => {
      if (s.settings) {
        const normalized = normalizeStoreSettings({
          ...s.settings,
          storeName: s.settings.storeName || s.storeName || 'Minha Loja',
        });
        const isPendingSettings = Boolean(this.getPendingSettingsTimestamp(s.storeId));
        let localSettingsTs = 0;
        try {
          const existing =
            inMemorySettingsByStore[s.storeId] ||
            (() => {
              const raw = localStorage.getItem(`cardapp_settings_${s.storeId}`);
              return raw ? (JSON.parse(raw) as StoreSettings) : null;
            })();
          if (existing?.updatedAt) {
            localSettingsTs = Date.parse(existing.updatedAt) || 0;
          }
        } catch {}
        const remoteSettingsTs = normalized?.updatedAt ? Date.parse(normalized.updatedAt) || 0 : 0;
        if (!isPendingSettings && (!inMemorySettingsByStore[s.storeId] || localSettingsTs <= remoteSettingsTs)) {
          inMemorySettingsByStore[s.storeId] = normalized;
          safeSetLocalStorage(`cardapp_settings_${s.storeId}`, JSON.stringify(normalized));
        }
      }
      if (Array.isArray(s.categories) && s.categories.length > 0 && !this.getPendingCategoriesTimestamp(s.storeId)) {
        inMemoryCategoriesByStore[s.storeId] = s.categories;
        safeSetLocalStorage(`cardapp_categories_${s.storeId}`, JSON.stringify(s.categories));
      }
      if (Array.isArray(s.products)) {
        const merged = this.mergeProductsWithLocal(s.storeId, s.products, {
          preserveMissingLocal: true,
        });
        inMemoryProductsByStore[s.storeId] = merged;
        safeSetLocalStorage(`cardapp_products_${s.storeId}`, JSON.stringify(merged));
      }
      this.notifyChange();
      return { storeId: s.storeId, storeName: s.storeName, fromServer: true };
    };

    const primaryCandidate = candidates[0] || clean;
    const isValidDocId = /^[a-zA-Z0-9_-]{1,140}$/.test(clean);

    // 1. Consulta em paralelo: backend (com fallback REST público) + Firestore storeSlugs + Firestore stores
    const [serverAttempt, slugAttempt, storeDocAttempt] = await Promise.allSettled([
      fetch(`/api/stores/${encodeURIComponent(primaryCandidate)}`).then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        return data?.success && data?.store?.storeId ? data.store : null;
      }),
      slug && slug.length >= 2
        ? getDoc(doc(db, 'storeSlugs', slug)).then((snap) =>
            snap.exists() ? (snap.data() as { storeId?: string; storeName?: string }) : null
          )
        : Promise.resolve(null),
      isValidDocId
        ? getDoc(doc(db, 'stores', clean)).then((snap) =>
            snap.exists()
              ? { storeId: snap.id, storeName: (snap.data() as { storeName?: string })?.storeName }
              : null
          )
        : Promise.resolve(null),
    ]);

    if (serverAttempt.status === 'fulfilled' && serverAttempt.value) {
      return hydrateServerPayload(serverAttempt.value);
    }

    // Caso o primeiro candidato difira dos demais (ex: espaço ou maiúsculas), tenta os restantes no servidor
    for (const candidate of candidates.slice(1)) {
      try {
        const serverRes = await fetch(`/api/stores/${encodeURIComponent(candidate)}`);
        if (serverRes.ok) {
          const data = await serverRes.json();
          if (data.success && data.store?.storeId) {
            return hydrateServerPayload(data.store);
          }
        }
      } catch {}
    }

    if (slugAttempt.status === 'fulfilled' && slugAttempt.value?.storeId) {
      return {
        storeId: slugAttempt.value.storeId,
        storeName: slugAttempt.value.storeName,
        fromServer: false,
      };
    }

    if (storeDocAttempt.status === 'fulfilled' && storeDocAttempt.value?.storeId) {
      return {
        storeId: storeDocAttempt.value.storeId,
        storeName: storeDocAttempt.value.storeName,
        fromServer: false,
      };
    }

    // Fallback local (mesmo navegador) caso as configurações da loja ainda estejam apenas no localStorage
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('cardapp_settings_')) {
            const candidateId = key.slice('cardapp_settings_'.length);
            if (!candidateId || candidateId === 'default_store' || candidateId === 'master_admin') {
              continue;
            }
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw) as StoreSettings;
            const parsedSlug = slugifyStoreName(parsed?.storeName);
            if (
              candidateId === clean ||
              candidateId.toLowerCase() === clean.toLowerCase() ||
              (slug && slug.length >= 2 && parsedSlug === slug)
            ) {
              return { storeId: candidateId, storeName: parsed?.storeName, fromServer: false };
            }
          }
        }
      }
    } catch {}

    return null;
  },

  async loadStoreFromFirestoreOnce(storeId: string): Promise<boolean> {
    const cleanId = (storeId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }

    let foundAny = false;
    try {
      const [rootRes, settingsRes, catsRes, prodsRes] = await Promise.allSettled([
        getDoc(doc(db, 'stores', cleanId)),
        getDoc(doc(db, 'stores', cleanId, 'settings', 'current')),
        getDocs(collection(db, 'stores', cleanId, 'categories')),
        getDocs(collection(db, 'stores', cleanId, 'products')),
      ]);

      let rootStoreName = '';
      if (rootRes.status === 'fulfilled' && rootRes.value.exists()) {
        foundAny = true;
        rootStoreName = (rootRes.value.data() as { storeName?: string })?.storeName || '';
      }

      if (settingsRes.status === 'fulfilled' && settingsRes.value.exists()) {
        const data = normalizeStoreSettings(decryptDataFromFirestore<StoreSettings>(settingsRes.value.data()));
        const isPendingSettings = Boolean(this.getPendingSettingsTimestamp(cleanId));
        let localSettingsTs = 0;
        try {
          const existing = inMemorySettingsByStore[cleanId] || (() => {
            const existingRaw = localStorage.getItem(`cardapp_settings_${cleanId}`);
            return existingRaw ? (JSON.parse(existingRaw) as StoreSettings) : null;
          })();
          if (existing) {
            localSettingsTs = existing?.updatedAt ? Date.parse(existing.updatedAt) || 0 : 0;
          }
        } catch {}
        const remoteSettingsTs = data?.updatedAt ? Date.parse(data.updatedAt) || 0 : 0;

        if (!isPendingSettings && localSettingsTs <= remoteSettingsTs) {
          foundAny = true;
          inMemorySettingsByStore[cleanId] = data;
          safeSetLocalStorage(`cardapp_settings_${cleanId}`, JSON.stringify(data));
        }
      } else if (rootStoreName) {
        try {
          const existingRaw = localStorage.getItem(`cardapp_settings_${cleanId}`);
          const base = inMemorySettingsByStore[cleanId] || (existingRaw ? JSON.parse(existingRaw) : { ...INITIAL_SETTINGS });
          if (!base.storeName || base.storeName === 'Minha Loja') {
            const updated = normalizeStoreSettings({ ...base, storeName: rootStoreName });
            inMemorySettingsByStore[cleanId] = updated;
            safeSetLocalStorage(`cardapp_settings_${cleanId}`, JSON.stringify(updated));
          }
        } catch {}
      }

      if (catsRes.status === 'fulfilled' && !catsRes.value.empty) {
        if (!this.getPendingCategoriesTimestamp(cleanId)) {
          foundAny = true;
          const categories: Category[] = [];
          catsRes.value.forEach((d) => {
            categories.push(decryptDataFromFirestore<Category>(d.data()));
          });
          inMemoryCategoriesByStore[cleanId] = categories;
          safeSetLocalStorage(`cardapp_categories_${cleanId}`, JSON.stringify(categories));
        }
      }

      if (prodsRes.status === 'fulfilled' && !prodsRes.value.empty) {
        foundAny = true;
        const remoteProducts: Product[] = [];
        prodsRes.value.forEach((d) => {
          remoteProducts.push(decryptDataFromFirestore<Product>(d.data()));
        });
        const merged = this.mergeProductsWithLocal(cleanId, remoteProducts, {
          preserveMissingLocal: true,
        });
        inMemoryProductsByStore[cleanId] = merged;
        safeSetLocalStorage(`cardapp_products_${cleanId}`, JSON.stringify(merged));
      }

      if (foundAny) {
        this.notifyChange();
      }
    } catch (err) {
      console.warn('loadStoreFromFirestoreOnce notice:', err);
    }

    return foundAny;
  },

  initializeNewStore(
    storeId: string,
    storeName: string,
    phoneWhatsapp?: string,
    storeExtras?: {
      logoBase64?: string;
      address?: string;
      tagline?: string;
      instagramHandle?: string;
    },
    writeKey?: string
  ): StoreSettings {
    const cleanId = storeId || `store_${Date.now()}`;
    const resolvedWriteKey = writeKey
      ? this.setStoreWriteKey(cleanId, writeKey) || this.ensureStoreWriteKey(cleanId)
      : this.ensureStoreWriteKey(cleanId);

    const prodKey = `cardapp_products_${cleanId}`;
    const ordKey = `cardapp_orders_${cleanId}`;
    const catKey = `cardapp_categories_${cleanId}`;
    const setKey = `cardapp_settings_${cleanId}`;

    const freshCategories: Category[] = [{ id: 'todos', name: 'Todos os itens' }];
    const freshSettings: StoreSettings = normalizeStoreSettings({
      storeName: storeName || 'Minha Loja',
      phoneWhatsapp: phoneWhatsapp || '',
      logoBase64: storeExtras?.logoBase64 || '',
      tagline: storeExtras?.tagline?.trim() || 'Cardápio Digital exclusivo com atendimento rápido e prático',
      instagramHandle: storeExtras?.instagramHandle?.trim() || '',
      address: storeExtras?.address?.trim() || '',
      pixKey: '',
      deliveryNeighborhoods: [],
      isOpen: true,
      updatedAt: new Date().toISOString(),
    });

    this.markSettingsPending(cleanId);
    this.markCategoriesPending(cleanId);
    inMemoryProductsByStore[cleanId] = [];
    inMemoryOrdersByStore[cleanId] = [];
    inMemoryCategoriesByStore[cleanId] = freshCategories;
    inMemorySettingsByStore[cleanId] = freshSettings;

    safeSetLocalStorage(prodKey, JSON.stringify([]));
    safeSetLocalStorage(ordKey, JSON.stringify([]));
    safeSetLocalStorage(catKey, JSON.stringify(freshCategories));
    safeSetLocalStorage(setKey, JSON.stringify(freshSettings));

    this.syncStoreToServer(cleanId)
      .then((ok) => {
        if (!ok) {
          setTimeout(() => {
            this.syncStoreToServer(cleanId).catch(() => {});
          }, 1200);
        }
      })
      .catch(() => {});

    (async () => {
      const rootOk = await this.ensureStoreDocument(cleanId, freshSettings.storeName, resolvedWriteKey);
      if (!rootOk) return;
      const committed = await this.commitStoreBatch(
        cleanId,
        (batch) => {
          batch.set(
            doc(db, 'stores', cleanId, 'settings', 'current'),
            encryptDataForFirestore(freshSettings)
          );
          freshCategories.forEach((cat) => {
            batch.set(
              doc(db, 'stores', cleanId, 'categories', cat.id),
              encryptDataForFirestore(cat)
            );
          });
        },
        {
          storeName: freshSettings.storeName,
          pathForError: `stores/${cleanId}/settings/current`,
        }
      );
      if (committed) {
        this.clearSettingsPending(cleanId);
        this.clearCategoriesPending(cleanId);
      }
    })().catch((err) => {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${cleanId}`);
    });

    return freshSettings;
  },

  setDemoMenuData(demoSettings: StoreSettings) {
    this.currentStoreId = 'default_store';
    inMemoryProductsByStore['default_store'] = INITIAL_PRODUCTS;
    inMemoryCategoriesByStore['default_store'] = INITIAL_CATEGORIES;
    inMemorySettingsByStore['default_store'] = normalizeStoreSettings({
      ...demoSettings,
      phoneWhatsapp: '',
    });
    safeSetLocalStorage('cardapp_products_default_store', JSON.stringify(INITIAL_PRODUCTS));
    safeSetLocalStorage('cardapp_categories_default_store', JSON.stringify(INITIAL_CATEGORIES));
    safeSetLocalStorage(
      'cardapp_settings_default_store',
      JSON.stringify(inMemorySettingsByStore['default_store'])
    );
    this.notifyChange();
  },

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  },

  notifyChange() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        // ignore listener errors
      }
    });
  },

  watchClientOrderStatus(targetStore: string, orderId: string) {
    if (!targetStore || !orderId || targetStore === 'default_store' || targetStore === 'master_admin') {
      return;
    }
    if (this.canAccessStoreOrders(targetStore)) {
      return;
    }
    const watchKey = `${targetStore}:${orderId}`;
    if (this.watchedClientOrderKeys.has(watchKey)) return;
    this.watchedClientOrderKeys.add(watchKey);

    try {
      const statusRef = doc(db, 'stores', targetStore, 'orderStatus', orderId);
      const unsubStatus = onSnapshot(
        statusRef,
        (snap) => {
          if (this.currentStoreId !== targetStore) return;
          if (this.canAccessStoreOrders(targetStore)) return;
          if (!snap.exists()) return;
          const statusData = snap.data() as {
            status?: OrderStatus;
            statusHistory?: Order['statusHistory'];
            updatedAt?: string;
          };
          if (!statusData?.status) return;

          const pendingOrderMap = this.getPendingOrderMap(targetStore);
          if (pendingOrderMap[orderId]) {
            return;
          }

          const currentOrders = this.readRawOrdersForStore(targetStore);
          let updatedAny = false;
          const nextOrders = currentOrders.map((o) => {
            if (o.id !== orderId) return o;

            const localHist = o.statusHistory || [];
            const remoteHist = Array.isArray(statusData.statusHistory) ? statusData.statusHistory : [];
            const localLastTs = localHist.length
              ? Date.parse(localHist[localHist.length - 1].timestamp || '') || 0
              : 0;
            const remoteLastTs = remoteHist.length
              ? Date.parse(remoteHist[remoteHist.length - 1].timestamp || '') || 0
              : statusData.updatedAt
              ? Date.parse(statusData.updatedAt) || 0
              : 0;

            const isRemoteNewer =
              remoteHist.length > localHist.length ||
              (remoteHist.length === localHist.length && remoteLastTs > localLastTs) ||
              (localHist.length === 0 && o.status !== statusData.status);

            if (
              isRemoteNewer &&
              (o.status !== statusData.status || remoteHist.length !== localHist.length)
            ) {
              updatedAny = true;
              return {
                ...o,
                status: statusData.status!,
                statusHistory: remoteHist.length > 0 ? remoteHist : o.statusHistory,
              };
            }
            return o;
          });
          if (updatedAny) {
            inMemoryOrdersByStore[targetStore] = nextOrders;
            safeSetLocalStorage(`cardapp_orders_${targetStore}`, JSON.stringify(nextOrders));
            this.notifyChange();
          }
        },
        () => {
          // fallback silencioso
        }
      );
      this.unsubscribers.push(unsubStatus);
    } catch {
      // ignore
    }
  },

  // Initialize Firestore listeners for live real-time sync across devices
  initFirestoreSync() {
    this.unsubscribers.forEach((u) => {
      try {
        u();
      } catch {
        // ignore
      }
    });
    this.unsubscribers = [];
    this.watchedClientOrderKeys.clear();

    const targetStore = this.currentStoreId;

    try {
      // Live sync for Settings (Criptografado)
      const settingsRef = doc(db, 'stores', targetStore, 'settings', 'current');
      const unsubSettings = onSnapshot(
        settingsRef,
        (snap) => {
          if (this.currentStoreId !== targetStore) return;
          if (snap.exists()) {
            const data = decryptDataFromFirestore<StoreSettings>(snap.data());
            const isPending = Boolean(this.getPendingSettingsTimestamp(targetStore));
            let localSettings: StoreSettings | null = null;
            let localTs = 0;
            try {
              const rawLocal = localStorage.getItem(`cardapp_settings_${targetStore}`);
              if (rawLocal) {
                localSettings = JSON.parse(rawLocal) as StoreSettings;
                localTs = localSettings?.updatedAt ? Date.parse(localSettings.updatedAt) || 0 : 0;
              }
            } catch {}
            const remoteTs = data?.updatedAt ? Date.parse(data.updatedAt) || 0 : 0;

            if (isPending || (localSettings && localTs > remoteTs)) {
              if (this.canWriteStoreToFirestore(targetStore) && localSettings) {
                this.commitStoreBatch(
                  targetStore,
                  (batch) => {
                    batch.set(settingsRef, encryptDataForFirestore(localSettings));
                  },
                  {
                    ensureRoot: true,
                    storeName: localSettings.storeName,
                    pathForError: `stores/${targetStore}/settings/current`,
                  }
                )
                  .then((ok) => {
                    if (ok) this.clearSettingsPending(targetStore);
                  })
                  .catch(() => {});
              }
              return;
            }

            const normalized = normalizeStoreSettings(data);
            inMemorySettingsByStore[targetStore] = normalized;
            safeSetLocalStorage(`cardapp_settings_${targetStore}`, JSON.stringify(normalized));
            this.notifyChange();
          }
        },
        (error) => {
          console.warn('Firestore settings listener offline/fallback:', error);
        }
      );
      this.unsubscribers.push(unsubSettings);

      // Live sync for Orders (PII protegida: somente dono autenticado da loja ou Admin Geral)
      if (this.canAccessStoreOrders(targetStore)) {
        const ordersRef = collection(db, 'stores', targetStore, 'orders');
        const unsubOrders = onSnapshot(
          ordersRef,
          (snap) => {
            if (this.currentStoreId !== targetStore) return;
            const remoteOrders: Order[] = [];
            snap.forEach((d) => {
              remoteOrders.push(decryptDataFromFirestore<Order>(d.data()));
            });

            const deletedIds = this.getDeletedOrderIds();
            const pendingOrderMap = this.getPendingOrderMap(targetStore);
            const localOrders = this.readRawOrdersForStore(targetStore);
            const ordersMap = new Map<string, Order>();

            remoteOrders.forEach((o) => {
              if (o?.id && !deletedIds.has(o.id)) {
                ordersMap.set(o.id, compactOrderForStorage(o));
              }
            });

            const ordersToSync: Order[] = [];
            localOrders.forEach((rawLocal) => {
              if (!rawLocal?.id || deletedIds.has(rawLocal.id)) return;
              const localOrder = compactOrderForStorage(rawLocal);
              const remoteOrder = ordersMap.get(localOrder.id);
              const isPending = Boolean(pendingOrderMap[localOrder.id]);

              if (!remoteOrder) {
                ordersMap.set(localOrder.id, localOrder);
                ordersToSync.push(localOrder);
                return;
              }

              const localHist = localOrder.statusHistory || [];
              const remoteHist = remoteOrder.statusHistory || [];
              const localLastTs = localHist.length
                ? Date.parse(localHist[localHist.length - 1].timestamp || '') || 0
                : 0;
              const remoteLastTs = remoteHist.length
                ? Date.parse(remoteHist[remoteHist.length - 1].timestamp || '') || 0
                : 0;

              if (
                isPending ||
                localHist.length > remoteHist.length ||
                localLastTs > remoteLastTs
              ) {
                ordersMap.set(localOrder.id, localOrder);
                ordersToSync.push(localOrder);
              }
            });

            const merged = Array.from(ordersMap.values()).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );

            inMemoryOrdersByStore[targetStore] = merged;
            safeSetLocalStorage(`cardapp_orders_${targetStore}`, JSON.stringify(merged));
            this.notifyChange();

            if (auth.currentUser && ordersToSync.length > 0) {
              ordersToSync.forEach((o) => {
                this.syncOrderToFirestore(targetStore, o).catch(() => {});
              });
            }
          },
          (error) => {
            console.warn('Firestore orders listener offline/protected:', error?.message);
          }
        );
        this.unsubscribers.push(unsubOrders);
      } else {
        // Cliente público: acompanha APENAS o status não-PII dos próprios pedidos desta sessão
        const activeId = this.getActiveOrderId();
        const combinedIds = Array.from(
          new Set([...(activeId ? [activeId] : []), ...this.getClientOrderIds()])
        ).slice(0, 10);
        combinedIds.forEach((orderId) => {
          this.watchClientOrderStatus(targetStore, orderId);
        });
      }

      // Live sync for Products (Criptografado)
      const productsRef = collection(db, 'stores', targetStore, 'products');
      const unsubProducts = onSnapshot(
        productsRef,
        (snap) => {
          const remoteProducts: Product[] = [];
          snap.forEach((d) => {
            remoteProducts.push(decryptDataFromFirestore<Product>(d.data()));
          });

          const localProducts = this.readRawProductsForStore(targetStore);
          const pendingMap = this.getPendingProductMap(targetStore);
          const hasPending = Object.keys(pendingMap).length > 0;

          const canWrite = this.canWriteStoreToFirestore(targetStore);

          // Se o remoto veio vazio e existem itens pendentes ou modo local, preserva e reenvia
          if (snap.empty && (!canWrite || hasPending || targetStore === 'default_store')) {
            if (localProducts.length > 0 && canWrite && hasPending) {
              localProducts.forEach((lp) => {
                if (pendingMap[lp.id]) {
                  this.syncSingleProductToFirestore(targetStore, lp);
                }
              });
            }
            return;
          }

          if (snap.empty && localProducts.length === 0) {
            return;
          }

          const merged = this.mergeProductsWithLocal(targetStore, remoteProducts, {
            preserveMissingLocal: !canWrite || hasPending || snap.metadata.fromCache,
          });

          inMemoryProductsByStore[targetStore] = merged;
          safeSetLocalStorage(`cardapp_products_${targetStore}`, JSON.stringify(merged));
          this.notifyChange();

          // Reenvia produtos pendentes (ou cuja foto local ainda não subiu para o Firestore)
          if (canWrite) {
            const remoteById = new Map(remoteProducts.map((p) => [p.id, p]));
            merged.forEach((mp) => {
              const remoteMatch = remoteById.get(mp.id);
              if (pendingMap[mp.id] || (mp.image && remoteMatch && !remoteMatch.image)) {
                this.syncSingleProductToFirestore(targetStore, mp);
              }
            });
          }
        },
        (error) => {
          console.warn('Firestore products listener offline/fallback:', error);
        }
      );
      this.unsubscribers.push(unsubProducts);

      // Live sync for Categories (Criptografado)
      const categoriesRef = collection(db, 'stores', targetStore, 'categories');
      const unsubCats = onSnapshot(
        categoriesRef,
        (snap) => {
          if (this.currentStoreId !== targetStore) return;
          if (!snap.empty) {
            if (this.getPendingCategoriesTimestamp(targetStore)) {
              return;
            }
            const categories: Category[] = [];
            snap.forEach((d) => {
              categories.push(decryptDataFromFirestore<Category>(d.data()));
            });
            inMemoryCategoriesByStore[targetStore] = categories;
            safeSetLocalStorage(`cardapp_categories_${targetStore}`, JSON.stringify(categories));
            this.notifyChange();
          }
        },
        (error) => {
          console.warn('Firestore categories listener offline/fallback:', error);
        }
      );
      this.unsubscribers.push(unsubCats);
    } catch (e) {
      console.warn('Erro ao inicializar listeners do Firestore:', e);
    }
  },

  // CATEGORIES
  getPendingCategoriesTimestamp(storeId?: string): number {
    const cleanId = storeId || this.currentStoreId;
    try {
      const val = localStorage.getItem(`cardapp_pending_categories_${cleanId}`);
      return val ? Number(val) || 0 : 0;
    } catch {
      return 0;
    }
  },

  markCategoriesPending(storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    safeSetLocalStorage(`cardapp_pending_categories_${cleanId}`, String(Date.now()));
  },

  clearCategoriesPending(storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      localStorage.removeItem(`cardapp_pending_categories_${cleanId}`);
    } catch {}
  },

  getCategories(): Category[] {
    const key = this.getCategoriesKey();
    if (localStorageQuotaFallbackKeys.has(key) && Array.isArray(inMemoryCategoriesByStore[this.currentStoreId])) {
      return inMemoryCategoriesByStore[this.currentStoreId];
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          inMemoryCategoriesByStore[this.currentStoreId] = parsed;
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    if (Array.isArray(inMemoryCategoriesByStore[this.currentStoreId])) {
      return inMemoryCategoriesByStore[this.currentStoreId];
    }
    if (this.currentStoreId !== 'default_store' && this.currentStoreId !== 'master_admin') {
      const cleanCats: Category[] = [{ id: 'todos', name: 'Todos os itens' }];
      inMemoryCategoriesByStore[this.currentStoreId] = cleanCats;
      safeSetLocalStorage(key, JSON.stringify(cleanCats));
      return cleanCats;
    }
    inMemoryCategoriesByStore[this.currentStoreId] = INITIAL_CATEGORIES;
    safeSetLocalStorage(key, JSON.stringify(INITIAL_CATEGORIES));
    return INITIAL_CATEGORIES;
  },

  saveCategories(categories: Category[]) {
    const storeId = this.currentStoreId;
    this.markCategoriesPending(storeId);
    inMemoryCategoriesByStore[storeId] = categories;
    safeSetLocalStorage(`cardapp_categories_${storeId}`, JSON.stringify(categories));
    this.notifyChange();

    // Sync to Server & Firestore (Criptografado)
    (async () => {
      this.syncStoreToServer(storeId).catch(() => {});
      if (!this.canWriteStoreToFirestore(storeId)) return;
      let allOk = true;
      for (let i = 0; i < categories.length; i += 6) {
        const chunk = categories.slice(i, i + 6);
        const ok = await this.commitStoreBatch(
          storeId,
          (batch) => {
            chunk.forEach((cat) => {
              if (cat?.id) {
                batch.set(
                  doc(db, 'stores', storeId, 'categories', cat.id),
                  encryptDataForFirestore(cat)
                );
              }
            });
          },
          { ensureRoot: i === 0, pathForError: `stores/${storeId}/categories` }
        );
        if (!ok) allOk = false;
      }
      if (allOk) {
        this.clearCategoriesPending(storeId);
      }
    })().catch(() => {});
  },

  addCategory(name: string): Category {
    const categories = this.getCategories();
    const id =
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '_')
        .slice(0, 20) +
      '_' +
      Date.now().toString().slice(-4);

    const newCat: Category = { id, name };
    const updated = [...categories, newCat];
    this.saveCategories(updated);

    return newCat;
  },

  deleteCategory(categoryId: string) {
    const storeId = this.currentStoreId;
    const categories = this.getCategories();
    const updated = categories.filter((c) => c.id !== categoryId);
    this.saveCategories(updated);
    this.syncStoreToServer(storeId).catch(() => {});

    if (this.canWriteStoreToFirestore(storeId)) {
      this.commitStoreBatch(
        storeId,
        (batch) => {
          batch.delete(doc(db, 'stores', storeId, 'categories', categoryId));
        },
        {
          operationType: OperationType.DELETE,
          pathForError: `stores/${storeId}/categories/${categoryId}`,
        }
      ).catch(() => {});
    }
  },

  // PRODUCTS
  getDeletedProductIds(storeId?: string): Set<string> {
    const cleanId = storeId || this.currentStoreId;
    try {
      const stored = localStorage.getItem(`cardapp_deleted_products_${cleanId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch {}
    return new Set();
  },

  addDeletedProductId(productId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      const set = this.getDeletedProductIds(cleanId);
      set.add(productId);
      safeSetLocalStorage(
        `cardapp_deleted_products_${cleanId}`,
        JSON.stringify(Array.from(set).slice(-150))
      );
    } catch {}
  },

  removeDeletedProductId(productId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      const set = this.getDeletedProductIds(cleanId);
      if (set.delete(productId)) {
        safeSetLocalStorage(
          `cardapp_deleted_products_${cleanId}`,
          JSON.stringify(Array.from(set))
        );
      }
    } catch {}
  },

  getPendingProductMap(storeId?: string): Record<string, number> {
    const cleanId = storeId || this.currentStoreId;
    try {
      const stored = localStorage.getItem(`cardapp_pending_products_${cleanId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  },

  markProductPending(productId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      const map = this.getPendingProductMap(cleanId);
      map[productId] = Date.now();
      safeSetLocalStorage(`cardapp_pending_products_${cleanId}`, JSON.stringify(map));
    } catch {}
  },

  clearProductPending(productId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      const map = this.getPendingProductMap(cleanId);
      if (productId in map) {
        delete map[productId];
        safeSetLocalStorage(`cardapp_pending_products_${cleanId}`, JSON.stringify(map));
      }
    } catch {}
  },

  readRawProductsForStore(storeId: string): Product[] {
    const key = `cardapp_products_${storeId}`;
    if (localStorageQuotaFallbackKeys.has(key) && Array.isArray(inMemoryProductsByStore[storeId])) {
      return inMemoryProductsByStore[storeId];
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          inMemoryProductsByStore[storeId] = parsed;
          return parsed;
        }
      }
    } catch {}
    if (Array.isArray(inMemoryProductsByStore[storeId])) {
      return inMemoryProductsByStore[storeId];
    }
    return [];
  },

  mergeProductsWithLocal(
    storeId: string,
    remoteProducts: Product[],
    options?: { preserveMissingLocal?: boolean }
  ): Product[] {
    const deletedIds = this.getDeletedProductIds(storeId);
    const pendingMap = this.getPendingProductMap(storeId);
    const localProducts = this.readRawProductsForStore(storeId);
    const mergedMap = new Map<string, Product>();

    remoteProducts.forEach((rp) => {
      if (rp?.id && !deletedIds.has(rp.id)) {
        mergedMap.set(rp.id, rp);
      }
    });

    localProducts.forEach((lp) => {
      if (!lp?.id || deletedIds.has(lp.id)) return;
      const remote = mergedMap.get(lp.id);
      const isPending = Boolean(pendingMap[lp.id]);

      if (!remote) {
        if (isPending || options?.preserveMissingLocal) {
          mergedMap.set(lp.id, lp);
        }
        return;
      }

      const localTs = lp.updatedAt ? Date.parse(lp.updatedAt) : 0;
      const remoteTs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
      const localHasNewerImage = Boolean(lp.image) && !remote.image && (isPending || localTs >= remoteTs);

      if (isPending || localTs > remoteTs || localHasNewerImage) {
        mergedMap.set(lp.id, lp);
      }
    });

    return Array.from(mergedMap.values());
  },

  async syncSingleProductToFirestore(storeId: string, product: Product): Promise<boolean> {
    if (!this.canWriteStoreToFirestore(storeId)) {
      return false;
    }
    try {
      const encrypted = encryptDataForFirestore(product);
      if (typeof encrypted?.payload === 'string' && encrypted.payload.length >= 495000) {
        console.warn(`Sync product "${product.name}" aborted: encrypted payload exceeds 495KB.`);
        return false;
      }
      const ok = await this.commitStoreBatch(
        storeId,
        (batch) => {
          batch.set(doc(db, 'stores', storeId, 'products', product.id), encrypted);
        },
        {
          ensureRoot: !knownCloudStoreRoots.has(storeId),
          pathForError: `stores/${storeId}/products/${product.id}`,
        }
      );
      if (ok) {
        this.clearProductPending(product.id, storeId);
      }
      return ok;
    } catch (err) {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${storeId}/products/${product.id}`);
      return false;
    }
  },

  getProducts(): Product[] {
    const key = this.getProductsKey();
    const hydrateDemoImages = (list: Product[]): Product[] => {
      if (this.currentStoreId !== 'default_store' && this.currentStoreId !== 'master_admin') {
        return list;
      }
      return list.map((item) => {
        if (item.image) return item;
        const match = INITIAL_PRODUCTS.find((p) => p.id === item.id);
        return match?.image ? { ...item, image: match.image } : item;
      });
    };

    if (localStorageQuotaFallbackKeys.has(key) && Array.isArray(inMemoryProductsByStore[this.currentStoreId])) {
      return hydrateDemoImages(inMemoryProductsByStore[this.currentStoreId]);
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const hydrated = hydrateDemoImages(parsed);
          inMemoryProductsByStore[this.currentStoreId] = hydrated;
          return hydrated;
        }
      }
    } catch {
      // fallback
    }
    if (Array.isArray(inMemoryProductsByStore[this.currentStoreId])) {
      return hydrateDemoImages(inMemoryProductsByStore[this.currentStoreId]);
    }
    if (this.currentStoreId === 'default_store' || this.currentStoreId === 'master_admin') {
      inMemoryProductsByStore[this.currentStoreId] = INITIAL_PRODUCTS;
      safeSetLocalStorage(key, JSON.stringify(INITIAL_PRODUCTS));
      return INITIAL_PRODUCTS;
    }
    // Para contas novas de clientes/lojistas: começa 100% zerado
    inMemoryProductsByStore[this.currentStoreId] = [];
    safeSetLocalStorage(key, JSON.stringify([]));
    return [];
  },

  saveProducts(products: Product[]) {
    const storeId = this.currentStoreId;
    const stamped = products.map((p) => ({
      ...p,
      updatedAt: p.updatedAt || new Date().toISOString(),
    }));
    inMemoryProductsByStore[storeId] = stamped;
    safeSetLocalStorage(this.getProductsKey(), JSON.stringify(stamped));
    this.notifyChange();

    // Sync to Server & Firestore (Criptografado)
    this.syncStoreToServer(storeId).catch(() => {});
    (async () => {
      await Promise.all(stamped.map((prod) => this.syncSingleProductToFirestore(storeId, prod)));
    })().catch(() => {});
  },

  addProduct(product: Omit<Product, 'id'>): Product {
    const storeId = this.currentStoreId;
    const products = this.getProducts();
    const newProduct: Product = {
      ...product,
      id: 'prod-' + Date.now(),
      updatedAt: new Date().toISOString(),
    };
    const updated = [newProduct, ...products];
    this.removeDeletedProductId(newProduct.id, storeId);
    this.markProductPending(newProduct.id, storeId);
    inMemoryProductsByStore[storeId] = updated;
    safeSetLocalStorage(this.getProductsKey(), JSON.stringify(updated));
    this.notifyChange();

    // Sync new product to Server and Firestore
    this.syncStoreToServer(storeId).catch(() => {});
    this.syncSingleProductToFirestore(storeId, newProduct).catch(() => {});

    return newProduct;
  },

  updateProduct(product: Product) {
    const storeId = this.currentStoreId;
    const products = this.getProducts();
    const index = products.findIndex((p) => p.id === product.id);
    const stampedProduct: Product = {
      ...product,
      updatedAt: new Date().toISOString(),
    };
    if (index !== -1) {
      const nextProducts = [...products];
      nextProducts[index] = stampedProduct;
      this.removeDeletedProductId(stampedProduct.id, storeId);
      this.markProductPending(stampedProduct.id, storeId);
      inMemoryProductsByStore[storeId] = nextProducts;
      safeSetLocalStorage(this.getProductsKey(), JSON.stringify(nextProducts));
      this.notifyChange();

      // Sync to Server and Firestore
      this.syncStoreToServer(storeId).catch(() => {});
      this.syncSingleProductToFirestore(storeId, stampedProduct).catch(() => {});
    }
  },

  deleteProduct(productId: string) {
    const storeId = this.currentStoreId;
    const products = this.getProducts();
    const updated = products.filter((p) => p.id !== productId);
    this.addDeletedProductId(productId, storeId);
    this.clearProductPending(productId, storeId);
    inMemoryProductsByStore[storeId] = updated;
    safeSetLocalStorage(this.getProductsKey(), JSON.stringify(updated));
    this.notifyChange();

    this.syncStoreToServer(storeId).catch(() => {});
    if (this.canWriteStoreToFirestore(storeId)) {
      this.commitStoreBatch(
        storeId,
        (batch) => {
          batch.delete(doc(db, 'stores', storeId, 'products', productId));
        },
        {
          operationType: OperationType.DELETE,
          pathForError: `stores/${storeId}/products/${productId}`,
        }
      ).catch(() => {});
    }
  },

  // ORDERS
  getPendingOrderMap(storeId?: string): Record<string, number> {
    const cleanId = storeId || this.currentStoreId;
    const memMap = inMemoryPendingOrdersByStore[cleanId] || {};
    try {
      const stored = localStorage.getItem(`cardapp_pending_orders_${cleanId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          return { ...parsed, ...memMap };
        }
      }
    } catch {}
    return { ...memMap };
  },

  markOrderPending(orderId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    const now = Date.now();
    inMemoryPendingOrdersByStore[cleanId] = {
      ...(inMemoryPendingOrdersByStore[cleanId] || {}),
      [orderId]: now,
    };
    try {
      const map = this.getPendingOrderMap(cleanId);
      map[orderId] = now;
      safeSetLocalStorage(`cardapp_pending_orders_${cleanId}`, JSON.stringify(map));
    } catch {}
  },

  clearOrderPending(orderId: string, storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    if (inMemoryPendingOrdersByStore[cleanId] && orderId in inMemoryPendingOrdersByStore[cleanId]) {
      delete inMemoryPendingOrdersByStore[cleanId][orderId];
    }
    try {
      const map = this.getPendingOrderMap(cleanId);
      if (orderId in map) {
        delete map[orderId];
        safeSetLocalStorage(`cardapp_pending_orders_${cleanId}`, JSON.stringify(map));
      }
    } catch {}
  },

  readRawOrdersForStore(storeId: string): Order[] {
    const key = `cardapp_orders_${storeId}`;
    if (localStorageQuotaFallbackKeys.has(key) && Array.isArray(inMemoryOrdersByStore[storeId])) {
      return inMemoryOrdersByStore[storeId];
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          inMemoryOrdersByStore[storeId] = parsed;
          return parsed;
        }
      }
    } catch {}
    if (Array.isArray(inMemoryOrdersByStore[storeId])) {
      return inMemoryOrdersByStore[storeId];
    }
    return [];
  },

  async syncOrderToFirestore(storeId: string, order: Order): Promise<boolean> {
    if (!storeId || storeId === 'default_store' || storeId === 'master_admin') {
      return false;
    }
    const canWriteAsStore = this.canWriteStoreToFirestore(storeId);
    const compactOrder = compactOrderForStorage(order);
    const trimmedHistory = (compactOrder.statusHistory || []).slice(-25);
    const nowIso =
      trimmedHistory.length > 0
        ? trimmedHistory[trimmedHistory.length - 1].timestamp
        : compactOrder.createdAt;
    let orderOk = false;
    try {
      const orderRef = doc(db, 'stores', storeId, 'orders', compactOrder.id);
      const encrypted = encryptDataForFirestore(compactOrder);
      if (typeof encrypted?.payload === 'string' && encrypted.payload.length < 195000) {
        if (auth.currentUser || compactOrder.status === 'recebido') {
          await setDoc(orderRef, encrypted);
          orderOk = true;
        }
      }
    } catch (err) {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${storeId}/orders/${compactOrder.id}`);
    }

    try {
      const statusPayload = {
        id: compactOrder.id,
        displayId: compactOrder.displayId,
        status: compactOrder.status,
        statusHistory: trimmedHistory,
        deliveryType: compactOrder.customer.deliveryType,
        updatedAt: nowIso,
      };
      const statusRef = doc(db, 'stores', storeId, 'orderStatus', compactOrder.id);
      if (canWriteAsStore && compactOrder.status !== 'recebido') {
        await this.commitStoreBatch(
          storeId,
          (batch) => {
            batch.set(statusRef, statusPayload, { merge: true });
          },
          { pathForError: `stores/${storeId}/orderStatus/${compactOrder.id}` }
        );
      } else {
        await setDoc(statusRef, statusPayload, { merge: true });
      }
    } catch (err) {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${storeId}/orderStatus/${compactOrder.id}`);
    }

    if (orderOk) {
      this.clearOrderPending(compactOrder.id, storeId);
    }
    return orderOk;
  },

  async syncOrdersFromServer(storeId?: string): Promise<boolean> {
    const cleanId = (storeId || this.currentStoreId || '').trim();
    if (!cleanId || cleanId === 'default_store' || cleanId === 'master_admin') {
      return false;
    }
    try {
      const res = await fetch(`/api/stores/${encodeURIComponent(cleanId)}/orders`);
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.success || !Array.isArray(data.orders)) return false;

      const deletedIds = this.getDeletedOrderIds();
      const localOrders = this.readRawOrdersForStore(cleanId);
      const map = new Map<string, Order>();

      localOrders.forEach((o) => {
        if (o?.id && !deletedIds.has(o.id)) map.set(o.id, o);
      });

      let changed = false;
      (data.orders as Order[]).forEach((remote) => {
        if (!remote?.id || deletedIds.has(remote.id)) return;
        const existing = map.get(remote.id);
        if (!existing) {
          map.set(remote.id, compactOrderForStorage(remote));
          changed = true;
        } else {
          const remoteHistLen = remote.statusHistory?.length || 0;
          const localHistLen = existing.statusHistory?.length || 0;
          if (remote.status !== existing.status || remoteHistLen > localHistLen) {
            map.set(remote.id, compactOrderForStorage(remote));
            changed = true;
          }
        }
      });

      if (changed) {
        const merged = Array.from(map.values()).sort(
          (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
        );
        inMemoryOrdersByStore[cleanId] = merged;
        safeSetLocalStorage(`cardapp_orders_${cleanId}`, JSON.stringify(merged));
        this.notifyChange();
      }
      return changed;
    } catch {
      return false;
    }
  },

  async syncSingleOrderStatusFromServer(storeId: string, orderId: string): Promise<boolean> {
    if (!storeId || !orderId || storeId === 'default_store' || storeId === 'master_admin') {
      return false;
    }
    try {
      const res = await fetch(
        `/api/stores/${encodeURIComponent(storeId)}/orders/${encodeURIComponent(orderId)}`
      );
      if (!res.ok) return false;
      const data = await res.json();
      const remote = data?.order as Order | undefined;
      if (!remote?.id) return false;

      const currentOrders = this.readRawOrdersForStore(storeId);
      const idx = currentOrders.findIndex((o) => o.id === remote.id);
      if (idx === -1) return false;

      const existing = currentOrders[idx];
      if (
        existing.status !== remote.status ||
        (remote.statusHistory?.length || 0) > (existing.statusHistory?.length || 0)
      ) {
        const next = [...currentOrders];
        next[idx] = compactOrderForStorage({ ...existing, ...remote });
        inMemoryOrdersByStore[storeId] = next;
        safeSetLocalStorage(`cardapp_orders_${storeId}`, JSON.stringify(next));
        this.notifyChange();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  getOrders(): Order[] {
    const key = this.getOrdersKey();
    if (localStorageQuotaFallbackKeys.has(key) && Array.isArray(inMemoryOrdersByStore[this.currentStoreId])) {
      return inMemoryOrdersByStore[this.currentStoreId];
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          inMemoryOrdersByStore[this.currentStoreId] = parsed;
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    if (Array.isArray(inMemoryOrdersByStore[this.currentStoreId])) {
      return inMemoryOrdersByStore[this.currentStoreId];
    }
    if (this.currentStoreId === 'default_store' || this.currentStoreId === 'master_admin') {
      inMemoryOrdersByStore[this.currentStoreId] = INITIAL_ORDERS;
      safeSetLocalStorage(key, JSON.stringify(INITIAL_ORDERS));
      return INITIAL_ORDERS;
    }
    // Para contas novas de clientes/lojistas: começa 100% zerado
    inMemoryOrdersByStore[this.currentStoreId] = [];
    safeSetLocalStorage(key, JSON.stringify([]));
    return [];
  },

  saveOrders(orders: Order[]) {
    const compacted = orders.map(compactOrderForStorage);
    inMemoryOrdersByStore[this.currentStoreId] = compacted;
    safeSetLocalStorage(this.getOrdersKey(), JSON.stringify(compacted));
    this.notifyChange();
  },

  createOrder(
    orderData: Omit<
      Order,
      'id' | 'displayId' | 'createdAt' | 'dateKey' | 'status' | 'statusHistory'
    >
  ): Order {
    const storeId = this.currentStoreId;
    const orders = this.getOrders();
    const now = new Date();
    const nowIso = now.toISOString();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const dateKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

    // Número da comanda sequencial do dia com 5 dígitos (#00001, #00002, ..., #00010)
    const ordersToday = orders.filter((o) => {
      if (o.dateKey === dateKey) return true;
      if (!o.dateKey && o.createdAt) {
        const d = new Date(o.createdAt);
        const dk = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        return dk === dateKey;
      }
      return false;
    });
    const highestToday = ordersToday.reduce((max, o) => {
      const clean = (o.displayId || '').replace(/\D/g, '');
      const val = parseInt(clean, 10);
      return !isNaN(val) && val >= 1 && val <= 99999 ? Math.max(max, val) : max;
    }, 0);
    const dailySequence = Math.max(highestToday, ordersToday.length) + 1;
    const displayId = `#${String(dailySequence).padStart(5, '0')}`;

    let randomHex = Math.random().toString(36).substring(2, 10);
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        randomHex = Array.from(bytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }
    } catch {
      // ignore
    }

    const newOrder: Order = compactOrderForStorage({
      ...orderData,
      id: `ord-${Date.now()}-${randomHex}`,
      displayId,
      createdAt: nowIso,
      dateKey,
      status: 'recebido',
      statusHistory: [
        {
          status: 'recebido',
          timestamp: nowIso,
          note: 'Pedido recebido com sucesso',
        },
      ],
    });

    const updated = [newOrder, ...orders];
    this.markOrderPending(newOrder.id, storeId);
    this.saveOrders(updated);
    this.setActiveOrderId(newOrder.id);
    this.addClientOrderId(newOrder.id);
    if (!this.canAccessStoreOrders(storeId)) {
      this.watchClientOrderStatus(storeId, newOrder.id);
    }

    // Notifica instantaneamente qualquer aba aberta (ex: tela do CEO)
    try {
      broadcastChannel?.postMessage({
        type: 'ORDER_CREATED',
        storeId,
        orderId: newOrder.id,
      });
    } catch {
      // ignore
    }

    // Sync to Firestore: pedido completo (PII criptografada) + espelho público de status (sem PII)
    this.syncOrderToFirestore(storeId, newOrder).catch(() => {});

    // Sync to Server backend para sincronização entre dispositivos
    try {
      fetch(`/api/stores/${encodeURIComponent(storeId)}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: newOrder }),
      }).catch(() => {});
    } catch {}

    return newOrder;
  },

  updateOrderStatus(orderId: string, newStatus: OrderStatus, note?: string) {
    const storeId = this.currentStoreId;
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index !== -1) {
      const current = orders[index];
      const existingHistory = current.statusHistory || [];
      const prevLastTs = existingHistory.length
        ? Date.parse(existingHistory[existingHistory.length - 1].timestamp || '') || 0
        : 0;
      const nowIso = new Date(Math.max(Date.now(), prevLastTs + 1)).toISOString();
      const updatedHistory = [
        ...existingHistory,
        {
          status: newStatus,
          timestamp: nowIso,
          note: note || `Status alterado para ${newStatus}`,
        },
      ].slice(-25);

      const updatedOrder: Order = compactOrderForStorage({
        ...current,
        status: newStatus,
        statusHistory: updatedHistory,
      });

      const nextOrders = [...orders];
      nextOrders[index] = updatedOrder;
      this.markOrderPending(orderId, storeId);
      this.saveOrders(nextOrders);

      try {
        broadcastChannel?.postMessage({
          type: 'DATA_UPDATED',
          storeId,
          orderId,
        });
      } catch {
        // ignore
      }

      // Sync to Firestore & Server
      this.syncOrderToFirestore(storeId, updatedOrder).catch(() => {});
      try {
        fetch(`/api/stores/${encodeURIComponent(storeId)}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order: updatedOrder }),
        }).catch(() => {});
      } catch {}
    }
  },

  deleteOrder(orderId: string): boolean {
    const orders = this.getOrders();
    const updated = orders.filter((o) => o.id !== orderId);
    this.saveOrders(updated);
    this.addDeletedOrderId(orderId);

    if (this.getActiveOrderId() === orderId) {
      this.clearActiveOrderId();
    }

    try {
      broadcastChannel?.postMessage({
        type: 'DATA_UPDATED',
        storeId: this.currentStoreId,
      });
    } catch {
      // ignore
    }

    // Sync delete to Firestore
    if (this.canWriteStoreToFirestore(this.currentStoreId)) {
      const storeId = this.currentStoreId;
      this.commitStoreBatch(
        storeId,
        (batch) => {
          batch.delete(doc(db, 'stores', storeId, 'orderStatus', orderId));
          if (auth.currentUser) {
            batch.delete(doc(db, 'stores', storeId, 'orders', orderId));
          }
        },
        {
          operationType: OperationType.DELETE,
          pathForError: `stores/${storeId}/orderStatus/${orderId}`,
        }
      ).catch(() => {});
    }

    return true;
  },

  getActiveOrderId(): string | null {
    try {
      const perStore = localStorage.getItem(`cardapp_active_order_id_${this.currentStoreId}`);
      if (perStore) return perStore;
      return localStorage.getItem(ACTIVE_ORDER_ID_KEY);
    } catch {
      return null;
    }
  },

  setActiveOrderId(id: string) {
    try {
      localStorage.setItem(`cardapp_active_order_id_${this.currentStoreId}`, id);
      localStorage.setItem(ACTIVE_ORDER_ID_KEY, id);
      this.notifyChange();
    } catch {
      // ignore
    }
  },

  clearActiveOrderId() {
    try {
      localStorage.removeItem(`cardapp_active_order_id_${this.currentStoreId}`);
      localStorage.removeItem(ACTIVE_ORDER_ID_KEY);
      this.notifyChange();
    } catch {
      // ignore
    }
  },

  getDeletedOrderIds(): Set<string> {
    try {
      const stored = localStorage.getItem(`cardapp_deleted_orders_${this.currentStoreId}`);
      if (stored) {
        return new Set(JSON.parse(stored));
      }
    } catch {
      // ignore
    }
    return new Set();
  },

  addDeletedOrderId(orderId: string) {
    try {
      const set = this.getDeletedOrderIds();
      set.add(orderId);
      const arr = Array.from(set).slice(-100);
      localStorage.setItem(`cardapp_deleted_orders_${this.currentStoreId}`, JSON.stringify(arr));
    } catch {
      // ignore
    }
  },

  getClientOrderIds(): string[] {
    try {
      const stored = localStorage.getItem(`cardapp_client_orders_${this.currentStoreId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  },

  addClientOrderId(orderId: string) {
    try {
      const list = this.getClientOrderIds();
      if (!list.includes(orderId)) {
        list.unshift(orderId);
        localStorage.setItem(`cardapp_client_orders_${this.currentStoreId}`, JSON.stringify(list));
      }
    } catch {
      // ignore
    }
  },

  // STORE SETTINGS
  getPendingSettingsTimestamp(storeId?: string): number {
    const cleanId = storeId || this.currentStoreId;
    try {
      const val = localStorage.getItem(`cardapp_pending_settings_${cleanId}`);
      return val ? Number(val) || 0 : 0;
    } catch {
      return 0;
    }
  },

  markSettingsPending(storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    safeSetLocalStorage(`cardapp_pending_settings_${cleanId}`, String(Date.now()));
  },

  clearSettingsPending(storeId?: string) {
    const cleanId = storeId || this.currentStoreId;
    try {
      localStorage.removeItem(`cardapp_pending_settings_${cleanId}`);
    } catch {}
  },

  getSettings(): StoreSettings {
    const key = this.getSettingsKey();
    if (localStorageQuotaFallbackKeys.has(key) && inMemorySettingsByStore[this.currentStoreId]) {
      return inMemorySettingsByStore[this.currentStoreId];
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored && stored !== 'null' && stored !== 'undefined') {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          // Garante que o cardápio de demonstração NUNCA contenha WhatsApp pessoal
          if (this.currentStoreId === 'default_store' && parsed.phoneWhatsapp) {
            parsed.phoneWhatsapp = '';
            safeSetLocalStorage(key, JSON.stringify(parsed));
          }
          const normalized = normalizeStoreSettings({
            ...parsed,
            storeName: parsed.storeName || (this.currentStoreId === 'default_store' ? INITIAL_SETTINGS.storeName : 'Minha Loja'),
          });
          inMemorySettingsByStore[this.currentStoreId] = normalized;
          return normalized;
        }
      }
    } catch {
      // fallback
    }
    if (inMemorySettingsByStore[this.currentStoreId]) {
      return inMemorySettingsByStore[this.currentStoreId];
    }
    if (this.currentStoreId !== 'default_store' && this.currentStoreId !== 'master_admin') {
      const freshSettings: StoreSettings = normalizeStoreSettings({
        storeName: 'Minha Loja',
        phoneWhatsapp: '',
        logoBase64: '',
        tagline: 'Cardápio Digital exclusivo com atendimento rápido e prático',
        instagramHandle: '',
        address: '',
        pixKey: '',
        deliveryNeighborhoods: [],
        isOpen: true,
      });
      inMemorySettingsByStore[this.currentStoreId] = freshSettings;
      safeSetLocalStorage(key, JSON.stringify(freshSettings));
      return freshSettings;
    }
    const demoNormalized = normalizeStoreSettings(INITIAL_SETTINGS);
    inMemorySettingsByStore[this.currentStoreId] = demoNormalized;
    safeSetLocalStorage(key, JSON.stringify(INITIAL_SETTINGS));
    return demoNormalized;
  },

  saveSettings(settings: StoreSettings) {
    const storeId = this.currentStoreId;
    const stampedSettings: StoreSettings = normalizeStoreSettings({
      ...settings,
      updatedAt: new Date().toISOString(),
    });
    // Nunca permitir salvar WhatsApp pessoal no cardápio de demonstração
    if (storeId === 'default_store') {
      stampedSettings.phoneWhatsapp = '';
    }
    this.markSettingsPending(storeId);
    inMemorySettingsByStore[storeId] = stampedSettings;
    safeSetLocalStorage(`cardapp_settings_${storeId}`, JSON.stringify(stampedSettings));
    this.notifyChange();

    this.syncStoreToServer(storeId).catch(() => {});

    try {
      broadcastChannel?.postMessage({
        type: 'DATA_UPDATED',
        storeId,
      });
    } catch {
      // ignore
    }

    // Sync to Firestore (Criptografado) garantindo /stores/{storeId} + /storeSlugs/{slug} primeiro
    (async () => {
      if (!this.canWriteStoreToFirestore(storeId)) {
        return;
      }
      const rootOk = await this.ensureStoreDocument(storeId, stampedSettings.storeName);
      if (!rootOk) return;
      const ok = await this.commitStoreBatch(
        storeId,
        (batch) => {
          batch.set(
            doc(db, 'stores', storeId, 'settings', 'current'),
            encryptDataForFirestore(stampedSettings)
          );
        },
        {
          storeName: stampedSettings.storeName,
          pathForError: `stores/${storeId}/settings/current`,
        }
      );
      if (ok) {
        this.clearSettingsPending(storeId);
      }
    })().catch((err) => {
      logStructuredFirestoreIssue(err, OperationType.WRITE, `stores/${storeId}/settings/current`);
    });
  },
};

// Rotina de limpeza automática de WhatsApp pessoal apenas do cardápio de demonstração (default_store)
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const demoKey = 'cardapp_settings_default_store';
    const demoData = localStorage.getItem(demoKey);
    if (demoData) {
      try {
        const parsed = JSON.parse(demoData);
        if (parsed.phoneWhatsapp) {
          parsed.phoneWhatsapp = '';
          localStorage.setItem(demoKey, JSON.stringify(parsed));
        }
      } catch {
        // ignore
      }
    }
  }
} catch {
  // ignore
}

// Start sync immediately
storageService.initFirestoreSync();
