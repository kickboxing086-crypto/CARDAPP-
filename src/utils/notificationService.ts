import { Order, OrderStatus } from '../types';

const PUSH_ROLE_STATE_KEY = 'cardapp_push_role_state_v1';

/**
 * Audio Chime Synthesizer using Web Audio API
 * Plays a pleasant modern two-tone chime without external audio files.
 */
export function playNotificationSound() {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    gain1.gain.setValueAtTime(0.15, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.4);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain2.gain.setValueAtTime(0.2, ctx.currentTime + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(ctx.currentTime + 0.12);
    osc2.stop(ctx.currentTime + 0.6);
  } catch {
    // AudioContext blocked by browser policy until user gesture
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

let cachedSwRegistration: ServiceWorkerRegistration | null = null;

/**
 * Registra o Service Worker oficial (/sw.js) necessário para notificações com a tela desligada
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    if (cachedSwRegistration) {
      return cachedSwRegistration;
    }
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      cachedSwRegistration = existing;
      return existing;
    }
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    cachedSwRegistration = reg;
    return reg;
  } catch (err) {
    console.warn('[Push] Service Worker registration notice:', err);
    return null;
  }
}

export function isPushEnvironmentSupported(): {
  hasNotificationApi: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  isIosDevice: boolean;
  isStandalonePwa: boolean;
  requiresIosHomeScreenInstall: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      hasNotificationApi: false,
      hasServiceWorker: false,
      hasPushManager: false,
      isIosDevice: false,
      isStandalonePwa: false,
      requiresIosHomeScreenInstall: false,
    };
  }
  const hasNotificationApi = 'Notification' in window;
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const ua = navigator.userAgent || '';
  const isIosDevice = /iPhone|iPad|iPod/i.test(ua);
  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const requiresIosHomeScreenInstall = isIosDevice && !isStandalonePwa && !hasPushManager;

  return {
    hasNotificationApi,
    hasServiceWorker,
    hasPushManager,
    isIosDevice,
    isStandalonePwa,
    requiresIosHomeScreenInstall,
  };
}

/**
 * Solicita permissão nativa para notificações push no navegador
 */
export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch {
    return 'denied';
  }
}

async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/push/vapid-public-key');
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.publicKey === 'string' && data.publicKey ? data.publicKey : null;
  } catch {
    return null;
  }
}

export interface BackgroundPushResult {
  success: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  reason?: string;
}

/**
 * Inscreve o dispositivo no PushManager (Web Push VAPID) e registra no servidor
 * para receber alertas em 2º plano mesmo com o navegador fechado ou tela desligada.
 */
export async function subscribeToBackgroundPush(params: {
  storeId: string;
  role: 'ceo' | 'customer';
  orderIds?: string[];
  askPermission?: boolean;
}): Promise<BackgroundPushResult> {
  const { storeId, role, orderIds = [], askPermission = true } = params;
  if (!storeId || typeof window === 'undefined') {
    return { success: false, permission: 'denied', subscribed: false, reason: 'Ambiente inválido.' };
  }

  const support = isPushEnvironmentSupported();
  if (!support.hasNotificationApi) {
    return {
      success: false,
      permission: 'denied',
      subscribed: false,
      reason: support.requiresIosHomeScreenInstall
        ? 'No iPhone/iPad, adicione o site à Tela de Início primeiro para receber notificações com a tela desligada.'
        : 'Este navegador não suporta notificações push.',
    };
  }

  const permission = askPermission
    ? await requestPushPermission()
    : Notification.permission;

  if (permission !== 'granted') {
    return {
      success: false,
      permission,
      subscribed: false,
      reason:
        permission === 'denied'
          ? 'Permissão de notificações bloqueada nas configurações do navegador/site.'
          : 'Permissão de notificações pendente.',
    };
  }

  try {
    const reg = await registerServiceWorker();
    if (!reg || !('pushManager' in reg)) {
      return {
        success: false,
        permission,
        subscribed: false,
        reason: support.requiresIosHomeScreenInstall
          ? 'No iOS, instale o app na Tela de Início pelo menu Compartilhar para ativar o push com tela desligada.'
          : 'Service Worker / PushManager indisponível neste dispositivo.',
      };
    }

    const readyReg = await navigator.serviceWorker.ready;
    let subscription = await readyReg.pushManager.getSubscription();

    if (!subscription) {
      const vapidKey = await fetchVapidPublicKey();
      if (!vapidKey) {
        return {
          success: false,
          permission,
          subscribed: false,
          reason: 'Servidor push temporariamente indisponível.',
        };
      }
      const applicationServerKey = urlBase64ToUint8Array(vapidKey) as unknown as BufferSource;
      subscription = await readyReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const subJson = subscription.toJSON();
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId,
        role,
        orderIds,
        subscription: subJson,
      }),
    });

    if (!res.ok) {
      return {
        success: false,
        permission,
        subscribed: false,
        reason: 'Não foi possível registrar o dispositivo no servidor.',
      };
    }

    try {
      localStorage.setItem(
        `${PUSH_ROLE_STATE_KEY}_${role}_${storeId}`,
        JSON.stringify({ subscribed: true, updatedAt: new Date().toISOString() })
      );
    } catch {}

    return { success: true, permission, subscribed: true };
  } catch (err: any) {
    console.warn('[Push] Subscription notice:', err);
    return {
      success: false,
      permission,
      subscribed: false,
      reason: err?.message || 'Erro ao ativar notificações em segundo plano.',
    };
  }
}

export async function getBackgroundPushStatus(
  storeId: string,
  role: 'ceo' | 'customer'
): Promise<{ permission: NotificationPermission; subscribed: boolean }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'denied', subscribed: false };
  }
  const permission = Notification.permission;
  if (permission !== 'granted' || !('serviceWorker' in navigator)) {
    return { permission, subscribed: false };
  }
  try {
    const reg = await registerServiceWorker();
    if (!reg || !('pushManager' in reg)) {
      return { permission, subscribed: false };
    }
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return { permission, subscribed: false };
    const saved = localStorage.getItem(`${PUSH_ROLE_STATE_KEY}_${role}_${storeId}`);
    return { permission, subscribed: Boolean(sub) && Boolean(saved || true) };
  } catch {
    return { permission, subscribed: false };
  }
}

export async function unsubscribeBackgroundPush(
  storeId: string,
  role: 'ceo' | 'customer'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, storeId, role }),
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(`${PUSH_ROLE_STATE_KEY}_${role}_${storeId}`);
    } catch {}
    return true;
  } catch {
    return false;
  }
}

export async function syncCustomerPushOrderIds(storeId: string, orderIds: string[]) {
  if (!storeId || !orderIds.length) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  await subscribeToBackgroundPush({
    storeId,
    role: 'customer',
    orderIds,
    askPermission: false,
  });
}

export async function sendTestBackgroundPush(params: {
  storeId: string;
  role: 'ceo' | 'customer';
  delaySeconds?: number;
}): Promise<{ success: boolean; sent?: number; message?: string }> {
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    return {
      success: Boolean(res.ok && data?.success),
      sent: data?.sent,
      message: data?.message,
    };
  } catch {
    return { success: false, message: 'Falha de comunicação ao disparar push.' };
  }
}

export async function showNativeSwOrWindowNotification(
  title: string,
  body: string,
  options?: { tag?: string; url?: string }
) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await registerServiceWorker();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: options?.tag || `cardapp-${Date.now()}`,
          data: { url: options?.url || '/?view=cliente' },
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: options?.tag,
    });
  } catch {
    // ignore
  }
}

export interface PushNotificationPayload {
  title: string;
  message: string;
  orderId: string;
  displayId: string;
  status: OrderStatus;
  deliveryType: 'delivery' | 'retirada' | 'mesa';
}

/**
 * Obtém texto humanizado para notificação com base no tipo de entrega e novo status
 */
export function getStatusNotificationMessage(
  order: Order,
  newStatus: OrderStatus
): { title: string; message: string } {
  const isTable = order.customer.deliveryType === 'mesa';
  const isPickup = order.customer.deliveryType === 'retirada';
  const tableNumber = order.customer.tableNumber || 'sua mesa';
  const idStr = order.displayId?.startsWith('#') ? order.displayId : `#${order.displayId}`;

  if (isTable) {
    switch (newStatus) {
      case 'recebido':
        return {
          title: `Pedido ${idStr} Na Cozinha!`,
          message: `Sua comanda da ${tableNumber} foi confirmada e está sendo processada na cozinha.`,
        };
      case 'em_producao':
        return {
          title: `👨‍🍳 Pedido ${idStr} Em Preparo!`,
          message: `O chef está preparando seu pedido com todo o carinho para a ${tableNumber}.`,
        };
      case 'em_rota':
        return {
          title: `🍽️ Saindo para sua Mesa!`,
          message: `Seu pedido ${idStr} acabou de sair e está a caminho da ${tableNumber}!`,
        };
      case 'finalizado':
        return {
          title: `✅ Pedido ${idStr} Servido!`,
          message: `Pedido entregue na ${tableNumber}. Bom apetite e tenha uma excelente refeição!`,
        };
      default:
        return {
          title: `Atualização no Pedido ${idStr}`,
          message: `O status do seu pedido mudou para ${newStatus}.`,
        };
    }
  }

  if (isPickup) {
    switch (newStatus) {
      case 'recebido':
        return {
          title: `Pedido ${idStr} Recebido!`,
          message: 'Seu pedido de retirada no balcão foi confirmado pela loja.',
        };
      case 'em_producao':
        return {
          title: `👨‍🍳 Pedido ${idStr} Em Preparo!`,
          message: 'Estamos preparando seu pedido para retirada no balcão.',
        };
      case 'em_rota':
        return {
          title: `🛍️ Pronto para Retirada!`,
          message: `Seu pedido ${idStr} está pronto no balcão da loja. Pode retirar!`,
        };
      case 'finalizado':
        return {
          title: `✅ Pedido ${idStr} Retirado!`,
          message: 'Pedido retirado com sucesso. Muito obrigado pela preferência!',
        };
      default:
        return {
          title: `Atualização no Pedido ${idStr}`,
          message: `O status do seu pedido mudou para ${newStatus}.`,
        };
    }
  }

  // Delivery
  switch (newStatus) {
    case 'recebido':
      return {
        title: `Pedido ${idStr} Confirmado!`,
        message: 'Recebemos seu pedido e ele já foi enviado para a produção.',
      };
    case 'em_producao':
      return {
        title: `👨‍🍳 Pedido ${idStr} Na Cozinha!`,
        message: 'Seu prato está sendo preparado com ingredientes frescos.',
      };
    case 'em_rota':
      return {
        title: `🛵 Saiu para Entrega!`,
        message: `O entregador já está a caminho com seu pedido ${idStr}!`,
      };
    case 'finalizado':
      return {
        title: `✅ Pedido ${idStr} Entregue!`,
        message: 'Pedido entregue com sucesso. Bom apetite e volte sempre!',
      };
    default:
      return {
        title: `Atualização no Pedido ${idStr}`,
        message: `O status do seu pedido mudou para ${newStatus}.`,
      };
  }
}

/**
 * Dispara notificação push nativa (Service Worker / Browser) e toca som
 */
export function triggerOrderStatusNotification(order: Order, newStatus: OrderStatus) {
  const { title, message } = getStatusNotificationMessage(order, newStatus);

  playNotificationSound();

  showNativeSwOrWindowNotification(title, message, {
    tag: `order-${order.id}-${newStatus}`,
    url: '/?view=cliente',
  }).catch(() => {});

  return { title, message };
}

/**
 * Dispara alerta sonoro e notificação nativa para o CEO quando chega novo pedido
 */
export function triggerNewOrderCeoNotification(order: Order, storeName?: string) {
  const idStr = order.displayId?.startsWith('#') ? order.displayId : `#${order.displayId}`;
  const title = `🛎️ Novo Pedido ${idStr}${storeName ? ` • ${storeName}` : ''}`;
  const message = `${order.customer?.name || 'Cliente'} acabou de enviar um novo pedido.`;

  playNotificationSound();

  showNativeSwOrWindowNotification(title, message, {
    tag: `ceo-order-${order.id}`,
    url: '/?view=ceo',
  }).catch(() => {});

  return { title, message };
}
