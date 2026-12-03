import React, { useState, useMemo, useEffect } from 'react';
import { accountService } from '../services/accountService';
import { storageService } from '../services/storageService';
import {
  X,
  LayoutDashboard,
  Utensils,
  Settings,
  Share2,
  DollarSign,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Loader2,
  ChefHat,
  Bike,
  PackageCheck,
  Printer,
  MessageCircle,
  Volume2,
  VolumeX,
  Copy,
  Check,
  QrCode,
  Calendar,
  AlertTriangle,
  Upload,
  Image as ImageIcon,
  Tag,
  ArrowRight,
  TrendingUp,
  CreditCard,
  Banknote,
  Store,
  Instagram,
  Search,
  MapPin,
  Clock,
  LogOut,
  ShieldAlert,
  Lock,
  Unlock,
  ShieldCheck,
  AlertCircle,
  Shield,
  FileText,
  Building2,
  HelpCircle,
  Award,
  KeyRound,
  Receipt,
  Crown,
  ArrowLeft,
  Palette,
  Bell,
  BellRing,
  Send,
  Smartphone,
} from 'lucide-react';
import {
  Product,
  Order,
  OrderStatus,
  StoreSettings,
  StoreOperatingHours,
  ProductComplement,
  ProductPromotion,
  Category,
  NeighborhoodDeliveryFee,
  UserAccount,
  PaymentInvoice,
  PlanPeriod,
} from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { ForkKnifeIcon, ForkKnifePlaceholder } from './ForkKnifeIcon';
import { getClientAppUrl, getClientShareUrl } from '../utils/constants';
import {
  getEstimatedTimeWindow,
  getDeliveryTypeLabel,
  getOrderWhatsAppUrl,
  formatOrderDisplayId,
  getPaymentMethodLabel,
  normalizeWhatsAppPhone,
} from '../utils/comandaFormatter';
import { formatBrazilPhoneInput, isValidBrazilPhone, toWhatsAppE164 } from '../utils/phoneUtils';
import { ELEGANT_FONTS, getFontClass } from '../utils/typography';
import {
  STORE_COLOR_PRESETS,
  STORE_INTERFACE_MODES,
  normalizeHexColor,
  isDarkPrimaryColor,
  getStoreThemeStyle,
  DEFAULT_STORE_THEME_COLOR,
  DEFAULT_STORE_SURFACE,
} from '../utils/storeTheme';
import {
  getBackgroundPushStatus,
  subscribeToBackgroundPush,
  unsubscribeBackgroundPush,
  sendTestBackgroundPush,
  playNotificationSound,
  triggerNewOrderCeoNotification,
} from '../utils/notificationService';
import { PWAInstallButton } from './PWAInstallButton';
import {
  CeoTabMode,
  loadCeoActiveTab,
  saveCeoActiveTab,
  loadCeoOrderFilter,
  saveCeoOrderFilter,
  loadCeoOrderSearch,
  saveCeoOrderSearch,
  loadCeoNewCategoryInput,
  saveCeoNewCategoryInput,
  loadCeoProductFormDraft,
  saveCeoProductFormDraft,
  loadCeoDeliveryDraft,
  saveCeoDeliveryDraft,
  loadCeoSettingsDraft,
  saveCeoSettingsDraft,
  loadCeoPrintOrderId,
  saveCeoPrintOrderId,
  loadCeoSelectedRenewalPlan,
  saveCeoSelectedRenewalPlan,
} from '../utils/viewStatePersistence';

interface CEOAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  orders: Order[];
  categories: Category[];
  settings: StoreSettings;
  onUpdateOrderStatus: (orderId: string, newStatus: OrderStatus) => void;
  onDeleteOrder: (orderId: string) => void;
  onAddProduct: (product: Omit<Product, 'id'>) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onSaveSettings: (settings: StoreSettings) => void;
  onSwitchToClientView: () => void;
  onLogout?: () => void;
  isAdminImpersonating?: boolean;
  onReturnToSuperAdmin?: () => void;
}

export const CEOAdminModal: React.FC<CEOAdminModalProps> = ({
  isOpen,
  onClose,
  products,
  orders,
  categories,
  settings,
  onUpdateOrderStatus,
  onDeleteOrder,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAddCategory,
  onDeleteCategory,
  onSaveSettings,
  onSwitchToClientView,
  onLogout,
  isAdminImpersonating = false,
  onReturnToSuperAdmin,
}) => {
  const isSuperAdminViewing = Boolean(isAdminImpersonating || accountService.isImpersonating());

  const initialStoreIdForDrafts =
    accountService.getCurrentSession()?.storeId || storageService.currentStoreId || 'default_store';

  const [activeTab, setActiveTabState] = useState<CeoTabMode>(() => {
    const sess = accountService.getCurrentSession();
    if (sess?.planStatus === 'bloqueado' && sess?.role !== 'super_admin' && !accountService.isImpersonating()) {
      return 'status';
    }
    return loadCeoActiveTab(initialStoreIdForDrafts) || 'orders';
  });

  const setActiveTab = (tab: CeoTabMode) => {
    setActiveTabState(tab);
    saveCeoActiveTab(currentStoreId || initialStoreIdForDrafts, tab);
  };
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [orderFilter, setOrderFilterState] = useState<'all' | OrderStatus>(() => {
    const saved = loadCeoOrderFilter(initialStoreIdForDrafts);
    if (saved && ['all', 'recebido', 'em_producao', 'em_rota', 'finalizado'].includes(saved)) {
      return saved as 'all' | OrderStatus;
    }
    return 'all';
  });
  const setOrderFilter = (filter: 'all' | OrderStatus) => {
    setOrderFilterState(filter);
    saveCeoOrderFilter(currentStoreId || initialStoreIdForDrafts, filter);
  };

  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cardapp_ceo_sound_enabled');
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {}
    return true;
  });
  const setSoundEnabled = (enabled: boolean) => {
    setSoundEnabledState(enabled);
    try {
      localStorage.setItem('cardapp_ceo_sound_enabled', enabled ? 'true' : 'false');
    } catch {}
  };
  const [copiedClientLink, setCopiedClientLink] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState(() =>
    loadCeoNewCategoryInput(initialStoreIdForDrafts)
  );
  const [orderSearchQuery, setOrderSearchQuery] = useState(() =>
    loadCeoOrderSearch(initialStoreIdForDrafts)
  );
  const [orderActionFeedback, setOrderActionFeedback] = useState<string | null>(null);
  const [printOrder, setPrintOrder] = useState<Order | null>(() => {
    const savedPrintId = loadCeoPrintOrderId(initialStoreIdForDrafts);
    if (savedPrintId) {
      return orders.find((o) => o.id === savedPrintId) || null;
    }
    return null;
  });

  // Loja Oficial com ID real da loja do CEO
  const [accountSession, setAccountSession] = useState<UserAccount | null>(() => accountService.getCurrentSession());
  const currentSession = accountSession || accountService.getCurrentSession();
  const currentStoreId = currentSession?.storeId || storageService.currentStoreId;
  const currentUserCode = accountService.getAccountUserCode(currentSession);
  const [copiedUserCode, setCopiedUserCode] = useState(false);
  const [copiedRenewalMessage, setCopiedRenewalMessage] = useState(false);
  const [supportWhatsapp, setSupportWhatsapp] = useState<string>(() => accountService.getSupportWhatsapp());

  // Push Notification (Tela Desligada / 2º Plano) para o CEO receber pedidos
  const [ceoPushActive, setCeoPushActive] = useState(false);
  const [ceoPushLoading, setCeoPushLoading] = useState(false);
  const [ceoPushFeedback, setCeoPushFeedback] = useState<string | null>(null);
  const seenOrderIdsRef = React.useRef<Set<string>>(new Set(orders.map((o) => o.id)));
  const ordersInitializedRef = React.useRef(false);

  useEffect(() => {
    if (!isOpen || !currentStoreId) return;
    let mounted = true;
    getBackgroundPushStatus(currentStoreId, 'ceo')
      .then((status) => {
        if (mounted) {
          setCeoPushActive(status.subscribed && status.permission === 'granted');
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isOpen, currentStoreId]);

  useEffect(() => {
    if (!ordersInitializedRef.current) {
      seenOrderIdsRef.current = new Set(orders.map((o) => o.id));
      ordersInitializedRef.current = true;
      return;
    }
    const newArrivals = orders.filter((o) => !seenOrderIdsRef.current.has(o.id));
    orders.forEach((o) => seenOrderIdsRef.current.add(o.id));
    if (newArrivals.length > 0 && soundEnabled) {
      const newest = newArrivals[0];
      try {
        triggerNewOrderCeoNotification(newest, settings.storeName || currentSession?.storeName);
      } catch {
        playNotificationSound();
      }
    }
  }, [orders, soundEnabled, settings.storeName, currentSession?.storeName]);

  const handleToggleCeoPush = async () => {
    if (!currentStoreId) return;
    setCeoPushLoading(true);
    setCeoPushFeedback(null);
    try {
      if (ceoPushActive) {
        await unsubscribeBackgroundPush(currentStoreId, 'ceo');
        setCeoPushActive(false);
        setCeoPushFeedback('Alertas push com tela desligada desativados neste aparelho.');
      } else {
        const res = await subscribeToBackgroundPush({
          storeId: currentStoreId,
          role: 'ceo',
          askPermission: true,
        });
        if (res.success) {
          setCeoPushActive(true);
          setCeoPushFeedback('Push ativado! Novos pedidos tocarão mesmo com a tela desligada.');
        } else {
          setCeoPushActive(false);
          setCeoPushFeedback(res.reason || 'Não foi possível ativar notificações push.');
        }
      }
    } finally {
      setCeoPushLoading(false);
    }
  };

  const handleTestCeoPush = async () => {
    if (!currentStoreId) return;
    setCeoPushLoading(true);
    setCeoPushFeedback(null);
    try {
      const res = await sendTestBackgroundPush({
        storeId: currentStoreId,
        role: 'ceo',
        delaySeconds: 5,
      });
      if (res.success) {
        setCeoPushFeedback('Teste enviado! Desligue/bloqueie a tela agora (chega em 5s).');
      } else {
        setCeoPushFeedback(res.message || 'Ative o Push primeiro neste aparelho.');
      }
    } finally {
      setCeoPushLoading(false);
    }
  };

  // Assinar alterações da conta no accountService
  useEffect(() => {
    const unsub = accountService.subscribe(() => {
      const updated = accountService.getCurrentSession();
      setAccountSession(updated);
      setSupportWhatsapp(accountService.getSupportWhatsapp());
      if (updated?.planStatus === 'bloqueado' && updated?.role !== 'super_admin' && !accountService.isImpersonating()) {
        setActiveTab('status');
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (currentSession?.planStatus === 'bloqueado' && currentSession?.role !== 'super_admin' && !isSuperAdminViewing) {
      setActiveTab('status');
    }
  }, [currentSession?.planStatus, currentSession?.role, isSuperAdminViewing]);

  useEffect(() => {
    if (isOpen && currentStoreId && currentStoreId !== 'default_store' && currentStoreId !== 'master_admin') {
      storageService.syncStoreToServer(currentStoreId).catch(() => {});
      if (currentSession && currentSession.role === 'store_admin') {
        accountService.ensureFirebaseAuthForSession(currentSession).catch(() => {});
      } else {
        storageService.syncAllStoreDataToFirestore(currentStoreId, settings.storeName || currentSession?.storeName).catch(() => {});
      }
    }
  }, [isOpen, currentStoreId, activeTab]);

  // Cálculo dos dias restantes para o vencimento do plano
  const daysUntilExpiry = useMemo(() => {
    if (currentSession?.planTier === 'vitalicio') return 99999;
    if (!currentSession?.expiresAt) return 0;
    const now = new Date();
    const expiry = new Date(currentSession.expiresAt);
    const diffTime = expiry.getTime() - now.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }, [currentSession?.expiresAt, currentSession?.planTier]);

  // Tutorial Básico de Primeiro Acesso
  const tutorialSeenKey = `cardapp_tutorial_seen_${currentSession?.id || 'default'}`;
  const [showTutorialModal, setShowTutorialModal] = useState<boolean>(() => {
    try {
      return localStorage.getItem(tutorialSeenKey) !== 'true';
    } catch {
      return true;
    }
  });

  const handleCloseTutorial = () => {
    try {
      localStorage.setItem(tutorialSeenKey, 'true');
    } catch {}
    setShowTutorialModal(false);
  };

  // =========================================================================
  // RENOVAÇÃO DE PLANO VIA WHATSAPP OFICIAL DA PLATAFORMA + ID DO USUÁRIO
  // =========================================================================
  const [selectedInvoice, setSelectedInvoice] = useState<PaymentInvoice | null>(null);
  const [invoicesList, setInvoicesList] = useState<PaymentInvoice[]>(() => {
    return currentSession?.id ? accountService.getInvoices(currentSession.id) : [];
  });
  const [blockedAlertNotice, setBlockedAlertNotice] = useState<string | null>(null);

  const [activePlansList, setActivePlansList] = useState(() =>
    accountService.getSubscriptionPlans().filter((p) => p.isActive)
  );

  useEffect(() => {
    const unsub = accountService.subscribe(() => {
      setActivePlansList(accountService.getSubscriptionPlans().filter((p) => p.isActive));
    });
    return unsub;
  }, []);

  const RENEWAL_PLAN_OPTIONS = useMemo(() => {
    if (activePlansList.length > 0) {
      return activePlansList.map((p) => ({
        id: p.period as PlanPeriod,
        planId: p.id,
        name: p.name,
        price: p.price,
        periodLabel: p.period === 'vitalicio' ? 'Sem expiração' : `${p.durationDays} dias`,
        tagline: p.description || 'Plano exclusivo CARDAPP',
        badge:
          p.period === 'vitalicio'
            ? 'VIP Permanente'
            : p.period === 'anual'
            ? 'Mais vantajoso'
            : p.period === 'mensal'
            ? 'Mensal'
            : 'Disponível',
      }));
    }
    return [
      {
        id: 'mensal' as PlanPeriod,
        planId: 'plan_mensal_padrao',
        name: 'Plano Mensal',
        price: 29.99,
        periodLabel: '30 dias',
        tagline: 'Renovação de 30 dias com acesso completo ao cardápio e painel.',
        badge: 'Mensal',
      },
    ];
  }, [activePlansList]);

  const [selectedRenewalPlan, setSelectedRenewalPlan] = useState<PlanPeriod>(() => {
    const saved = loadCeoSelectedRenewalPlan(currentStoreId || initialStoreIdForDrafts);
    if (saved) return saved;
    if (currentSession?.planTier && currentSession.planTier !== 'teste_gratis') {
      return currentSession.planTier as PlanPeriod;
    }
    return 'mensal';
  });

  useEffect(() => {
    if (
      RENEWAL_PLAN_OPTIONS.length > 0 &&
      !RENEWAL_PLAN_OPTIONS.some((p) => p.id === selectedRenewalPlan)
    ) {
      setSelectedRenewalPlan(RENEWAL_PLAN_OPTIONS[0].id);
    }
  }, [RENEWAL_PLAN_OPTIONS, selectedRenewalPlan]);

  useEffect(() => {
    saveCeoSelectedRenewalPlan(currentStoreId, selectedRenewalPlan);
  }, [currentStoreId, selectedRenewalPlan]);

  // Mantém a lista de faturas atualizada quando a sessão muda
  useEffect(() => {
    if (currentSession?.id) {
      setInvoicesList(accountService.getInvoices(currentSession.id));
    }
  }, [currentSession?.id, currentSession?.invoices?.length]);

  const renewalWhatsAppMessage = useMemo(() => {
    const storeLabel = settings.storeName || currentSession?.storeName || 'Minha Loja';
    const ownerLabel = currentSession?.name || 'Responsável';
    const usernameLabel = currentSession?.username ? `@${currentSession.username}` : 'Não informado';
    const phoneLabel = settings.phoneWhatsapp || currentSession?.phoneWhatsapp || 'Não informado';
    const planLabel = currentSession?.planName || 'Teste Grátis (5 dias)';
    const statusLabel =
      currentSession?.planStatus === 'bloqueado'
        ? 'Bloqueado (Vencido)'
        : currentSession?.planTier === 'vitalicio'
        ? 'Vitalício Ativo'
        : daysUntilExpiry <= 0
        ? 'Vencido / Expirado'
        : `Ativo (${daysUntilExpiry} ${daysUntilExpiry === 1 ? 'dia restante' : 'dias restantes'})`;

    const chosenPlan =
      RENEWAL_PLAN_OPTIONS.find((p) => p.id === selectedRenewalPlan) || RENEWAL_PLAN_OPTIONS[0];

    return [
      'Olá! Gostaria de solicitar a *renovação do meu plano CARDAPP*.',
      '',
      `🆔 *ID do Usuário:* ${currentUserCode}`,
      `🏪 *Loja:* ${storeLabel}`,
      `👤 *Responsável:* ${ownerLabel}`,
      `🔑 *Usuário:* ${usernameLabel}`,
      `📱 *WhatsApp:* ${phoneLabel}`,
      `📋 *Plano Atual:* ${planLabel}`,
      `📌 *Status Atual:* ${statusLabel}`,
      '',
      `🎯 *Plano Selecionado para Renovação:* ${chosenPlan.name} (${chosenPlan.periodLabel}) - ${formatCurrency(chosenPlan.price)}`,
      '',
      'Aguardo as instruções para concluir a ativação do meu plano. Obrigado!',
    ].join('\n');
  }, [
    currentUserCode,
    settings.storeName,
    settings.phoneWhatsapp,
    currentSession?.storeName,
    currentSession?.name,
    currentSession?.username,
    currentSession?.phoneWhatsapp,
    currentSession?.planName,
    currentSession?.planStatus,
    currentSession?.planTier,
    daysUntilExpiry,
    selectedRenewalPlan,
    RENEWAL_PLAN_OPTIONS,
  ]);

  const renewalWhatsAppUrl = useMemo(() => {
    const cleanSupport = toWhatsAppE164(supportWhatsapp);
    if (!cleanSupport) return '';
    return `https://wa.me/${cleanSupport}?text=${encodeURIComponent(renewalWhatsAppMessage)}`;
  }, [supportWhatsapp, renewalWhatsAppMessage]);

  const handleCopyUserCode = async () => {
    try {
      await navigator.clipboard.writeText(currentUserCode);
      setCopiedUserCode(true);
      setTimeout(() => setCopiedUserCode(false), 2500);
    } catch {}
  };

  const handleCopyRenewalMessage = async () => {
    try {
      await navigator.clipboard.writeText(renewalWhatsAppMessage);
      setCopiedRenewalMessage(true);
      setTimeout(() => setCopiedRenewalMessage(false), 2500);
    } catch {}
  };

  // Interceptar troca de aba caso o acesso esteja bloqueado
  const handleNavigateTab = (targetTab: 'orders' | 'finance' | 'products' | 'delivery' | 'settings' | 'share' | 'status') => {
    const isBloqueado = currentSession?.planStatus === 'bloqueado';
    if (isBloqueado && targetTab !== 'status' && currentSession?.role !== 'super_admin' && !isSuperAdminViewing) {
      setBlockedAlertNotice('Acesso bloqueado. Acesse "Status da Conta" para verificar sua assinatura e solicitar a reativação.');
      setActiveTab('status');
      setIsMobileSidebarOpen(false);
      return;
    }
    setActiveTab(targetTab);
    setIsMobileSidebarOpen(false);
  };

  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [logoutConfirmationStep, setLogoutConfirmationStep] = useState<1 | 2>(1);

  // Delivery Neighborhoods State (CEO manages state, city and neighborhoods)
  const initialDeliveryDraft = useMemo(
    () => loadCeoDeliveryDraft(currentStoreId || initialStoreIdForDrafts),
    [currentStoreId, initialStoreIdForDrafts]
  );
  const [deliveryState, setDeliveryState] = useState(() => initialDeliveryDraft?.deliveryState ?? 'RN');
  const [deliveryCity, setDeliveryCity] = useState(() => initialDeliveryDraft?.deliveryCity ?? 'Natal');
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState(
    () => initialDeliveryDraft?.deliveryNeighborhood ?? ''
  );
  const [deliveryFeeValue, setDeliveryFeeValue] = useState(
    () => initialDeliveryDraft?.deliveryFeeValue ?? ''
  );
  const [deliveryEstimatedTime, setDeliveryEstimatedTime] = useState(
    () => initialDeliveryDraft?.deliveryEstimatedTime ?? '30 - 45 min'
  );
  const [deliverySearchQuery, setDeliverySearchQuery] = useState(
    () => initialDeliveryDraft?.deliverySearchQuery ?? ''
  );
  const [deliverySuccessMsg, setDeliverySuccessMsg] = useState('');
  const neighborhoodInputRef = React.useRef<HTMLInputElement>(null);

  // Two-step deletion confirmation state for delivery neighborhood fee
  const [neighborhoodToDelete, setNeighborhoodToDelete] = useState<NeighborhoodDeliveryFee | null>(null);
  const [neighborhoodDeleteStep, setNeighborhoodDeleteStep] = useState<1 | 2>(1);

  // Two-step deletion modal state
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [deleteConfirmationStep, setDeleteConfirmationStep] = useState<1 | 2>(1);
  const [tableToDelete, setTableToDelete] = useState<string | null>(null);
  const [tableDeleteStep, setTableDeleteStep] = useState<1 | 2>(1);
  const [deleteAllTablesStep, setDeleteAllTablesStep] = useState<0 | 1 | 2>(0);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [categoryDeleteStep, setCategoryDeleteStep] = useState<1 | 2>(1);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [productDeleteStep, setProductDeleteStep] = useState<1 | 2>(1);

  // Form State for Add / Edit Product (restaurado automaticamente após refresh)
  const initialProductDraft = useMemo(
    () => loadCeoProductFormDraft(currentStoreId || initialStoreIdForDrafts),
    [currentStoreId, initialStoreIdForDrafts]
  );
  const [isProductFormOpen, setIsProductFormOpen] = useState(() => Boolean(initialProductDraft?.isOpen));
  const [editingProductId, setEditingProductId] = useState<string | null>(
    () => initialProductDraft?.editingProductId ?? null
  );
  const [prodName, setProdName] = useState(() => initialProductDraft?.prodName ?? '');
  const [prodCategory, setProdCategory] = useState(() => initialProductDraft?.prodCategory ?? 'acai');
  const [prodPrice, setProdPrice] = useState(() => initialProductDraft?.prodPrice ?? '');
  const [prodDescription, setProdDescription] = useState(() => initialProductDraft?.prodDescription ?? '');
  const [prodImageBase64, setProdImageBase64] = useState<string>(
    () => initialProductDraft?.prodImageBase64 ?? ''
  );
  const [isUploadingProdImage, setIsUploadingProdImage] = useState(false);
  const [prodImageError, setProdImageError] = useState<string | null>(null);
  const [prodAvailable, setProdAvailable] = useState(() =>
    initialProductDraft ? initialProductDraft.prodAvailable : true
  );

  // Promotion Form State
  const [hasPromo, setHasPromo] = useState(() => Boolean(initialProductDraft?.hasPromo));
  const [promoQty, setPromoQty] = useState(() => initialProductDraft?.promoQty ?? '2');
  const [promoPrice, setPromoPrice] = useState(() => initialProductDraft?.promoPrice ?? '');

  // Complements Form State
  const [complementsList, setComplementsList] = useState<ProductComplement[]>(
    () => initialProductDraft?.complementsList ?? []
  );
  const [newCompName, setNewCompName] = useState(() => initialProductDraft?.newCompName ?? '');
  const [newCompPrice, setNewCompPrice] = useState(() => initialProductDraft?.newCompPrice ?? '');

  // Form State for Store Settings (preserva edições não salvas em caso de refresh)
  const initialSettingsDraft = useMemo(
    () => loadCeoSettingsDraft(currentStoreId || initialStoreIdForDrafts),
    [currentStoreId, initialStoreIdForDrafts]
  );
  const [localSettings, setLocalSettings] = useState<StoreSettings>(
    () => initialSettingsDraft || { ...settings }
  );
  const [settingsSavedMessage, setSettingsSavedMessage] = useState(false);
  const localSettingsRef = React.useRef<StoreSettings>(localSettings);
  localSettingsRef.current = localSettings;
  const isSettingsDirtyRef = React.useRef<boolean>(Boolean(initialSettingsDraft));
  const lastSyncedStoreIdRef = React.useRef<string>(currentStoreId);
  const lastSettingsSnapshotRef = React.useRef<string>(JSON.stringify(settings));
  const settingsSavedTimeoutRef = React.useRef<number | null>(null);

  // Sincronização em tempo real dos rascunhos do CEO para sobreviver a F5 / refresh acidental
  useEffect(() => {
    saveCeoOrderSearch(currentStoreId, orderSearchQuery);
  }, [currentStoreId, orderSearchQuery]);

  useEffect(() => {
    saveCeoNewCategoryInput(currentStoreId, newCategoryName);
  }, [currentStoreId, newCategoryName]);

  useEffect(() => {
    saveCeoDeliveryDraft(currentStoreId, {
      deliveryState,
      deliveryCity,
      deliveryNeighborhood,
      deliveryFeeValue,
      deliveryEstimatedTime,
      deliverySearchQuery,
    });
  }, [
    currentStoreId,
    deliveryState,
    deliveryCity,
    deliveryNeighborhood,
    deliveryFeeValue,
    deliveryEstimatedTime,
    deliverySearchQuery,
  ]);

  useEffect(() => {
    if (!isProductFormOpen) {
      saveCeoProductFormDraft(currentStoreId, null);
      return;
    }
    saveCeoProductFormDraft(currentStoreId, {
      isOpen: true,
      editingProductId,
      prodName,
      prodCategory,
      prodPrice,
      prodDescription,
      prodImageBase64,
      prodAvailable,
      hasPromo,
      promoQty,
      promoPrice,
      complementsList,
      newCompName,
      newCompPrice,
    });
  }, [
    currentStoreId,
    isProductFormOpen,
    editingProductId,
    prodName,
    prodCategory,
    prodPrice,
    prodDescription,
    prodImageBase64,
    prodAvailable,
    hasPromo,
    promoQty,
    promoPrice,
    complementsList,
    newCompName,
    newCompPrice,
  ]);

  useEffect(() => {
    saveCeoPrintOrderId(currentStoreId, printOrder?.id || null);
  }, [currentStoreId, printOrder?.id]);

  useEffect(() => {
    if (!printOrder) {
      const savedId = loadCeoPrintOrderId(currentStoreId);
      if (savedId && orders.length > 0) {
        const match = orders.find((o) => o.id === savedId);
        if (match) setPrintOrder(match);
      }
    }
  }, [currentStoreId, orders]);

  useEffect(() => {
    if (isSettingsDirtyRef.current) {
      saveCeoSettingsDraft(currentStoreId, localSettings);
    }
  }, [currentStoreId, localSettings]);

  const showSettingsSavedToast = () => {
    setSettingsSavedMessage(true);
    if (settingsSavedTimeoutRef.current) {
      window.clearTimeout(settingsSavedTimeoutRef.current);
    }
    settingsSavedTimeoutRef.current = window.setTimeout(() => {
      setSettingsSavedMessage(false);
    }, 2500);
  };

  const applySettingAndPersist = (updater: (prev: StoreSettings) => StoreSettings) => {
    const next = updater(localSettingsRef.current);
    localSettingsRef.current = next;
    isSettingsDirtyRef.current = false;
    saveCeoSettingsDraft(currentStoreId, null);
    lastSettingsSnapshotRef.current = JSON.stringify(next);
    setLocalSettings(next);
    onSaveSettings(next);
    accountService.updateStoreProfile(currentStoreId, {
      storeName: next.storeName,
      phoneWhatsapp: next.phoneWhatsapp,
    });
    showSettingsSavedToast();
  };

  const effectiveStoreName = useMemo(() => {
    return (
      localSettings.storeName?.trim() ||
      settings.storeName?.trim() ||
      currentSession?.storeName?.trim() ||
      ''
    );
  }, [localSettings.storeName, settings.storeName, currentSession?.storeName]);

  const officialStoreUrl = useMemo(() => {
    return getClientAppUrl(currentStoreId, effectiveStoreName);
  }, [currentStoreId, effectiveStoreName]);

  const shareStoreUrl = useMemo(() => {
    return getClientShareUrl(currentStoreId, effectiveStoreName);
  }, [currentStoreId, effectiveStoreName]);

  useEffect(() => {
    const nextSnapshot = JSON.stringify(settings);
    const storeChanged = lastSyncedStoreIdRef.current !== currentStoreId;
    if (storeChanged) {
      lastSyncedStoreIdRef.current = currentStoreId;
      const savedDraft = loadCeoSettingsDraft(currentStoreId);
      isSettingsDirtyRef.current = Boolean(savedDraft);
      lastSettingsSnapshotRef.current = nextSnapshot;
      setLocalSettings(savedDraft || { ...settings });
      return;
    }
    if (!isSettingsDirtyRef.current && nextSnapshot !== lastSettingsSnapshotRef.current) {
      lastSettingsSnapshotRef.current = nextSnapshot;
      setLocalSettings({ ...settings });
    }
  }, [settings, currentStoreId]);

  // Group Orders by Date Key (ex: 2026-10-08)
  const groupedOrdersByDate = useMemo(() => {
    const map = new Map<string, Order[]>();
    // Sort orders newest first
    const sorted = [...orders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    sorted.forEach((order) => {
      const key = order.dateKey || (order.createdAt ? order.createdAt.split('T')[0] : 'Hoje');
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(order);
    });

    return Array.from(map.entries());
  }, [orders]);

  // Financial Stats Calculation
  const financialStats = useMemo(() => {
    const validOrders = (orders || []).filter((o): o is Order => Boolean(o && typeof o === 'object'));
    const totalRevenue = validOrders.reduce((acc, o) => acc + (o.total || 0), 0);
    const totalOrdersCount = validOrders.length;
    const avgTicket = totalOrdersCount > 0 ? totalRevenue / totalOrdersCount : 0;

    // By payment method
    const paymentBreakdown = {
      pix: 0,
      cartao_credito: 0,
      cartao_debito: 0,
      dinheiro: 0,
    };

    validOrders.forEach((o) => {
      const pm = o.customer?.paymentMethod;
      if (pm && paymentBreakdown[pm] !== undefined) {
        paymentBreakdown[pm] += o.total || 0;
      }
    });

    // Entries by Date
    const entriesByDate = groupedOrdersByDate.map(([dateKey, dateOrders]) => {
      const safeDayOrders = (dateOrders || []).filter((o): o is Order => Boolean(o && typeof o === 'object'));
      const dayTotal = safeDayOrders.reduce((acc, o) => acc + (o.total || 0), 0);
      const dayCount = safeDayOrders.length;
      const dayAvg = dayCount > 0 ? dayTotal / dayCount : 0;
      return {
        dateKey,
        dayTotal,
        dayCount,
        dayAvg,
        orders: safeDayOrders,
      };
    });

    return {
      totalRevenue,
      totalOrdersCount,
      avgTicket,
      paymentBreakdown,
      entriesByDate,
    };
  }, [orders, groupedOrdersByDate]);

  // Format Date Header for Display (e.g. 08/10/2026)
  const formatDateHeader = (dateKey: string) => {
    try {
      const now = new Date();
      const pad2 = (n: number) => String(n).padStart(2, '0');
      const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
      const d = new Date(dateKey + 'T00:00:00');
      const formatted = d.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      if (dateKey === today) {
        return `Hoje (${formatted})`;
      }
      return formatted;
    } catch {
      return dateKey;
    }
  };

  // Counts by status for CEO tabs & badges
  const orderCounts = useMemo(() => {
    let active = 0;
    let recebido = 0;
    let em_producao = 0;
    let em_rota = 0;
    let finalizado = 0;
    (orders || []).forEach((o) => {
      if (!o || typeof o !== 'object') return;
      if (o.status === 'finalizado') {
        finalizado++;
      } else {
        active++;
        if (o.status === 'recebido') recebido++;
        else if (o.status === 'em_producao') em_producao++;
        else if (o.status === 'em_rota') em_rota++;
      }
    });
    return { active, recebido, em_producao, em_rota, finalizado };
  }, [orders]);

  // Total matching orders for search & status filter
  const totalMatchingOrders = useMemo(() => {
    return (orders || [])
      .filter((o): o is Order => Boolean(o && typeof o === 'object'))
      .filter((o) => {
        const matchesStatus = orderFilter === 'all' ? o.status !== 'finalizado' : o.status === orderFilter;
        if (!matchesStatus) return false;
        if (!orderSearchQuery.trim()) return true;
        const query = orderSearchQuery.toLowerCase().trim();
        const cleanDigits = query.replace(/\D/g, '');
        const displayId = (o.displayId || '').toLowerCase();
        const matchesId =
          displayId.includes(query) ||
          (cleanDigits.length > 0 && displayId.replace(/\D/g, '').includes(cleanDigits));
        const custName = (o.customer?.name || '').toLowerCase();
        const custPhone = (o.customer?.phone || '').replace(/\D/g, '');
        const matchesCustomer =
          custName.includes(query) || (cleanDigits.length > 0 && custPhone.includes(cleanDigits));
        const matchesTable = (o.customer?.tableNumber || '').toLowerCase().includes(query);
        const addr = o.customer?.address;
        const matchesAddress = addr
          ? (addr.street || '').toLowerCase().includes(query) ||
            (addr.neighborhood || '').toLowerCase().includes(query) ||
            (addr.city || '').toLowerCase().includes(query)
          : false;
        const matchesItems = (o.items || []).some((it) =>
          (it?.product?.name || '').toLowerCase().includes(query)
        );
        return matchesId || matchesCustomer || matchesTable || matchesAddress || matchesItems;
      }).length;
  }, [orders, orderFilter, orderSearchQuery]);

  const compressImageDataUrl = (
    file: File,
    maxSize: number,
    quality: number,
    maxDataUrlLength = 220000
  ): Promise<string> => {
    return new Promise((resolve) => {
      const renderImageToBoundedJpeg = (img: HTMLImageElement): string => {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        if (!origW || !origH) return '';

        let currentMax = maxSize;
        let currentQuality = quality;
        let bestDataUrl = '';

        for (let sizeAttempt = 0; sizeAttempt < 5; sizeAttempt++) {
          let width = origW;
          let height = origH;
          if (width > height) {
            if (width > currentMax) {
              height = Math.max(1, Math.round((height * currentMax) / width));
              width = currentMax;
            }
          } else if (height > currentMax) {
            width = Math.max(1, Math.round((width * currentMax) / height));
            height = currentMax;
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let q = currentQuality;
          for (let qAttempt = 0; qAttempt < 4; qAttempt++) {
            const candidate = canvas.toDataURL('image/jpeg', q);
            bestDataUrl = candidate;
            if (candidate.length <= maxDataUrlLength) {
              return candidate;
            }
            q = Math.max(0.32, Number((q - 0.14).toFixed(2)));
          }

          currentMax = Math.max(180, Math.round(currentMax * 0.72));
          currentQuality = 0.72;
        }

        return bestDataUrl.length <= maxDataUrlLength ? bestDataUrl : '';
      };

      const reader = new FileReader();
      reader.onerror = () => resolve('');
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result || !file.type.startsWith('image/')) {
          resolve('');
          return;
        }
        const img = new Image();
        img.onerror = () => {
          resolve(result.startsWith('data:image/') && result.length <= maxDataUrlLength ? result : '');
        };
        img.onload = () => {
          try {
            const compressed = renderImageToBoundedJpeg(img);
            if (compressed) {
              resolve(compressed);
            } else if (result.length <= maxDataUrlLength) {
              resolve(result);
            } else {
              resolve('');
            }
          } catch {
            resolve(result.length <= maxDataUrlLength ? result : '');
          }
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });
  };

  // Handle Base64 Image Upload for Products
  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setProdImageError(null);
    setIsUploadingProdImage(true);
    try {
      const compressed = await compressImageDataUrl(file, 700, 0.78, 220000);
      if (compressed) {
        setProdImageBase64(compressed);
      } else {
        setProdImageError(
          'Não foi possível processar esta foto (formato inválido ou arquivo muito grande). Tente uma imagem JPG ou PNG.'
        );
      }
    } catch {
      setProdImageError('Erro ao carregar a foto do dispositivo. Tente novamente.');
    } finally {
      setIsUploadingProdImage(false);
      input.value = '';
    }
  };

  // Handle Base64 Logo Upload for Store
  const handleStoreLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageDataUrl(file, 450, 0.82, 150000);
      if (compressed) {
        applySettingAndPersist((prev) => ({
          ...prev,
          logoBase64: compressed,
        }));
      }
    } finally {
      input.value = '';
    }
  };

  // Open Add Product
  const handleOpenAddProduct = () => {
    const defaultCategory = categories.find((c) => c.id !== 'todos')?.id || 'todos';
    setEditingProductId(null);
    setProdName('');
    setProdCategory(defaultCategory);
    setProdPrice('');
    setProdDescription('');
    setProdImageBase64('');
    setProdImageError(null);
    setIsUploadingProdImage(false);
    setProdAvailable(true);
    setHasPromo(false);
    setPromoQty('2');
    setPromoPrice('');
    setComplementsList([]);
    setNewCompName('');
    setNewCompPrice('');
    setIsProductFormOpen(true);
  };

  // Open Edit Product
  const handleOpenEditProduct = (prod: Product) => {
    setEditingProductId(prod.id);
    setProdName(prod.name);
    setProdCategory(prod.category);
    setProdPrice(prod.price.toString());
    setProdDescription(prod.description);
    setProdImageBase64(prod.image || '');
    setProdImageError(null);
    setIsUploadingProdImage(false);
    setProdAvailable(prod.isAvailable);

    if (prod.promotion && prod.promotion.enabled) {
      setHasPromo(true);
      setPromoQty(prod.promotion.promoQuantity.toString());
      setPromoPrice(prod.promotion.promoPrice.toString());
    } else {
      setHasPromo(false);
      setPromoQty('2');
      setPromoPrice('');
    }

    setComplementsList(prod.complements ? [...prod.complements] : []);
    setNewCompName('');
    setNewCompPrice('');
    setIsProductFormOpen(true);
  };

  // Add Complement to Product
  const handleAddComplement = () => {
    if (!newCompName.trim()) return;
    const priceNum = parseFloat(newCompPrice.replace(',', '.')) || 0;
    const newComp: ProductComplement = {
      id: 'comp-' + Date.now(),
      name: newCompName.trim(),
      price: priceNum,
    };
    setComplementsList((prev) => [...prev, newComp]);
    setNewCompName('');
    setNewCompPrice('');
  };

  const handleRemoveComplement = (compId: string) => {
    setComplementsList((prev) => prev.filter((c) => c.id !== compId));
  };

  // Save Product (No prep time!)
  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingProdImage) return;
    const priceNum = parseFloat(prodPrice.replace(',', '.'));
    if (!prodName.trim() || isNaN(priceNum) || priceNum <= 0) return;

    const promoData: ProductPromotion | undefined = hasPromo
      ? {
          enabled: true,
          promoQuantity: parseInt(promoQty) || 2,
          promoPrice: parseFloat(promoPrice.replace(',', '.')) || priceNum,
          description: `Leve ${promoQty} por ${formatCurrency(
            parseFloat(promoPrice.replace(',', '.')) || priceNum
          )}`,
        }
      : undefined;

    const productPayload = {
      name: prodName.trim(),
      category: prodCategory,
      price: priceNum,
      description: prodDescription.trim(),
      image: prodImageBase64,
      isAvailable: prodAvailable,
      promotion: promoData,
      complements: complementsList,
    };

    if (editingProductId) {
      onUpdateProduct({
        ...productPayload,
        id: editingProductId,
      });
    } else {
      onAddProduct(productPayload);
    }

    setIsProductFormOpen(false);
  };

  // Save Store Settings
  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const rawPhone = (localSettingsRef.current.phoneWhatsapp || '').trim();
    const formattedPhone = rawPhone ? formatBrazilPhoneInput(rawPhone) : '';
    const toSave = {
      ...localSettingsRef.current,
      phoneWhatsapp: formattedPhone,
    };
    localSettingsRef.current = toSave;
    setLocalSettings(toSave);
    isSettingsDirtyRef.current = false;
    saveCeoSettingsDraft(currentStoreId, null);
    lastSettingsSnapshotRef.current = JSON.stringify(toSave);
    onSaveSettings(toSave);
    accountService.updateStoreProfile(currentStoreId, {
      storeName: toSave.storeName,
      phoneWhatsapp: toSave.phoneWhatsapp,
    });
    showSettingsSavedToast();
  };

  // Deletion Two-Step Confirmation
  const handleStartDeleteOrder = (order: Order) => {
    setOrderToDelete(order);
    setDeleteConfirmationStep(1);
  };

  const handleConfirmDeleteOrder = () => {
    if (orderToDelete) {
      onDeleteOrder(orderToDelete.id);
      setOrderToDelete(null);
      setDeleteConfirmationStep(1);
    }
  };

  // Sync Hours
  const handleSyncHours = () => {
    if (!localSettingsRef.current.operatingHours?.monday) return;
    const monday = { ...localSettingsRef.current.operatingHours.monday };
    applySettingAndPersist((prev) => ({
      ...prev,
      operatingHours: {
        monday,
        tuesday: { ...monday },
        wednesday: { ...monday },
        thursday: { ...monday },
        friday: { ...monday },
        saturday: { ...monday },
        sunday: { ...monday }
      }
    }));
  };

  // Table Deletion
  const handleStartDeleteTable = (table: string) => {
    setTableToDelete(table);
    setTableDeleteStep(1);
  };

  const handleConfirmDeleteTable = () => {
    if (!tableToDelete) return;
    applySettingAndPersist((prev) => ({
      ...prev,
      tables: (prev.tables || []).filter((t) => t !== tableToDelete),
    }));
    setTableToDelete(null);
    setTableDeleteStep(1);
  };

  const handleConfirmDeleteAllTables = () => {
    applySettingAndPersist((prev) => ({
      ...prev,
      tables: [],
    }));
    setDeleteAllTablesStep(0);
  };

  const handleStartDeleteCategory = (cat: Category) => {
    setCategoryToDelete(cat);
    setCategoryDeleteStep(1);
  };

  const handleConfirmDeleteCategory = () => {
    if (!categoryToDelete) return;
    onDeleteCategory(categoryToDelete.id);
    setCategoryToDelete(null);
    setCategoryDeleteStep(1);
  };

  const handleStartDeleteProduct = (prod: Product) => {
    setProductToDelete(prod);
    setProductDeleteStep(1);
  };

  const handleConfirmDeleteProduct = () => {
    if (!productToDelete) return;
    onDeleteProduct(productToDelete.id);
    setProductToDelete(null);
    setProductDeleteStep(1);
  };

  // Copy share link
  const handleCopyMenuLink = () => {
    navigator.clipboard.writeText(shareStoreUrl);
    setCopiedClientLink(true);
    setTimeout(() => setCopiedClientLink(false), 2500);
  };

  // WhatsApp Customer
  const openWhatsAppCustomer = (order: Order) => {
    const cleanPhone = normalizeWhatsAppPhone(order.customer.phone);
    const orderNum = formatOrderDisplayId(order.displayId);
    let msg = `Olá ${order.customer.name}! Aqui é da ${settings.storeName}.\n`;
    if (order.status === 'recebido') {
      msg += `Recebemos seu pedido ${orderNum} com sucesso e já está sendo preparado!`;
    } else if (order.status === 'em_producao') {
      msg += `Seu pedido ${orderNum} está em produção na nossa cozinha!`;
    } else if (order.status === 'em_rota') {
      msg += `Seu pedido ${orderNum} acabou de sair em rota de entrega!`;
    } else {
      msg += `Seu pedido ${orderNum} foi finalizado. Agradecemos a preferência!`;
    }
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Salvar taxa de entrega de bairro (mantendo estado e cidade, limpando apenas o bairro)
  const handleSaveDeliveryNeighborhood = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryState.trim() || !deliveryCity.trim() || !deliveryNeighborhood.trim()) {
      return;
    }

    const feeNum = parseFloat(deliveryFeeValue.replace(',', '.')) || 0;
    const existingList = localSettings.deliveryNeighborhoods || [];
    const normalizedBairro = deliveryNeighborhood.trim();
    const normalizedCidade = deliveryCity.trim();
    const normalizedEstado = deliveryState.trim().toUpperCase();

    const existingIndex = existingList.findIndex(
      (n) =>
        n.neighborhood.toLowerCase().trim() === normalizedBairro.toLowerCase() &&
        n.city.toLowerCase().trim() === normalizedCidade.toLowerCase()
    );

    let updatedList: NeighborhoodDeliveryFee[];
    if (existingIndex >= 0) {
      updatedList = existingList.map((item, idx) =>
        idx === existingIndex
          ? {
              ...item,
              state: normalizedEstado,
              city: normalizedCidade,
              neighborhood: normalizedBairro,
              fee: feeNum,
              estimatedTime: deliveryEstimatedTime.trim() || undefined,
            }
          : item
      );
    } else {
      const newEntry: NeighborhoodDeliveryFee = {
        id: `taxa-${Date.now()}`,
        state: normalizedEstado,
        city: normalizedCidade,
        neighborhood: normalizedBairro,
        fee: feeNum,
        estimatedTime: deliveryEstimatedTime.trim() || undefined,
      };
      updatedList = [newEntry, ...existingList];
    }

    const newSettings: StoreSettings = {
      ...localSettingsRef.current,
      deliveryNeighborhoods: updatedList,
    };

    localSettingsRef.current = newSettings;
    isSettingsDirtyRef.current = false;
    lastSettingsSnapshotRef.current = JSON.stringify(newSettings);
    setLocalSettings(newSettings);
    onSaveSettings(newSettings);

    // Conforme pedido expresso do CEO:
    // "após ter colocado a cidade e o bairro, eles permanecem, o que muda é somente o bairro - após salvar."
    // O estado e a cidade permanecem preenchidos, limpa apenas o bairro e dá foco imediato nele!
    setDeliveryNeighborhood('');
    setDeliverySuccessMsg(`Taxa para o bairro "${normalizedBairro}" cadastrada com sucesso!`);
    setTimeout(() => setDeliverySuccessMsg(''), 3500);

    setTimeout(() => {
      neighborhoodInputRef.current?.focus();
    }, 100);
  };

  // Exclusão de taxa de bairro com confirmação de duas etapas
  const handleConfirmDeleteNeighborhood = () => {
    if (!neighborhoodToDelete) return;

    const updatedList = (localSettingsRef.current.deliveryNeighborhoods || []).filter(
      (n) => n.id !== neighborhoodToDelete.id
    );

    const newSettings: StoreSettings = {
      ...localSettingsRef.current,
      deliveryNeighborhoods: updatedList,
    };

    localSettingsRef.current = newSettings;
    isSettingsDirtyRef.current = false;
    lastSettingsSnapshotRef.current = JSON.stringify(newSettings);
    setLocalSettings(newSettings);
    onSaveSettings(newSettings);
    setNeighborhoodToDelete(null);
    setNeighborhoodDeleteStep(1);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-white animate-in fade-in duration-200">
      <div
        className="bg-white w-full h-full flex overflow-hidden relative shadow-none border-0 rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile backdrop for left sidebar */}
        {isMobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-slate-950/60 z-30 md:hidden animate-in fade-in"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* BARRA NO LADO SUPERIOR ESQUERDO: TODAS AS OPÇÕES DO CEO ORGANIZADAS */}
        <aside
          className={`fixed md:static inset-y-0 left-0 z-40 md:z-auto w-72 sm:w-80 bg-white border-r border-amber-200 flex flex-col shrink-0 transition-transform duration-200 shadow-xl md:shadow-none ${
            isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}
        >
          {/* Top of Sidebar: Store Branding & CEO Badge */}
          <div className="bg-amber-400 p-4 sm:p-5 flex items-center justify-between text-slate-950 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center font-black shadow-sm overflow-hidden shrink-0">
                {settings.logoBase64 ? (
                  <img src={settings.logoBase64} alt="Logo" className="w-full h-full object-cover" />
                ) : (
                  <Store className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-950 text-amber-300 inline-block">
                    Painel do CEO
                  </span>
                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-white/90 text-slate-950 inline-block shadow-2xs">
                    {currentUserCode}
                  </span>
                </div>
                <h3 className="text-sm font-black text-slate-950 truncate leading-tight">
                  {settings.storeName}
                </h3>
              </div>
            </div>
          </div>

          {/* Section Title */}
          <div className="px-4 py-2.5 bg-amber-50/80 border-b border-amber-200/80 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-amber-950">
            <span>Barra de Opções do CEO</span>
            <span className="text-[10px] text-amber-800 font-bold font-mono">
              {orderCounts.active} ativos
            </span>
          </div>

          {/* Nav List */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-[#FFFDF7]">
            {currentSession?.planStatus === 'bloqueado' && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-900 font-bold mb-2 space-y-1">
                <div className="flex items-center gap-1.5 font-black text-red-700">
                  <ShieldAlert className="w-4 h-4" />
                  <span>ACESSO BLOQUEADO</span>
                </div>
                <p className="text-[10px] leading-tight text-red-800 font-medium">
                  Acesse a aba "Status da Conta" para regularizar e liberar todas as funções.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleNavigateTab('orders')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-500/50'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'text-slate-400 opacity-60 hover:bg-red-50/50 hover:text-red-800'
                  : 'text-slate-700 hover:bg-amber-100/70 hover:text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <LayoutDashboard className="w-4 h-4 stroke-[2.4]" />
                <span>Pedidos</span>
              </div>
              {currentSession?.planStatus === 'bloqueado' ? (
                <Lock className="w-3.5 h-3.5 text-red-500" />
              ) : orderCounts.active > 0 ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${
                    activeTab === 'orders' ? 'bg-slate-950 text-amber-300' : 'bg-amber-200 text-amber-950'
                  }`}
                >
                  {orderCounts.active}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateTab('finance')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'finance'
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-500/50'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'text-slate-400 opacity-60 hover:bg-red-50/50 hover:text-red-800'
                  : 'text-slate-700 hover:bg-amber-100/70 hover:text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <DollarSign className="w-4 h-4 stroke-[2.4]" />
                <span>Financeiro</span>
              </div>
              {currentSession?.planStatus === 'bloqueado' ? (
                <Lock className="w-3.5 h-3.5 text-red-500" />
              ) : (
                <span className="text-[10px] text-slate-500 font-bold font-mono">
                  {formatCurrency(financialStats.totalRevenue)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateTab('products')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-500/50'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'text-slate-400 opacity-60 hover:bg-red-50/50 hover:text-red-800'
                  : 'text-slate-700 hover:bg-amber-100/70 hover:text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Utensils className="w-4 h-4 stroke-[2.4]" />
                <span>Cardápio</span>
              </div>
              {currentSession?.planStatus === 'bloqueado' ? (
                <Lock className="w-3.5 h-3.5 text-red-500" />
              ) : (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${
                    activeTab === 'products' ? 'bg-slate-950 text-amber-300' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {products.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateTab('settings')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-500/50'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'text-slate-400 opacity-60 hover:bg-red-50/50 hover:text-red-800'
                  : 'text-slate-700 hover:bg-amber-100/70 hover:text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Settings className="w-4 h-4 stroke-[2.4]" />
                <span>Configurações</span>
              </div>
              {currentSession?.planStatus === 'bloqueado' ? (
                <Lock className="w-3.5 h-3.5 text-red-500" />
              ) : (
                <span className={`w-2.5 h-2.5 rounded-full ${settings.isOpen ? 'bg-emerald-500' : 'bg-red-500'}`} />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateTab('share')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'share'
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-500/50'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'text-slate-400 opacity-60 hover:bg-red-50/50 hover:text-red-800'
                  : 'text-slate-700 hover:bg-amber-100/70 hover:text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Share2 className="w-4 h-4 stroke-[2.4]" />
                <span>Compartilhar Link da Loja</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  activeTab === 'share' ? 'bg-slate-950 text-amber-300' : 'bg-amber-200 text-amber-950'
                }`}
              >
                Clientes
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateTab('status')}
              className={`w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'status'
                  ? 'bg-slate-950 text-white shadow-md ring-2 ring-amber-400/60'
                  : currentSession?.planStatus === 'bloqueado'
                  ? 'bg-red-100 text-red-950 shadow-sm border border-red-300 animate-pulse'
                  : daysUntilExpiry <= 5 && currentSession?.planTier !== 'vitalicio'
                  ? 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'
                  : 'bg-emerald-50/90 text-emerald-950 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`w-4 h-4 stroke-[2.5] ${
                    activeTab === 'status'
                      ? 'text-amber-400'
                      : currentSession?.planStatus === 'bloqueado'
                      ? 'text-red-700'
                      : daysUntilExpiry <= 5 && currentSession?.planTier !== 'vitalicio'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                />
                <span>Status da Conta</span>
              </div>
              {currentSession?.planStatus === 'bloqueado' ? (
                <span className="text-[10px] uppercase font-black text-red-800 bg-red-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Bloqueado
                </span>
              ) : currentSession?.planTier === 'vitalicio' ? (
                <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                  Vitalício
                </span>
              ) : daysUntilExpiry <= 0 ? (
                <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-red-600 text-white">
                  Vencido
                </span>
              ) : (
                <span
                  className={`text-[10px] font-mono tabular-nums font-black px-2 py-0.5 rounded-full ${
                    activeTab === 'status'
                      ? 'bg-amber-400 text-slate-950'
                      : daysUntilExpiry <= 5
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {daysUntilExpiry} {daysUntilExpiry === 1 ? 'dia' : 'dias'}
                </span>
              )}
            </button>

            {/* Botão de Tutorial no Menu Lateral */}
            <button
              type="button"
              onClick={() => setShowTutorialModal(true)}
              className="w-full flex items-center justify-between p-3 rounded-2xl text-xs font-black text-slate-700 hover:bg-amber-100/70 hover:text-slate-950 transition-all cursor-pointer bg-amber-50/80 border border-amber-200 mt-1"
            >
              <div className="flex items-center gap-2.5">
                <HelpCircle className="w-4 h-4 text-amber-600 stroke-[2.4]" />
                <span>Guia / Tutorial Básico</span>
              </div>
              <span className="text-[10px] font-bold text-amber-800 bg-amber-200/80 px-1.5 py-0.5 rounded">
                Ajuda
              </span>
            </button>
          </nav>

          {/* Bottom Actions of Left Sidebar */}
          <div className="p-3 bg-white border-t border-amber-200 space-y-2 shrink-0">
            <div className="flex items-center justify-between px-2 py-1.5 bg-amber-50 rounded-xl text-xs font-bold text-slate-700">
              <span className="flex items-center gap-1.5">
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Alerta Sonoro</span>
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`text-[10px] font-black px-2 py-0.5 rounded cursor-pointer ${
                  soundEnabled ? 'bg-amber-400 text-slate-950' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {soundEnabled ? 'LIGADO' : 'MUDO'}
              </button>
            </div>

            {/* Notificações Push (Tela Desligada) */}
            <div className="p-2.5 bg-amber-50/90 border border-amber-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
                <span className="flex items-center gap-1.5 min-w-0">
                  {ceoPushActive ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate">Push (Tela Desligada)</span>
                </span>
                <button
                  type="button"
                  disabled={ceoPushLoading}
                  onClick={handleToggleCeoPush}
                  className={`text-[10px] font-black px-2 py-0.5 rounded cursor-pointer shrink-0 transition-colors ${
                    ceoPushActive
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-500'
                  }`}
                >
                  {ceoPushLoading ? '...' : ceoPushActive ? 'ATIVO' : 'ATIVAR'}
                </button>
              </div>
              {ceoPushActive && (
                <button
                  type="button"
                  disabled={ceoPushLoading}
                  onClick={handleTestCeoPush}
                  className="w-full flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-bold cursor-pointer transition-colors"
                >
                  <Send className="w-3 h-3" />
                  <span>Testar Push (5s)</span>
                </button>
              )}
              {ceoPushFeedback && (
                <p className="text-[10px] leading-snug text-slate-700 font-semibold">
                  {ceoPushFeedback}
                </p>
              )}
              <div className="pt-0.5 flex justify-center">
                <PWAInstallButton compact label="Instalar Painel no Celular" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsMobileSidebarOpen(false);
                onSwitchToClientView();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs transition-colors cursor-pointer"
            >
              <span>Ver Cardápio do Cliente</span>
            </button>

            {/* Sair da Conta do CEO com confirmação de duas etapas */}
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmationStep(1);
                  setIsLogoutModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs transition-colors cursor-pointer border border-red-200 mt-2"
                title="Sair da Conta do CEO (Confirmação em duas etapas)"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair da Conta</span>
              </button>
            )}
          </div>
        </aside>

        {/* LADO DIREITO: CONTEÚDO PRINCIPAL ORGANIZADO */}
        <div className="w-full flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-slate-50/50">
          {/* Barra Superior de Acesso Direto do Administrador Geral */}
          {isSuperAdminViewing && onReturnToSuperAdmin && (
            <div className="bg-slate-950 text-white px-4 py-2.5 border-b border-amber-400/50 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                  <Crown className="w-4 h-4 stroke-[2.5]" />
                </span>
                <div className="min-w-0 text-xs">
                  <span className="font-black text-amber-400 uppercase tracking-wider text-[10px] block leading-tight">
                    Acesso Direto • Administrador Geral
                  </span>
                  <span className="text-slate-200 font-semibold truncate block">
                    Conectado à loja <strong>{currentSession?.storeName}</strong> (@{currentSession?.username})
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onReturnToSuperAdmin}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
              >
                <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Voltar ao Admin Geral</span>
              </button>
            </div>
          )}

          {/* Faixa Superior Organizada de Status da Conta e Dias Restantes */}
          {currentSession &&
            currentSession.role !== 'super_admin' && (
              currentSession.planStatus === 'bloqueado' || (currentSession.planTier !== 'vitalicio' && daysUntilExpiry <= 5) ? (
                <div className={`px-4 py-2.5 font-bold text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3 shadow-xs shrink-0 animate-in fade-in ${
                  currentSession.planStatus === 'bloqueado' || daysUntilExpiry <= 0
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-400 text-slate-950'
                }`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4 stroke-[2.4]" />
                    </div>
                    <div className="min-w-0">
                      <span className="block truncate">
                        {currentSession.planStatus === 'bloqueado' ? (
                          <><strong>Conta Bloqueada</strong> • ID <span className="font-mono font-black">{currentUserCode}</span></>
                        ) : daysUntilExpiry <= 0 ? (
                          <><strong>{currentSession.planName || 'Assinatura'}:</strong> Período expirado! ID <span className="font-mono font-black">{currentUserCode}</span></>
                        ) : (
                          <>
                            <strong>{currentSession.planName || 'Teste Grátis'}:</strong> Restam{' '}
                            <strong className="font-mono tabular-nums underline">{daysUntilExpiry} {daysUntilExpiry === 1 ? 'dia' : 'dias'}</strong> para expirar
                            {currentSession.expiresAt ? ` (vence em ${new Date(currentSession.expiresAt).toLocaleDateString('pt-BR')})` : ''}
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('status')}
                    className="px-3.5 py-1.5 bg-slate-950 text-white font-black text-xs rounded-xl shrink-0 cursor-pointer shadow-xs hover:bg-slate-800 flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Status da Conta</span>
                  </button>
                </div>
              ) : (
                <div className="bg-slate-950 text-white px-4 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 text-xs min-w-0 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono font-black text-[10px] shrink-0">
                      ID: {currentUserCode}
                    </span>
                    <span className="text-slate-300 font-semibold truncate">
                      {currentSession.planTier === 'vitalicio' ? (
                        <>Plano <strong className="text-amber-300">Vitalício</strong> • Sem data de expiração</>
                      ) : (
                        <>
                          Plano <strong className="text-white">{currentSession.planName || 'Ativo'}</strong> •{' '}
                          <strong className="text-emerald-400 font-mono tabular-nums">
                            Restam {daysUntilExpiry} {daysUntilExpiry === 1 ? 'dia' : 'dias'}
                          </strong>
                          {currentSession.expiresAt ? ` (Vence em ${new Date(currentSession.expiresAt).toLocaleDateString('pt-BR')})` : ''}
                        </>
                      )}
                    </span>
                  </div>
                  {activeTab !== 'status' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('status')}
                      className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 font-black text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Status da Conta</span>
                    </button>
                  )}
                </div>
              )
            )}
          {/* Top Bar of Active Tab */}
          <div className="bg-white border-b border-amber-200 px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {/* Botão no canto superior esquerdo para abrir a barra de opções do CEO no celular */}
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                className="md:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shadow-xs cursor-pointer shrink-0"
                title="Abrir barra no lado superior esquerdo com opções do CEO"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Opções do CEO</span>
              </button>

              <h2 className="text-sm sm:text-base font-black text-slate-950 truncate flex items-center gap-2">
                {activeTab === 'orders' && (
                  <>
                    <LayoutDashboard className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">Painel de Pedidos em Tempo Real</span>
                  </>
                )}
                {activeTab === 'finance' && (
                  <>
                    <DollarSign className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">Painel Financeiro & Entradas</span>
                  </>
                )}
                {activeTab === 'products' && (
                  <>
                    <Utensils className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">Gerenciar Produtos ({products.length})</span>
                  </>
                )}
                {activeTab === 'delivery' && (
                  <>
                    <Bike className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">
                      Taxas de Entrega por Bairro ({(localSettings.deliveryNeighborhoods || []).length})
                    </span>
                  </>
                )}
                {activeTab === 'settings' && (
                  <>
                    <Settings className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">Configurações da Loja</span>
                  </>
                )}
                {activeTab === 'share' && (
                  <>
                    <Share2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">Compartilhar Cardápio</span>
                  </>
                )}
                {activeTab === 'status' && (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">Status da Conta</span>
                  </>
                )}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleNavigateTab('share')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs transition-all shadow-2xs cursor-pointer active:scale-95"
                title="Compartilhar Link da Loja com os Clientes"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-700 stroke-[2.2]" />
                <span className="hidden sm:inline">Compartilhar Link</span>
              </button>

              <button
                type="button"
                onClick={onSwitchToClientView}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs transition-all shadow-xs cursor-pointer active:scale-95"
                title="Visualizar Cardápio do Cliente"
              >
                <ForkKnifeIcon className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>Ver Cardápio</span>
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoutConfirmationStep(1);
                    setIsLogoutModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-xs transition-all shadow-2xs cursor-pointer active:scale-95"
                  title="Sair da Conta do CEO (Confirmação em duas etapas)"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sair da Conta</span>
                </button>
              )}
            </div>
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
          {/* TAB 1: PAINEL DE PEDIDOS SEPARADOS POR DATA */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              {/* Banner de Notificação Push em 2º Plano para o CEO */}
              <div
                className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  ceoPushActive
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      ceoPushActive ? 'bg-emerald-600 text-white' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {ceoPushActive ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-black">
                      {ceoPushActive
                        ? 'Alertas Push em 2º Plano Ativos'
                        : 'Receba novos pedidos mesmo com a tela do celular desligada'}
                    </p>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {ceoPushFeedback ||
                        (ceoPushActive
                          ? 'Você receberá notificações no celular a cada novo pedido, mesmo fora do aplicativo.'
                          : 'Ative as notificações push neste dispositivo para ser avisado instantaneamente.')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <PWAInstallButton compact label="Instalar App" />
                  {ceoPushActive && (
                    <button
                      type="button"
                      disabled={ceoPushLoading}
                      onClick={handleTestCeoPush}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold text-xs cursor-pointer flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Testar (5s)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={ceoPushLoading}
                    onClick={handleToggleCeoPush}
                    className={`px-3.5 py-1.5 rounded-xl font-black text-xs cursor-pointer transition-colors ${
                      ceoPushActive
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-amber-400 hover:bg-amber-500 text-slate-950 shadow-xs'
                    }`}
                  >
                    {ceoPushLoading ? 'Aguarde...' : ceoPushActive ? 'Push Ativo ✓' : 'Ativar Notificações'}
                  </button>
                </div>
              </div>

              {/* Search Bar for Orders */}
              <div className="bg-white p-3.5 rounded-2xl border border-amber-300 shadow-2xs space-y-2">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-amber-600 absolute left-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={orderSearchQuery}
                    onChange={(e) => setOrderSearchQuery(e.target.value)}
                    placeholder="Buscar pedido por número (ex: 63126), nome do cliente, WhatsApp ou item..."
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-500 focus:bg-white transition-all"
                  />
                  {orderSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setOrderSearchQuery('')}
                      className="absolute right-3 p-1 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                      title="Limpar busca"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {orderSearchQuery && (
                  <div className="flex items-center justify-between text-xs text-amber-900 font-bold px-1">
                    <span>
                      Resultados para "{orderSearchQuery}": {totalMatchingOrders} {totalMatchingOrders === 1 ? 'pedido encontrado' : 'pedidos encontrados'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOrderSearchQuery('')}
                      className="text-xs text-amber-700 underline font-extrabold cursor-pointer hover:text-amber-900"
                    >
                      Limpar filtro
                    </button>
                  </div>
                )}
              </div>

              {/* Filter Tabs by Status */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-amber-100/60 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOrderFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === 'all'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    Ativos ({orderCounts.active})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFilter('recebido')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === 'recebido'
                        ? 'bg-amber-400 text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    Recebido ({orderCounts.recebido})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFilter('em_producao')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === 'em_producao'
                        ? 'bg-blue-400 text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    Em Produção ({orderCounts.em_producao})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFilter('em_rota')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === 'em_rota'
                        ? 'bg-purple-400 text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    Em Rota ({orderCounts.em_rota})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFilter('finalizado')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === 'finalizado'
                        ? 'bg-emerald-400 text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    Finalizados ({orderCounts.finalizado})
                  </button>
                </div>

                <div className="text-xs text-slate-500 font-medium">
                  {orderCounts.active} ativos • {orderCounts.finalizado} finalizados
                </div>
              </div>

              {orderActionFeedback && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-bold shadow-2xs animate-in fade-in">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{orderActionFeedback}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderFilter('finalizado');
                      setOrderActionFeedback(null);
                    }}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] cursor-pointer transition-colors"
                  >
                    Ver Finalizados ({orderCounts.finalizado})
                  </button>
                </div>
              )}

              {/* Grouped by Date List */}
              {orders.length === 0 ? (
                <div className="bg-white rounded-3xl border border-amber-200 p-12 text-center">
                  <PackageCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <h3 className="font-bold text-slate-800 text-base mb-1">Nenhum pedido no sistema</h3>
                  <p className="text-xs text-slate-400">
                    Os pedidos realizados pelos clientes aparecerão aqui organizados por dia.
                  </p>
                </div>
              ) : totalMatchingOrders === 0 ? (
                <div className="bg-white rounded-3xl border border-amber-200 p-10 text-center space-y-3">
                  <PackageCheck className="w-11 h-11 text-emerald-500 mx-auto" />
                  <h3 className="font-black text-slate-900 text-base">
                    {orderFilter === 'all' && orderCounts.finalizado > 0 && !orderSearchQuery.trim()
                      ? 'Todos os pedidos atuais foram finalizados'
                      : 'Nenhum pedido encontrado nesta categoria'}
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {orderFilter === 'all' && orderCounts.finalizado > 0 && !orderSearchQuery.trim()
                      ? `Você possui ${orderCounts.finalizado} ${orderCounts.finalizado === 1 ? 'pedido arquivado' : 'pedidos arquivados'} na categoria Finalizados.`
                      : 'Altere o filtro acima ou limpe a busca para visualizar outros pedidos.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {orderFilter === 'all' && orderCounts.finalizado > 0 && (
                      <button
                        type="button"
                        onClick={() => setOrderFilter('finalizado')}
                        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs cursor-pointer transition-colors"
                      >
                        Ver Finalizados ({orderCounts.finalizado})
                      </button>
                    )}
                    {orderFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setOrderFilter('all')}
                        className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer transition-colors"
                      >
                        Ver Pedidos Ativos ({orderCounts.active})
                      </button>
                    )}
                    {orderSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setOrderSearchQuery('')}
                        className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
                      >
                        Limpar Busca
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-8">
                  {groupedOrdersByDate.map(([dateKey, dateOrders]) => {
                    const filtered = dateOrders.filter((o) => {
                      const matchesStatus = orderFilter === 'all' ? o.status !== 'finalizado' : o.status === orderFilter;
                      if (!matchesStatus) return false;
                      if (!orderSearchQuery.trim()) return true;

                      const query = orderSearchQuery.toLowerCase().trim();
                      const cleanDigits = query.replace(/\D/g, '');

                      const matchesId =
                        o.displayId.toLowerCase().includes(query) ||
                        (cleanDigits.length > 0 && o.displayId.replace(/\D/g, '').includes(cleanDigits));
                      const matchesCustomer =
                        o.customer.name.toLowerCase().includes(query) ||
                        o.customer.phone.replace(/\D/g, '').includes(cleanDigits || query);
                      const matchesTable = o.customer.tableNumber?.toLowerCase().includes(query) || false;
                      const matchesAddress =
                        o.customer.address
                          ? o.customer.address.street.toLowerCase().includes(query) ||
                            o.customer.address.neighborhood.toLowerCase().includes(query) ||
                            o.customer.address.city.toLowerCase().includes(query)
                          : false;
                      const matchesItems = o.items.some((it) =>
                        it.product.name.toLowerCase().includes(query)
                      );

                      return matchesId || matchesCustomer || matchesTable || matchesAddress || matchesItems;
                    });
                    if (filtered.length === 0) return null;

                    const dateSubtotal = filtered.reduce((acc, o) => acc + o.total, 0);

                    return (
                      <div key={dateKey} className="space-y-3">
                        {/* Date Divider Header */}
                        <div className="flex items-center justify-between pb-2 border-b-2 border-amber-300">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-amber-600" />
                            <h3 className="font-black text-slate-950 text-sm uppercase tracking-wide">
                              Data: {formatDateHeader(dateKey)}
                            </h3>
                            <span className="text-xs font-bold text-slate-500 bg-amber-100/70 px-2 py-0.5 rounded-md">
                              {filtered.length} {filtered.length === 1 ? 'pedido' : 'pedidos'}
                            </span>
                          </div>
                          <span className="text-xs font-black font-mono text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-amber-200 shadow-2xs">
                            Total do Dia: {formatCurrency(dateSubtotal)}
                          </span>
                        </div>

                        {/* Orders of this Date */}
                        <div className="space-y-3.5">
                          {filtered.map((order) => (
                            <div
                              key={order.id}
                              className="bg-white rounded-3xl border border-amber-200 p-5 shadow-xs hover:border-amber-400 transition-all"
                            >
                              {/* Top Bar of Order Card */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                  <span className="font-mono text-base font-black text-slate-950">
                                    {formatOrderDisplayId(order.displayId)}
                                  </span>
                                  <span className="text-xs text-slate-400">
                                    {formatDateTime(order.createdAt)}
                                  </span>
                                  <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md capitalize">
                                    {order.customer.deliveryType}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2">
                                  {/* Status Badge */}
                                  <span
                                    className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider ${
                                      order.status === 'recebido'
                                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                        : order.status === 'em_producao'
                                        ? 'bg-blue-100 text-blue-900 border border-blue-300'
                                        : order.status === 'em_rota'
                                        ? 'bg-purple-100 text-purple-900 border border-purple-300'
                                        : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                    }`}
                                  >
                                    ● {order.customer.deliveryType === 'mesa'
                                      ? order.status === 'recebido'
                                        ? 'Na Cozinha'
                                        : order.status === 'em_producao'
                                        ? 'Em Preparo'
                                        : order.status === 'em_rota'
                                        ? `Saindo p/ Mesa ${order.customer.tableNumber || ''}`
                                        : 'Servido na Mesa'
                                      : order.customer.deliveryType === 'retirada'
                                      ? order.status === 'recebido'
                                        ? 'Recebido'
                                        : order.status === 'em_producao'
                                        ? 'Em Produção'
                                        : order.status === 'em_rota'
                                        ? 'Pronto no Balcão'
                                        : 'Retirado'
                                      : order.status === 'recebido'
                                      ? 'Recebido'
                                      : order.status === 'em_producao'
                                      ? 'Em Produção'
                                      : order.status === 'em_rota'
                                      ? 'Em Rota'
                                      : 'Finalizado'}
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => setPrintOrder(order)}
                                    className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                                    title="Imprimir Comanda"
                                  >
                                    <Printer className="w-4 h-4" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openWhatsAppCustomer(order)}
                                    className="p-2 rounded-xl text-emerald-600 hover:bg-emerald-50 transition-colors"
                                    title="WhatsApp do Cliente"
                                  >
                                    <MessageCircle className="w-4 h-4 fill-emerald-500 text-emerald-500" />
                                  </button>

                                  {/* DELETE ORDER BUTTON (TRIGGERS 2-STEP CONFIRMATION) */}
                                  <button
                                    type="button"
                                    onClick={() => handleStartDeleteOrder(order)}
                                    className="p-2 rounded-xl text-red-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                                    title="Excluir Pedido (2 Etapas)"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Customer info & Comanda items */}
                              <div className="py-3.5 grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="text-xs space-y-1.5 text-slate-600 bg-amber-50/40 p-3 rounded-2xl border border-amber-100">
                                  <p>
                                    <span className="font-bold text-slate-900">Cliente:</span>{' '}
                                    {order.customer.name} • {order.customer.phone}
                                  </p>
                                  <p>
                                    <span className="font-bold text-slate-900">Destino:</span>{' '}
                                    {order.customer.deliveryType === 'delivery' && order.customer.address
                                      ? `${order.customer.address.street}, ${order.customer.address.number} - ${order.customer.address.neighborhood}`
                                      : order.customer.deliveryType === 'mesa'
                                      ? `Mesa: ${order.customer.tableNumber || 'Salão'}`
                                      : 'Retirada no Balcão'}
                                  </p>
                                  <p>
                                    <span className="font-bold text-slate-900">Pagamento:</span>{' '}
                                    <span className="capitalize">{order.customer.paymentMethod.replace('_', ' ')}</span>
                                  </p>

                                  {order.customer.paymentMethod === 'dinheiro' && order.customer.cashGiven && (
                                    <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900 font-bold border border-emerald-200 mt-1">
                                      Dinheiro entregue: {formatCurrency(order.customer.cashGiven)} | Troco: {formatCurrency(order.customer.changeToReturn || 0)}
                                    </div>
                                  )}
                                </div>

                                {/* Items breakdown with complements & promo */}
                                <div className="text-xs space-y-1">
                                  <span className="font-black text-slate-800 uppercase tracking-wide block mb-1">
                                    Itens na Comanda:
                                  </span>
                                  {order.items.map((item, idx) => (
                                    <div key={idx} className="py-1 border-b border-slate-50 last:border-0">
                                      <div className="flex justify-between items-start">
                                        <div>
                                          <span className="font-bold font-mono text-amber-700 mr-1.5">
                                            {item.quantity}x
                                          </span>
                                          <span className="text-slate-900 font-semibold">{item.product.name}</span>
                                        </div>
                                        <span className="font-mono tabular-nums text-slate-800 font-bold">
                                          {formatCurrency(item.totalPrice)}
                                        </span>
                                      </div>

                                      {/* Complements listed */}
                                      {item.selectedComplements && item.selectedComplements.length > 0 && (
                                        <div className="text-[11px] text-slate-500 ml-5">
                                          + {item.selectedComplements.map((c) => c.name).join(', ')}
                                        </div>
                                      )}

                                      {/* Promo note */}
                                      {item.appliedPromotion && (
                                        <div className="text-[10px] text-amber-800 font-bold ml-5">
                                          * Promoção aplicada ({item.appliedPromotion.promoQuantity} un)
                                        </div>
                                      )}

                                      {item.notes && (
                                        <div className="text-[11px] text-slate-400 italic ml-5">
                                          Obs: {item.notes}
                                        </div>
                                      )}
                                    </div>
                                  ))}

                                  <div className="pt-2 border-t border-slate-100 flex justify-between font-black text-slate-950 text-sm">
                                    <span>Total:</span>
                                    <span className="font-mono text-base">{formatCurrency(order.total)}</span>
                                  </div>
                                </div>
                              </div>

                              {/* CEO Status Definitive Control */}
                              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-black uppercase text-slate-700">
                                  Definir Status da Análise:
                                </span>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onUpdateOrderStatus(order.id, 'recebido')}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                                      order.status === 'recebido'
                                        ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-300'
                                        : 'bg-slate-100 text-slate-600 hover:bg-amber-100'
                                    }`}
                                  >
                                    {order.customer.deliveryType === 'mesa' ? '1. Na Cozinha' : '1. Recebido'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onUpdateOrderStatus(order.id, 'em_producao')}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                                      order.status === 'em_producao'
                                        ? 'bg-blue-400 text-slate-950 ring-2 ring-blue-300'
                                        : 'bg-slate-100 text-slate-600 hover:bg-blue-100'
                                    }`}
                                  >
                                    {order.customer.deliveryType === 'mesa' ? '2. Em Preparo' : '2. Em Produção'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onUpdateOrderStatus(order.id, 'em_rota')}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                                      order.status === 'em_rota'
                                        ? 'bg-purple-400 text-slate-950 ring-2 ring-purple-300'
                                        : 'bg-slate-100 text-slate-600 hover:bg-purple-100'
                                    }`}
                                  >
                                    {order.customer.deliveryType === 'mesa'
                                      ? '3. Saindo p/ Mesa'
                                      : order.customer.deliveryType === 'retirada'
                                      ? '3. Pronto no Balcão'
                                      : '3. Em Rota'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdateOrderStatus(order.id, 'finalizado');
                                      if (orderFilter !== 'finalizado') {
                                        setOrderActionFeedback(
                                          `Pedido ${formatOrderDisplayId(order.displayId)} finalizado e movido para a categoria Finalizados.`
                                        );
                                        setTimeout(() => setOrderActionFeedback(null), 3500);
                                      }
                                    }}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                                      order.status === 'finalizado'
                                        ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-300'
                                        : 'bg-slate-100 text-slate-600 hover:bg-emerald-100'
                                    }`}
                                  >
                                    {order.customer.deliveryType === 'mesa'
                                      ? '4. Servido na Mesa'
                                      : order.customer.deliveryType === 'retirada'
                                      ? '4. Retirado'
                                      : '4. Finalizado'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PAINEL FINANCEIRO (RECEITA DA LOJA COM DATAS DE ENTRADAS) */}
          {activeTab === 'finance' && (
            <div className="space-y-6">
              {/* Top Financial Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-3xl border border-amber-200 shadow-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-black text-slate-400 uppercase tracking-wider">
                      Receita Total Bruta
                    </span>
                    <DollarSign className="w-5 h-5 text-amber-600" />
                  </div>
                  <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono tabular-nums">
                    {formatCurrency(financialStats.totalRevenue)}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">
                    Acumulado de todos os pedidos no sistema
                  </p>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-amber-200 shadow-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-black text-slate-400 uppercase tracking-wider">
                      Ticket Médio
                    </span>
                    <TrendingUp className="w-5 h-5 text-emerald-600" />
                  </div>
                  <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono tabular-nums">
                    {formatCurrency(financialStats.avgTicket)}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">
                    Média de valor por comanda
                  </p>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-amber-200 shadow-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-black text-slate-400 uppercase tracking-wider">
                      Total de Comandas
                    </span>
                    <PackageCheck className="w-5 h-5 text-blue-600" />
                  </div>
                  <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono tabular-nums">
                    {financialStats.totalOrdersCount}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">
                    Pedidos registrados no cardápio
                  </p>
                </div>
              </div>

              {/* Breakdown by Payment Methods */}
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="font-black text-sm text-slate-900 uppercase tracking-wider mb-4">
                  Receita por Forma de Pagamento
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
                    <span className="text-xs font-bold text-amber-950 block">Pix</span>
                    <span className="text-base font-black text-slate-950 font-mono">
                      {formatCurrency(financialStats.paymentBreakdown.pix)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
                    <span className="text-xs font-bold text-amber-950 block">Crédito</span>
                    <span className="text-base font-black text-slate-950 font-mono">
                      {formatCurrency(financialStats.paymentBreakdown.cartao_credito)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
                    <span className="text-xs font-bold text-amber-950 block">Débito</span>
                    <span className="text-base font-black text-slate-950 font-mono">
                      {formatCurrency(financialStats.paymentBreakdown.cartao_debito)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
                    <span className="text-xs font-bold text-amber-950 block">Dinheiro</span>
                    <span className="text-base font-black text-slate-950 font-mono">
                      {formatCurrency(financialStats.paymentBreakdown.dinheiro)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Entries Table by Date */}
              <div className="bg-white rounded-3xl border border-amber-200 p-6 shadow-xs">
                <h3 className="font-black text-sm text-slate-900 uppercase tracking-wider mb-4">
                  Histórico de Entradas por Data (Fluxo de Caixa)
                </h3>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-amber-200 text-slate-400 uppercase font-black tracking-wider">
                        <th className="pb-3">Data de Entrada</th>
                        <th className="pb-3">Quantidade de Pedidos</th>
                        <th className="pb-3">Ticket Médio do Dia</th>
                        <th className="pb-3 text-right">Total Faturado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {financialStats.entriesByDate.map((entry) => (
                        <tr key={entry.dateKey} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-3 font-bold text-slate-900">
                            {formatDateHeader(entry.dateKey)}
                          </td>
                          <td className="py-3 text-slate-700">
                            {entry.dayCount} {entry.dayCount === 1 ? 'pedido' : 'pedidos'}
                          </td>
                          <td className="py-3 font-mono font-semibold text-slate-700">
                            {formatCurrency(entry.dayAvg)}
                          </td>
                          <td className="py-3 font-mono font-black text-slate-950 text-right">
                            {formatCurrency(entry.dayTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: GERENCIAR PRODUTOS (BASE64, PROMOÇÕES, COMPLEMENTOS, SEM TEMPO DE PREPARO) */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black text-slate-900">
                    Catálogo de Produtos do Cardápio
                  </h3>
                  <p className="text-xs text-slate-500">
                    Adicione fotos próprias em Base64, promoções de quantidade e complementos.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAddProduct}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs shadow-xs transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>+ Novo Produto</span>
                </button>
              </div>

              {/* GERENCIAMENTO DE CATEGORIAS (ADICIONAR E EXCLUIR PELO CEO) */}
              <div className="bg-amber-50/70 border border-amber-300 rounded-3xl p-5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="font-black text-sm text-slate-950 uppercase tracking-wide">
                      Categorias do Cardápio (Gerenciamento do CEO)
                    </h4>
                    <p className="text-xs text-slate-500">
                      O CEO pode adicionar e excluir categorias livremente. As mudanças atualizam o cardápio do cliente na hora.
                    </p>
                  </div>

                  {/* Formulário para adicionar nova categoria */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Nova categoria (ex: Sobremesas)"
                      className="text-xs p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 bg-white outline-none min-w-[200px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newCategoryName.trim()) {
                          onAddCategory(newCategoryName.trim());
                          setNewCategoryName('');
                        }
                      }}
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs shrink-0 cursor-pointer shadow-xs active:scale-95"
                    >
                      + Adicionar
                    </button>
                  </div>
                </div>

                {/* Lista de categorias existentes */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-200">
                  {[...categories]
                    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                    .map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-800 shadow-2xs"
                    >
                      <span>{cat.name}</span>
                      {cat.id !== 'todos' && (
                        <button
                          type="button"
                          onClick={() => handleStartDeleteCategory(cat)}
                          className="p-0.5 rounded text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                          title={`Excluir categoria ${cat.name} (2 etapas)`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Product Form Modal (Add / Edit) */}
              {isProductFormOpen && (
                <div className="bg-white rounded-3xl border-2 border-amber-400 p-6 shadow-md animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-4 border-b border-amber-100 mb-4">
                    <h4 className="font-black text-base text-slate-950">
                      {editingProductId ? 'Editar Produto do Cardápio' : 'Novo Produto'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setIsProductFormOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-800"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <form onSubmit={handleSaveProduct} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Nome do Produto *
                        </label>
                        <input
                          type="text"
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="Ex: Açaí Especial 500ml"
                          className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Categoria *
                        </label>
                        <select
                          value={prodCategory}
                          onChange={(e) => setProdCategory(e.target.value)}
                          className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none bg-white"
                        >
                          {[...categories]
                            .filter((c) => c.id !== 'todos')
                            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                            .length > 0 ? (
                            [...categories]
                              .filter((c) => c.id !== 'todos')
                              .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                              .map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.name}
                                </option>
                              ))
                          ) : (
                            <option value="todos">Todos os itens</option>
                          )}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Preço Unitário (R$) *
                        </label>
                        <input
                          type="text"
                          required
                          value={prodPrice}
                          onChange={(e) => setProdPrice(e.target.value)}
                          placeholder="Ex: 22.00"
                          className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Disponibilidade
                        </label>
                        <button
                          type="button"
                          onClick={() => setProdAvailable(!prodAvailable)}
                          className={`w-full p-3 rounded-xl text-xs font-bold border transition-colors flex items-center justify-center gap-2 ${
                            prodAvailable
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-red-50 text-red-800 border-red-300'
                          }`}
                        >
                          <span>{prodAvailable ? 'Ativo no Cardápio' : 'Esgotado / Pausado'}</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Descrição do Produto
                      </label>
                      <textarea
                        value={prodDescription}
                        onChange={(e) => setProdDescription(e.target.value)}
                        placeholder="Ex: Açaí cremoso batido na consistência perfeita..."
                        rows={2}
                        className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none resize-none"
                      />
                    </div>

                    {/* UPLOAD FOTO PRODUTO EM BASE64 OU DEIXAR GARFO E FACA */}
                    <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-black text-slate-900 uppercase tracking-wider">
                          Foto do Produto (Upload pelo CEO ou Garfo e Faca)
                        </label>
                        {prodImageBase64 && !isUploadingProdImage && (
                          <button
                            type="button"
                            onClick={() => {
                              setProdImageBase64('');
                              setProdImageError(null);
                            }}
                            className="text-xs text-red-600 hover:underline font-bold"
                          >
                            Remover foto (usar Garfo e Faca)
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="w-20 h-20 rounded-2xl border border-amber-300 bg-white overflow-hidden shrink-0 flex items-center justify-center relative">
                          {isUploadingProdImage ? (
                            <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
                          ) : prodImageBase64 ? (
                            <img
                              src={prodImageBase64}
                              alt="Preview"
                              onError={() => {
                                setProdImageBase64('');
                                setProdImageError('A imagem selecionada não pôde ser exibida.');
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ForkKnifeIcon className="w-10 h-10 text-amber-500 stroke-[2]" />
                          )}
                        </div>

                        <div className="flex-1">
                          <label
                            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs shadow-2xs transition-colors ${
                              isUploadingProdImage
                                ? 'bg-amber-200 text-slate-600 cursor-wait'
                                : 'bg-amber-400 hover:bg-amber-500 text-slate-950 cursor-pointer'
                            }`}
                          >
                            {isUploadingProdImage ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Upload className="w-4 h-4" />
                            )}
                            <span>
                              {isUploadingProdImage
                                ? 'Otimizando foto...'
                                : 'Enviar Foto do seu Dispositivo'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploadingProdImage}
                              onChange={handleProductImageUpload}
                              className="hidden"
                            />
                          </label>
                          {prodImageError && (
                            <p className="text-[11px] text-red-600 font-bold mt-1.5 leading-snug">
                              {prodImageError}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
                            Se não adicionar foto alguma, o cliente verá a elegante ilustração de um garfo e uma faca com o nome do produto.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* PROMOÇÃO DE QUANTIDADE (OPCIONAL PELO CEO: Ex: 1 por R$5, 2 por R$8) */}
                    <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <Tag className="w-4 h-4 text-amber-600" />
                          <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                            Promoção Especial de Quantidade
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setHasPromo(!hasPromo)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                            hasPromo ? 'bg-amber-400 text-slate-950 border-amber-500' : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          {hasPromo ? 'Promoção Ativada' : 'Sem Promoção'}
                        </button>
                      </div>

                      {hasPromo && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                              Quantidade da Promoção (ex: 2)
                            </label>
                            <input
                              type="number"
                              value={promoQty}
                              onChange={(e) => setPromoQty(e.target.value)}
                              placeholder="2"
                              className="w-full text-sm p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                              Preço Promocional do Combo (R$) (ex: 8.00)
                            </label>
                            <input
                              type="text"
                              value={promoPrice}
                              onChange={(e) => setPromoPrice(e.target.value)}
                              placeholder="Ex: 8.00"
                              className="w-full text-sm p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 outline-none font-mono"
                            />
                          </div>
                          <p className="text-[11px] text-amber-800 font-medium sm:col-span-2">
                            Exemplo: 1 por R$ {prodPrice || '5,00'} e {promoQty || '2'} por R$ {promoPrice || '8,00'}.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* COMPLEMENTOS DO PRODUTO (Ex: Açaí -> Leite condensado) */}
                    <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                          Complementos do Produto (Opcionais)
                        </span>
                        <span className="text-xs text-slate-500 font-semibold">
                          {complementsList.length} adicionados
                        </span>
                      </div>

                      {/* List of current complements */}
                      {complementsList.length > 0 && (
                        <div className="space-y-1.5 mb-3">
                          {complementsList.map((comp) => (
                            <div
                              key={comp.id}
                              className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 text-xs"
                            >
                              <span className="font-bold text-slate-800">{comp.name}</span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-slate-600">
                                  {comp.price > 0 ? `+ ${formatCurrency(comp.price)}` : 'Grátis'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveComplement(comp.id)}
                                  className="text-red-500 hover:text-red-700"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Add new complement row */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-amber-200/80">
                        <input
                          type="text"
                          value={newCompName}
                          onChange={(e) => setNewCompName(e.target.value)}
                          placeholder="Nome do complemento (Ex: Leite condensado)"
                          className="flex-1 text-xs p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 outline-none bg-white"
                        />
                        <input
                          type="text"
                          value={newCompPrice}
                          onChange={(e) => setNewCompPrice(e.target.value)}
                          placeholder="Valor extra (R$) ou 0 para grátis"
                          className="w-full sm:w-40 text-xs p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 outline-none bg-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleAddComplement}
                          className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs"
                        >
                          + Adicionar
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsProductFormOpen(false)}
                        className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={isUploadingProdImage}
                        className={`px-6 py-2.5 rounded-xl text-xs font-black shadow-xs transition-colors ${
                          isUploadingProdImage
                            ? 'bg-amber-200 text-slate-500 cursor-wait'
                            : 'bg-amber-400 hover:bg-amber-500 text-slate-950 cursor-pointer'
                        }`}
                      >
                        {isUploadingProdImage ? 'Processando foto...' : 'Salvar Produto'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Products Table/List */}
              <div className="bg-white rounded-3xl border border-amber-200 overflow-hidden divide-y divide-amber-100 shadow-xs">
                {products.map((prod) => (
                  <div key={prod.id} className="p-4 flex items-center justify-between gap-4 hover:bg-amber-50/30 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-xl bg-amber-50 overflow-hidden shrink-0 border border-amber-200 flex items-center justify-center">
                        {prod.image ? (
                          <img
                            src={prod.image}
                            alt={prod.name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ForkKnifeIcon className="w-7 h-7 text-amber-500 stroke-[2]" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-extrabold text-sm text-slate-900">{prod.name}</h4>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              prod.isAvailable ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {prod.isAvailable ? 'Ativo' : 'Esgotado'}
                          </span>
                          {prod.promotion?.enabled && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                              Promoção Ativa
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate max-w-md">{prod.description}</p>
                        <div className="flex items-center gap-3 text-xs font-mono font-bold text-slate-900 mt-0.5">
                          <span>{formatCurrency(prod.price)}</span>
                          {prod.complements && prod.complements.length > 0 && (
                            <span className="text-[11px] font-sans font-normal text-slate-400">
                              • {prod.complements.length} complementos
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditProduct(prod)}
                        className="p-2 rounded-xl text-slate-600 hover:text-amber-700 hover:bg-amber-100 transition-colors"
                        title="Editar Produto"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartDeleteProduct(prod)}
                        className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Excluir Produto (2 etapas)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: TAXAS DE ENTREGA POR ESTADO, CIDADE E BAIRRO */}
          {activeTab === 'delivery' && (
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Header card */}
              <div className="bg-gradient-to-r from-amber-500 to-amber-400 rounded-3xl p-5 sm:p-6 text-slate-950 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950 text-amber-300 text-[10px] font-black uppercase tracking-wider mb-2">
                    <Bike className="w-3.5 h-3.5" />
                    <span>Logística & Frete</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black font-display tracking-tight text-slate-950">
                    Taxas de Entrega por Bairro
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-amber-950/90 mt-1 max-w-xl">
                    Cadastre a taxa cobrada para cada localidade. O <strong>Estado</strong> e a <strong>Cidade</strong> permanecem salvos no formulário após cada envio, permitindo que você adicione vários bairros da mesma cidade de forma rápida e prática!
                  </p>
                </div>
                <div className="bg-white/90 backdrop-blur-xs px-4 py-3 rounded-2xl border border-amber-300 text-center shrink-0 self-stretch sm:self-auto">
                  <span className="block text-[10px] uppercase font-bold text-slate-600">Bairros Cadastrados</span>
                  <span className="text-2xl font-black text-slate-950 font-mono">
                    {(localSettings.deliveryNeighborhoods || []).length}
                  </span>
                </div>
              </div>

              {/* Feedback banner */}
              {deliverySuccessMsg && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-black flex items-center gap-2.5 shadow-sm animate-in fade-in duration-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>{deliverySuccessMsg}</span>
                </div>
              )}

              {/* Formulário de Adicionar / Atualizar Taxa */}
              <div className="bg-white rounded-3xl border border-amber-200 p-5 sm:p-6 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-amber-600" />
                      <span>Cadastrar Nova Taxa de Bairro</span>
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Preencha o Estado, Cidade e Bairro. Após salvar, o Estado e a Cidade permanecem para o próximo bairro!
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveDeliveryNeighborhood} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    {/* ESTADO */}
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Estado (UF) *
                      </label>
                      <input
                        type="text"
                        maxLength={2}
                        placeholder="Ex: RN, SP"
                        value={deliveryState}
                        onChange={(e) => setDeliveryState(e.target.value.toUpperCase())}
                        required
                        className="w-full text-xs sm:text-sm uppercase font-bold p-3 rounded-xl border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none bg-slate-50/50"
                      />
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Permanece salvo</span>
                    </div>

                    {/* CIDADE */}
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Cidade *
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Natal, São Paulo"
                        value={deliveryCity}
                        onChange={(e) => setDeliveryCity(e.target.value)}
                        required
                        className="w-full text-xs sm:text-sm font-bold p-3 rounded-xl border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none bg-slate-50/50"
                      />
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Permanece salvo</span>
                    </div>

                    {/* BAIRRO - Limpa após salvar */}
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-black text-amber-900 uppercase tracking-wider mb-1 flex items-center justify-between">
                        <span>Bairro *</span>
                        <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.2 rounded">
                          Muda a cada cadastro
                        </span>
                      </label>
                      <input
                        ref={neighborhoodInputRef}
                        type="text"
                        placeholder="Ex: Centro, Ponta Negra..."
                        value={deliveryNeighborhood}
                        onChange={(e) => setDeliveryNeighborhood(e.target.value)}
                        required
                        className="w-full text-xs sm:text-sm font-bold p-3 rounded-xl border-2 border-amber-400 focus:border-amber-600 focus:ring-2 focus:ring-amber-200 outline-none bg-amber-50/20"
                      />
                      <span className="text-[10px] text-slate-500 mt-0.5 block">Limpa após salvar para digitar o próximo</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* VALOR DA TAXA */}
                    <div>
                      <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Valor da Taxa (R$) * (0 para Grátis)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                          R$
                        </span>
                        <input
                          type="number"
                          step="0.50"
                          min="0"
                          placeholder="Ex: 6.50"
                          value={deliveryFeeValue}
                          onChange={(e) => setDeliveryFeeValue(e.target.value)}
                          required
                          className="w-full text-xs sm:text-sm pl-10 pr-3 py-3 rounded-xl border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none font-bold"
                        />
                      </div>
                    </div>

                    {/* TEMPO ESTIMADO */}
                    <div>
                      <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Tempo Estimado de Entrega (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: 30 - 45 min"
                        value={deliveryEstimatedTime}
                        onChange={(e) => setDeliveryEstimatedTime(e.target.value)}
                        className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none"
                      />
                    </div>
                  </div>

                  {/* BOTÃO SALVAR */}
                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="submit"
                      className="w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-95 text-slate-950 font-black text-xs sm:text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                      <span>Salvar Taxa de Entrega</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Lista de Bairros Cadastrados */}
              <div className="bg-white rounded-3xl border border-amber-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-amber-600" />
                      <span>Bairros Cadastrados ({ (localSettings.deliveryNeighborhoods || []).length })</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Taxas ativas aplicadas automaticamente no checkout do cliente
                    </p>
                  </div>

                  {/* Busca */}
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Buscar por bairro ou cidade..."
                      value={deliverySearchQuery}
                      onChange={(e) => setDeliverySearchQuery(e.target.value)}
                      className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                    />
                  </div>
                </div>

                {/* Grid de Cards dos Bairros */}
                {(() => {
                  const list = (localSettings.deliveryNeighborhoods || []).filter((item) => {
                    if (!deliverySearchQuery.trim()) return true;
                    const q = deliverySearchQuery.toLowerCase();
                    return (
                      item.neighborhood.toLowerCase().includes(q) ||
                      item.city.toLowerCase().includes(q) ||
                      item.state.toLowerCase().includes(q)
                    );
                  });

                  if (list.length === 0) {
                    return (
                      <div className="text-center py-10 border border-dashed border-slate-200 rounded-2xl p-4">
                        <Bike className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs font-bold text-slate-600">Nenhum bairro cadastrado com esse filtro.</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">Cadastre bairros no formulário acima para automatizar o frete.</p>
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {list.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-amber-50/40 border border-amber-200/90 hover:border-amber-400 transition-all flex flex-col justify-between gap-3 shadow-2xs group"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950 font-mono">
                                {item.state} • {item.city}
                              </span>
                              <span className="text-sm font-black font-mono text-slate-950">
                                {item.fee > 0 ? formatCurrency(item.fee) : 'Grátis'}
                              </span>
                            </div>

                            <h5 className="text-sm font-black text-slate-900 group-hover:text-amber-900 transition-colors">
                              {item.neighborhood}
                            </h5>

                            {item.estimatedTime && (
                              <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1 font-medium">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>{item.estimatedTime}</span>
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between">
                            <span className="text-[10px] text-slate-500 font-medium">Taxa calculada</span>

                            {/* Botão de Excluir com Confirmação em Duas Etapas */}
                            <button
                              type="button"
                              onClick={() => {
                                setNeighborhoodToDelete(item);
                                setNeighborhoodDeleteStep(1);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 text-xs font-bold transition-colors cursor-pointer"
                              title="Excluir taxa com confirmação em duas etapas"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Excluir</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 5: CONFIGURAÇÕES DA LOJA (LOGO BASE64, INSTAGRAM, MODALIDADES E PAGAMENTOS) */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl bg-white rounded-3xl border border-amber-200 p-6 shadow-xs">
              <h3 className="text-lg font-black text-slate-900 mb-1">Configurações Gerais & Identidade</h3>
              <p className="text-xs text-slate-500 mb-6">
                Personalize a logo da sua loja, Instagram, modalidades de atendimento e formas de pagamento aceitas.
              </p>

              {settingsSavedMessage && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Configurações salvas com sucesso!</span>
                </div>
              )}

              <form onSubmit={handleSaveSettings} className="space-y-5">
                {/* Store Open / Closed Toggle */}
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                  <div>
                    <span className="block font-black text-sm text-slate-950">Status do Estabelecimento</span>
                    <span className="text-xs text-slate-600">
                      {localSettings.isOpen ? 'Aberto para receber novos pedidos' : 'Fechado temporariamente'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => applySettingAndPersist((prev) => ({ ...prev, isOpen: !prev.isOpen }))}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      localSettings.isOpen
                        ? 'bg-emerald-500 text-white shadow-xs'
                        : 'bg-red-500 text-white shadow-xs'
                    }`}
                  >
                    {localSettings.isOpen ? 'LOJA ABERTA' : 'LOJA FECHADA'}
                  </button>
                </div>

                {/* UPLOAD DA LOGO DA LOJA DO CEO (BASE64) */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200">
                  <label className="block text-xs font-black text-slate-900 uppercase tracking-wider mb-2">
                    Logo Oficial da Loja (Upload Base64)
                  </label>
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-full border-2 border-amber-400 bg-white overflow-hidden shrink-0 flex items-center justify-center shadow-xs">
                      {localSettings.logoBase64 ? (
                        <img
                          src={localSettings.logoBase64}
                          alt="Logo da Loja"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ForkKnifeIcon className="w-10 h-10 text-amber-500 stroke-[2]" />
                      )}
                    </div>

                    <div className="flex-1">
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer shadow-2xs">
                        <Upload className="w-4 h-4" />
                        <span>Escolher Arquivo da Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleStoreLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {localSettings.logoBase64 && (
                        <button
                          type="button"
                          onClick={() => applySettingAndPersist((prev) => ({ ...prev, logoBase64: '' }))}
                          className="block text-xs text-red-600 hover:underline font-bold mt-1 cursor-pointer"
                        >
                          Remover logo personalizada
                        </button>
                      )}
                      <p className="text-[11px] text-slate-500 mt-1">
                        Sua logo aparecerá centralizada no topo do cardápio estilo perfil do Instagram!
                      </p>
                    </div>
                  </div>
                </div>

                {/* TIPOGRAFIA & FONTES ELEGANTES DA LOJA */}
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 border border-amber-200">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-600" />
                      <span>Tipografia & Estilo das Letras da Loja</span>
                    </label>
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-200">
                      {ELEGANT_FONTS.find((f) => f.id === (localSettings.fontFamily || 'plus-jakarta'))?.name || 'Plus Jakarta Sans'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mb-3">
                    Escolha o tipo de letra elegante para os títulos da sua loja e produtos no cardápio digital do cliente:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ELEGANT_FONTS.map((font) => {
                      const isSelected = (localSettings.fontFamily || 'plus-jakarta') === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => applySettingAndPersist((prev) => ({ ...prev, fontFamily: font.id }))}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative ${
                            isSelected
                              ? 'bg-amber-400/20 border-amber-500 shadow-xs ring-1 ring-amber-400'
                              : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-black text-slate-900">{font.name}</span>
                            <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {font.category}
                            </span>
                          </div>
                          <p className={`text-base font-bold text-slate-900 leading-snug truncate ${font.className}`}>
                            {font.sampleText}
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            Estilo: {font.tag}
                          </p>
                          {isSelected && (
                            <div className="absolute top-2.5 right-2 w-4 h-4 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Demonstração visual ao vivo */}
                  <div className="mt-3 p-3 rounded-xl bg-white border border-amber-200">
                    <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider mb-1">
                      Prévia do Título no Cardápio:
                    </span>
                    <p className={`text-xl font-black text-slate-950 leading-tight ${getFontClass(localSettings.fontFamily)}`}>
                      {localSettings.storeName || 'Nome do Seu Restaurante'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Esta tipografia será aplicada automaticamente no cabeçalho do cardápio e nos títulos dos seus produtos.
                    </p>
                  </div>
                </div>

                {/* CORES DA LOJA & ESTILO DA INTERFACE DO CARDÁPIO */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Palette className="w-4 h-4 text-amber-600" />
                        Cores da Loja & Interface do Cliente
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Escolha a cor oficial da sua marca e o estilo de tela que seus clientes verão ao abrir o cardápio.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        applySettingAndPersist((prev) => ({
                          ...prev,
                          themeColor: DEFAULT_STORE_THEME_COLOR,
                          themeSurface: DEFAULT_STORE_SURFACE,
                        }))
                      }
                      className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold cursor-pointer transition-colors"
                    >
                      Restaurar Amarelo Padrão
                    </button>
                  </div>

                  {/* Paleta de Cores Predefinidas + Seletor Personalizado */}
                  <div className="space-y-2">
                    <span className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                      1. Cor Principal da Loja
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {STORE_COLOR_PRESETS.map((preset) => {
                        const activeColor = normalizeHexColor(localSettings.themeColor);
                        const isSelected = activeColor === preset.hex.toUpperCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              applySettingAndPersist((prev) => ({
                                ...prev,
                                themeColor: preset.hex,
                              }))
                            }
                            className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                              isSelected
                                ? 'bg-white border-slate-900 ring-2 ring-slate-900/20 shadow-xs'
                                : 'bg-white/90 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            <span
                              className="w-6 h-6 rounded-lg shrink-0 border border-black/15 flex items-center justify-center shadow-2xs"
                              style={{ backgroundColor: preset.hex }}
                            >
                              {isSelected && (
                                <Check
                                  className={`w-3.5 h-3.5 stroke-[3] ${
                                    isDarkPrimaryColor(preset.hex) ? 'text-white' : 'text-slate-950'
                                  }`}
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <span className="block text-[11px] font-extrabold text-slate-900 truncate">
                                {preset.name}
                              </span>
                              <span className="block text-[9px] text-slate-500 font-mono">
                                {preset.hex}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Seletor de Cor Livre (Color Picker) */}
                    <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-white border border-amber-200">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="color"
                          value={normalizeHexColor(localSettings.themeColor)}
                          onChange={(e) =>
                            applySettingAndPersist((prev) => ({
                              ...prev,
                              themeColor: normalizeHexColor(e.target.value),
                            }))
                          }
                          className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white"
                        />
                        <div>
                          <span className="block text-xs font-extrabold text-slate-900">
                            Ou escolha qualquer cor personalizada
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            Cor atual:{' '}
                            <strong className="font-mono text-slate-900">
                              {normalizeHexColor(localSettings.themeColor)}
                            </strong>
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Estilo da Interface (Branco Limpo / Suave / Noturno Dark) */}
                  <div className="space-y-2">
                    <span className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                      2. Estilo de Fundo / Interface do Cardápio
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {STORE_INTERFACE_MODES.map((mode) => {
                        const activeSurface = localSettings.themeSurface || 'claro';
                        const isSelected = activeSurface === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() =>
                              applySettingAndPersist((prev) => ({
                                ...prev,
                                themeSurface: mode.id,
                              }))
                            }
                            className={`relative p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-white border-amber-500 shadow-sm'
                                : 'bg-white/80 border-slate-200 hover:border-amber-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span
                                className={`w-6 h-4 rounded border border-black/15 ${
                                  mode.id === 'escuro'
                                    ? 'bg-slate-950'
                                    : mode.id === 'suave'
                                    ? 'bg-amber-100'
                                    : 'bg-white'
                                }`}
                                style={
                                  mode.id === 'suave'
                                    ? {
                                        backgroundColor: getStoreThemeStyle(
                                          localSettings.themeColor,
                                          'suave'
                                        ).backgroundColor,
                                      }
                                    : undefined
                                }
                              />
                              {isSelected && (
                                <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <span className="block text-xs font-black text-slate-900 leading-tight">
                              {mode.name}
                            </span>
                            <span className="block text-[10px] text-slate-500 mt-0.5 leading-snug">
                              {mode.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Prévia Ao Vivo do Cardápio do Cliente */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-amber-600" />
                      Prévia em Tempo Real (Visão do Cliente)
                    </span>
                    <div
                      className="store-themed-root rounded-2xl border border-amber-300 overflow-hidden shadow-sm transition-colors"
                      style={getStoreThemeStyle(localSettings.themeColor, localSettings.themeSurface)}
                      data-store-dark-primary={
                        isDarkPrimaryColor(localSettings.themeColor) ? 'true' : 'false'
                      }
                      data-store-surface={localSettings.themeSurface || 'claro'}
                    >
                      <div className="bg-amber-400 px-3.5 py-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-xl bg-slate-950 text-amber-300 flex items-center justify-center shrink-0">
                            <Store className="w-3.5 h-3.5" />
                          </span>
                          <span
                            className={`text-sm font-black truncate ${getFontClass(
                              localSettings.fontFamily
                            )}`}
                          >
                            {localSettings.storeName || 'Sua Loja'}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 text-amber-300 text-[10px] font-black">
                          Aberto
                        </span>
                      </div>
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black">
                            Destaques
                          </span>
                          <span className="px-3 py-1 rounded-xl bg-white border border-amber-200 text-slate-700 text-[11px] font-bold">
                            Combos
                          </span>
                        </div>
                        <div className="bg-white rounded-xl border border-amber-200 p-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 truncate">
                              Prato Especial da Casa
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Com acompanhamento e bebida gelada
                            </p>
                            <p className="text-xs font-black text-amber-700 mt-1">R$ 34,90</p>
                          </div>
                          <span className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black shrink-0">
                            + Pedir
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* GERENCIAMENTO DE HORÁRIOS */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200">
                  <span className="block text-xs font-black text-slate-900 uppercase tracking-wider mb-2 flex items-center justify-between">
                    Horários de Funcionamento:
                    <button type="button" onClick={handleSyncHours} className="px-2 py-1 rounded bg-amber-200 text-amber-900 text-[10px] font-bold hover:bg-amber-300 cursor-pointer">Sincronizar horários</button>
                  </span>
                  <div className="space-y-3">
                    {[{id: 'monday', name: 'Segunda'}, {id: 'tuesday', name: 'Terça'}, {id: 'wednesday', name: 'Quarta'}, {id: 'thursday', name: 'Quinta'}, {id: 'friday', name: 'Sexta'}, {id: 'saturday', name: 'Sábado'}, {id: 'sunday', name: 'Domingo'}].map((day) => (
                      <div key={day.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="w-20 font-bold">{day.name}</span>
                        <input type="time" value={localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.openTime || ''} onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({...localSettings, operatingHours: { ...localSettings.operatingHours, [day.id]: { ...localSettings.operatingHours?.[day.id as keyof StoreOperatingHours], openTime: e.target.value }}}); }} className="p-1 rounded border border-slate-300" />
                        <span>às</span>
                        <input type="time" value={localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.closeTime || ''} onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({...localSettings, operatingHours: { ...localSettings.operatingHours, [day.id]: { ...localSettings.operatingHours?.[day.id as keyof StoreOperatingHours], closeTime: e.target.value }}}); }} className="p-1 rounded border border-slate-300" />
                        <label className="flex items-center gap-1 ml-2 cursor-pointer">
                          <input type="checkbox" checked={!!localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.hasBreak} onChange={(e) => applySettingAndPersist((prev) => ({...prev, operatingHours: { ...prev.operatingHours, [day.id]: { ...prev.operatingHours?.[day.id as keyof StoreOperatingHours], hasBreak: e.target.checked }}}))} />
                          <span>Intervalo?</span>
                        </label>
                        {localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.hasBreak && (
                          <div className="flex items-center gap-1">
                            <input type="time" value={localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.breakStartTime || ''} onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({...localSettings, operatingHours: { ...localSettings.operatingHours, [day.id]: { ...localSettings.operatingHours?.[day.id as keyof StoreOperatingHours], breakStartTime: e.target.value }}}); }} className="p-1 rounded border border-slate-300" />
                            <span>-</span>
                            <input type="time" value={localSettings.operatingHours?.[day.id as keyof StoreOperatingHours]?.breakEndTime || ''} onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({...localSettings, operatingHours: { ...localSettings.operatingHours, [day.id]: { ...localSettings.operatingHours?.[day.id as keyof StoreOperatingHours], breakEndTime: e.target.value }}}); }} className="p-1 rounded border border-slate-300" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Redes Sociais: INSTAGRAM e WhatsApp */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <Instagram className="w-3.5 h-3.5 text-pink-600" />
                      Instagram da Loja (@usuario)
                    </label>
                    <input
                      type="text"
                      value={localSettings.instagramHandle}
                      onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({ ...localSettings, instagramHandle: e.target.value }); }}
                      placeholder="@nomedasualoja"
                      className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      WhatsApp do Estabelecimento (com DDD)
                    </label>
                    <input
                      type="tel"
                      name="cardapp-store-phone"
                      autoComplete="off"
                      inputMode="tel"
                      maxLength={15}
                      value={formatBrazilPhoneInput(localSettings.phoneWhatsapp || '')}
                      onChange={(e) => {
                        isSettingsDirtyRef.current = true;
                        setLocalSettings({
                          ...localSettings,
                          phoneWhatsapp: formatBrazilPhoneInput(e.target.value),
                        });
                      }}
                      placeholder="(00) 00000-0000"
                      className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                    />
                    <span className="text-[11px] text-slate-500 mt-1 block">
                      {isValidBrazilPhone(localSettings.phoneWhatsapp || '')
                        ? `WhatsApp ativo para pedidos: +${toWhatsAppE164(localSettings.phoneWhatsapp)}`
                        : 'Informe DDD + número (ex: (11) 98765-4321).'}
                    </span>
                  </div>
                </div>

                {/* MODALIDADES DE ATENDIMENTO (ENTREGA, RETIRADA, CONSUMO NO LOCAL) */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200">
                  <span className="block text-xs font-black text-slate-900 uppercase tracking-wider mb-2">
                    Como funciona a loja (Modalidades de Atendimento):
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.serviceModes.allowDelivery}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            serviceModes: { ...prev.serviceModes, allowDelivery: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Entrega (Delivery)</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.serviceModes.allowRetirada}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            serviceModes: { ...prev.serviceModes, allowRetirada: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Somente Retirada</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.serviceModes.allowMesa}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            serviceModes: { ...prev.serviceModes, allowMesa: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Consumir no local (Mesa)</span>
                    </label>
                  </div>
                </div>

                {/* FORMAS DE PAGAMENTO ACEITAS PELO CEO */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200">
                  <span className="block text-xs font-black text-slate-900 uppercase tracking-wider mb-2">
                    Formas de Pagamento Aceitas pela Loja:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.paymentMethods.allowPix}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            paymentMethods: { ...prev.paymentMethods, allowPix: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Pix</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.paymentMethods.allowCreditCard}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            paymentMethods: { ...prev.paymentMethods, allowCreditCard: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Cartão Crédito</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.paymentMethods.allowDebitCard}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            paymentMethods: { ...prev.paymentMethods, allowDebitCard: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Cartão Débito</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localSettings.paymentMethods.allowCash}
                        onChange={(e) =>
                          applySettingAndPersist((prev) => ({
                            ...prev,
                            paymentMethods: { ...prev.paymentMethods, allowCash: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 text-amber-500 accent-amber-500"
                      />
                      <span>Dinheiro</span>
                    </label>
                  </div>

                  {localSettings.paymentMethods.allowPix && (
                    <div className="mt-4 p-4 rounded-2xl bg-emerald-50/90 border-2 border-emerald-300 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                            <QrCode className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-xs font-black text-emerald-950 uppercase tracking-wide block">
                              Chave Pix da Sua Loja (QR Code nos Pedidos)
                            </span>
                            <span className="text-[11px] text-emerald-800 block">
                              Opcional: se preenchida, seus clientes já veem o QR Code e Copia e Cola direto na finalização do pedido.
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-emerald-900 mb-1">
                            Tipo de Chave
                          </label>
                          <select
                            value={localSettings.pixKeyType || 'aleatoria'}
                            onChange={(e) =>
                              applySettingAndPersist((prev) => ({
                                ...prev,
                                pixKeyType: e.target.value as StoreSettings['pixKeyType'],
                              }))
                            }
                            className="w-full p-2.5 rounded-xl bg-white border border-emerald-300 text-xs font-bold text-slate-900 outline-none focus:border-emerald-600"
                          >
                            <option value="aleatoria">Chave Aleatória (EVP)</option>
                            <option value="telefone">Telefone / Celular</option>
                            <option value="cpf">CPF</option>
                            <option value="cnpj">CNPJ</option>
                            <option value="email">E-mail</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-black uppercase text-emerald-900 mb-1">
                            Chave Pix do Estabelecimento
                          </label>
                          <input
                            type="text"
                            value={localSettings.pixKey || ''}
                            onChange={(e) => {
                              isSettingsDirtyRef.current = true;
                              setLocalSettings({
                                ...localSettings,
                                pixKey: e.target.value,
                              });
                            }}
                            placeholder="Ex: seuemail@loja.com, CNPJ, telefone ou chave aleatória"
                            className="w-full p-2.5 rounded-xl bg-white border border-emerald-300 text-xs font-mono font-bold text-slate-900 outline-none focus:border-emerald-600"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* GERENCIAMENTO DE MESAS COM GUIA DIDÁTICO PARA O CEO */}
                <div className="p-5 rounded-3xl bg-gradient-to-b from-amber-50/70 to-amber-100/30 border-2 border-amber-300 space-y-4">
                  {/* Header e Badge de Quantidade */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-amber-200">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center font-bold shrink-0">
                        <Store className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-950 uppercase tracking-wide">
                          Gerenciamento de Mesas do Salão
                        </h4>
                        <p className="text-[11px] text-slate-600">
                          Controle de mesas físicas para atendimento e consumo no local
                        </p>
                      </div>
                    </div>

                    <div className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 text-xs font-black shrink-0 shadow-2xs">
                      {(localSettings.tables || []).length} Mesas Cadastradas
                    </div>
                  </div>

                  {/* BOX DIDÁTICO: PARA QUE SERVE O GERENCIAMENTO DE MESAS */}
                  <div className="p-4 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 text-slate-900 font-black text-xs uppercase tracking-wide">
                      <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Para que serve e como funciona o controle de mesas?</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-700">
                      {/* Card 1 */}
                      <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 space-y-1">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                          <span className="w-5 h-5 rounded-full bg-amber-300 text-slate-950 flex items-center justify-center text-[11px] font-black">1</span>
                          <span>Autoatendimento no Salão</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          O cliente senta na mesa física, abre o cardápio no próprio celular (via link ou QR Code na mesa), monta o pedido e seleciona a opção <strong>"Consumir no local"</strong> informando a mesa dele.
                        </p>
                      </div>

                      {/* Card 2 */}
                      <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 space-y-1">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                          <span className="w-5 h-5 rounded-full bg-amber-300 text-slate-950 flex items-center justify-center text-[11px] font-black">2</span>
                          <span>Cozinha & Entrega na Mesa</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          O pedido chega no seu Painel e na impressão térmica com o destaque exato: <strong>Mesa 03 • Salão</strong>. O garçom ou a cozinha sabe exatamente em qual mesa entregar o prato sem trocar pedidos.
                        </p>
                      </div>

                      {/* Card 3 */}
                      <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 space-y-1">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                          <span className="w-5 h-5 rounded-full bg-amber-300 text-slate-950 flex items-center justify-center text-[11px] font-black">3</span>
                          <span>É Totalmente Opcional</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Se o seu negócio for exclusivo de <strong>Delivery ou Retirada</strong>, basta desmarcar a caixinha <em>"Consumir no local (Mesa)"</em> acima. As mesas não serão solicitadas aos clientes.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Grid de Mesas Cadastradas */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                        Mesas Ativas Atualmente:
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Clique no <strong className="text-red-600">✕</strong> vermelho para remover uma mesa
                      </span>
                    </div>

                    {(localSettings.tables || []).length === 0 ? (
                      <div className="p-6 rounded-2xl bg-white border border-dashed border-amber-300 text-center text-slate-500 text-xs">
                        Nenhuma mesa cadastrada no momento. Use o campo abaixo para gerar suas mesas rapidamente!
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                        {(localSettings.tables || []).map((table, index) => (
                          <div
                            key={index}
                            className="relative p-2.5 rounded-xl bg-white border border-slate-200 text-xs font-black text-slate-800 text-center shadow-2xs hover:border-amber-400 transition-colors"
                          >
                            <span>{table}</span>
                            <button
                              type="button"
                              onClick={() => handleStartDeleteTable(table)}
                              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-100 hover:bg-red-200 text-red-600 flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                              title={`Excluir ${table}`}
                            >
                              <X className="w-3 h-3 stroke-[3]" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Painel de Ações: Gerar em Massa & Apagar Tudo */}
                  <div className="p-3.5 rounded-2xl bg-white border border-amber-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor="num-tables-input" className="text-xs font-bold text-slate-700 whitespace-nowrap">
                        Adicionar Mesas:
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        placeholder="Ex: 10"
                        className="w-24 text-xs font-bold p-2.5 rounded-xl border border-slate-300 focus:border-amber-500 outline-none bg-slate-50"
                        id="num-tables-input"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const input = document.getElementById('num-tables-input') as HTMLInputElement;
                          const qty = parseInt(input.value);
                          if (!isNaN(qty) && qty > 0) {
                            applySettingAndPersist((prev) => {
                              const currentTables = prev.tables || [];
                              const newTables = [...currentTables];
                              for (let i = 1; i <= qty; i++) {
                                const nextNumber = (currentTables.length + i).toString().padStart(2, '0');
                                newTables.push(`Mesa ${nextNumber}`);
                              }
                              return { ...prev, tables: newTables };
                            });
                            input.value = '';
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-95 text-slate-950 font-black text-xs transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <span>+ Gerar Mesas</span>
                      </button>
                    </div>

                    {(localSettings.tables || []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDeleteAllTablesStep(1)}
                        className="px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>Apagar Todas as Mesas</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Additional Store Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Nome do Restaurante
                    </label>
                    <input
                      type="text"
                      value={localSettings.storeName}
                      onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({ ...localSettings, storeName: e.target.value }); }}
                      className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Taxa de Entrega Padrão (R$)
                    </label>
                    <input
                      type="number"
                      step="0.50"
                      value={localSettings.deliveryFee}
                      onChange={(e) => {
                        isSettingsDirtyRef.current = true;
                        setLocalSettings({ ...localSettings, deliveryFee: parseFloat(e.target.value) || 0 });
                      }}
                      className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Endereço Completo
                  </label>
                  <input
                    type="text"
                    value={localSettings.address}
                    onChange={(e) => { isSettingsDirtyRef.current = true; setLocalSettings({ ...localSettings, address: e.target.value }); }}
                    className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:border-amber-500 outline-none"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-sm shadow-md transition-all cursor-pointer"
                  >
                    Salvar Todas as Configurações
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 5: LINK DE COMPARTILHAMENTO DO CARDÁPIO */}
          {activeTab === 'share' && (
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="text-center pb-2">
                <div className="w-14 h-14 rounded-3xl bg-amber-100 text-amber-900 mx-auto flex items-center justify-center mb-3">
                  <Share2 className="w-7 h-7" />
                </div>
                <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                  Link de Compartilhamento do Cardápio
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Copie e envie o link oficial do seu cardápio para seus clientes no WhatsApp, redes sociais ou bio do Instagram.
                </p>
              </div>

              {/* LINK OFICIAL DO CARDÁPIO (PARA O CLIENTE) */}
              <div className="bg-white rounded-3xl border-2 border-amber-400 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center">
                      <Share2 className="w-4 h-4" />
                    </span>
                    <h4 className="font-black text-base text-slate-950">
                      Link do Cardápio para os Clientes
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    Cardápio Oficial
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed mb-4">
                  Ao abrir este link, o cliente acessa diretamente a sua loja, escolhe os produtos, adiciona complementos e envia o pedido.
                </p>

                {/* Input e Botão de Copiar Link Oficial do Cardápio (com http/https) */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-2xl border border-amber-300 bg-amber-50/70 mb-4">
                  <input
                    type="text"
                    readOnly
                    value={shareStoreUrl}
                    className="bg-transparent text-xs text-slate-900 font-bold flex-1 px-2 py-1.5 font-mono outline-none min-w-0"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(shareStoreUrl);
                        setCopiedClientLink(true);
                        setTimeout(() => setCopiedClientLink(false), 2500);
                      }}
                      className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs transition-all shadow-xs cursor-pointer shrink-0"
                    >
                      {copiedClientLink ? <Check className="w-4 h-4 stroke-[3]" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedClientLink ? 'Copiado!' : 'Copiar Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const storeTitle = effectiveStoreName || 'Nossa Loja';
                        const shareText = `${storeTitle}\n${shareStoreUrl}`;
                        try {
                          if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                            await navigator.share({
                              title: storeTitle,
                              text: settings.tagline || `Confira o cardápio de ${storeTitle}`,
                              url: shareStoreUrl,
                            });
                            return;
                          }
                        } catch {
                          // fallback para WhatsApp Web
                        }
                        const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
                        const a = document.createElement('a');
                        a.href = waUrl;
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }}
                      className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition-all shadow-xs cursor-pointer shrink-0"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Compartilhar</span>
                    </button>
                  </div>
                </div>

                {/* Prévia Exclusiva da Loja nas Redes Sociais (Foto + Nome da Loja) */}
                <div className="mb-5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Prévia ao compartilhar no WhatsApp, Instagram, Facebook ou Telegram
                  </span>
                  <div className="rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center gap-3 p-2.5 shadow-2xs max-w-md">
                    {localSettings.logoBase64 || settings.logoBase64 ? (
                      <img
                        src={localSettings.logoBase64 || settings.logoBase64}
                        alt={effectiveStoreName || 'Foto da Loja'}
                        className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        <Store className="w-6 h-6 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-slate-900 truncate">
                        {effectiveStoreName || 'Sua Loja'}
                      </p>
                      <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug mt-0.5">
                        {(settings.tagline || '').trim() ||
                          `${effectiveStoreName || 'Sua Loja'} — Faça seu pedido online com praticidade.`}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono truncate mt-1">
                        {shareStoreUrl}
                      </p>
                    </div>
                  </div>
                </div>

                {/* QR Code Real e Altamente Legível para Qualquer Dispositivo */}
                <div className="p-5 bg-slate-950 rounded-2xl text-center text-white flex flex-col sm:flex-row items-center justify-center gap-5">
                  <div className="w-40 h-40 bg-white p-2 rounded-2xl flex items-center justify-center text-slate-950 shrink-0 shadow-lg">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=10&data=${encodeURIComponent(officialStoreUrl)}`}
                      alt="QR Code Oficial da Loja"
                      className="w-full h-full object-contain"
                      loading="eager"
                    />
                  </div>
                  <div className="text-left space-y-1.5 max-w-sm">
                    <span className="text-xs font-black uppercase text-amber-400 tracking-wide block">
                      QR Code Oficial do Cardápio
                    </span>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      QR Code otimizado e legível em qualquer celular (Android ou iPhone). Basta apontar a câmera do smartphone para abrir seu cardápio instantaneamente.
                    </p>
                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const printWindow = window.open('', '_blank');
                          if (printWindow) {
                            printWindow.document.write(`
                              <html>
                                <head>
                                  <title>QR Code - ${settings.storeName}</title>
                                  <style>
                                    body { font-family: sans-serif; text-align: center; padding: 40px; }
                                    h1 { margin-bottom: 8px; }
                                    p { color: #666; margin-bottom: 24px; }
                                    img { width: 320px; height: 320px; }
                                    .url { font-family: monospace; font-weight: bold; margin-top: 16px; font-size: 14px; }
                                  </style>
                                </head>
                                <body>
                                  <h1>${settings.storeName}</h1>
                                  <p>Aponte a câmera do seu celular para ver nosso cardápio</p>
                                  <img src="https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=10&data=${encodeURIComponent(officialStoreUrl)}" />
                                  <div class="url">${shareStoreUrl}</div>
                                  <script>window.onload = function() { window.print(); };</script>
                                </body>
                              </html>
                            `);
                            printWindow.document.close();
                          } else {
                            window.print();
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer shadow-xs"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir QR Code</span>
                      </button>
                    </div>

                    {/* Dica de QR Code para Mesas do Salão */}
                    <div className="pt-2">
                      <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 flex items-start gap-2">
                        <Store className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-amber-400 font-bold block mb-0.5">Como usar nas Mesas do Salão:</strong>
                          <span>Imprima este QR Code e coloque em suportes ou adesivos nas mesas do seu salão. O cliente senta, escaneia pelo próprio celular, escolhe os pratos e seleciona o número da mesa em que está sentado. O pedido chega direto na sua cozinha e painel!</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: STATUS DA CONTA & DIAS RESTANTES */}
          {activeTab === 'status' && (
            <div className="space-y-6 max-w-2xl mx-auto py-2">
              {/* Header do Status da Conta */}
              <div className="text-center pb-1">
                <div className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center mb-2.5 shadow-xs ${
                  currentSession?.planStatus === 'bloqueado'
                    ? 'bg-red-100 text-red-700'
                    : daysUntilExpiry <= 5 && currentSession?.planTier !== 'vitalicio'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                }`}>
                  {currentSession?.planStatus === 'bloqueado' ? (
                    <Lock className="w-6 h-6" />
                  ) : daysUntilExpiry <= 5 && currentSession?.planTier !== 'vitalicio' ? (
                    <Clock className="w-6 h-6" />
                  ) : (
                    <ShieldCheck className="w-6 h-6" />
                  )}
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                  {currentSession?.planStatus === 'bloqueado'
                    ? 'Status da Conta • Acesso Bloqueado'
                    : 'Status da Conta'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Acompanhe a validade do seu plano, os dias restantes até o vencimento e os detalhes da sua assinatura.
                </p>
              </div>

              {/* RESUMO ORGANIZADO DE DIAS RESTANTES E VENCIMENTO */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className={`p-4 rounded-2xl border bg-white shadow-2xs ${
                  currentSession?.planStatus === 'bloqueado' || (currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 0)
                    ? 'border-red-300'
                    : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 5
                    ? 'border-amber-300'
                    : 'border-emerald-200'
                }`}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Dias Restantes
                  </span>
                  <span className={`text-xl sm:text-2xl font-black font-mono tabular-nums mt-1 block ${
                    currentSession?.planStatus === 'bloqueado' || (currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 0)
                      ? 'text-red-700'
                      : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 5
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}>
                    {currentSession?.planTier === 'vitalicio'
                      ? 'Vitalício'
                      : `${Math.max(0, daysUntilExpiry)} ${Math.max(0, daysUntilExpiry) === 1 ? 'dia' : 'dias'}`}
                  </span>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Vencimento
                  </span>
                  <span className="text-sm sm:text-base font-black font-mono tabular-nums text-slate-950 mt-1.5 block">
                    {currentSession?.planTier === 'vitalicio'
                      ? 'Sem expiração'
                      : currentSession?.expiresAt
                      ? new Date(currentSession.expiresAt).toLocaleDateString('pt-BR')
                      : 'Não definido'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Plano Atual
                  </span>
                  <span className="text-sm font-black text-slate-950 mt-1.5 block truncate">
                    {currentSession?.planName || 'Teste Grátis (5 dias)'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Situação
                  </span>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black mt-1.5 ${
                    currentSession?.planStatus === 'bloqueado'
                      ? 'bg-red-100 text-red-700'
                      : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 0
                      ? 'bg-red-100 text-red-700'
                      : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 5
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {currentSession?.planStatus === 'bloqueado'
                      ? 'Bloqueada'
                      : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 0
                      ? 'Vencida'
                      : currentSession?.planTier !== 'vitalicio' && daysUntilExpiry <= 5
                      ? 'Vencendo'
                      : 'Ativa'}
                  </span>
                </div>
              </div>

              {/* CARD PRINCIPAL: STATUS DA CONTA, ID EXCLUSIVO E ATENDIMENTO */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-950 text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 shadow-md">
                      <ShieldCheck className="w-6 h-6 stroke-[2.5]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                          Status da Conta • Atendimento Oficial
                        </span>
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono">
                          {formatCurrency(currentSession?.monthlyFee ?? 29.99)}
                        </span>
                      </div>
                      <h4 className="text-base sm:text-lg font-black mt-1">
                        Detalhes da Assinatura & Renovação
                      </h4>
                    </div>
                  </div>

                  <div className="px-3.5 py-2 rounded-2xl bg-white/10 border border-white/15 text-left sm:text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
                      Seu ID Exclusivo
                    </span>
                    <span className="text-sm font-black font-mono text-amber-300">
                      {currentUserCode}
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Status da Licença */}
                  {currentSession?.planStatus === 'bloqueado' ? (
                    <div className="w-full p-3.5 rounded-2xl bg-red-50 border border-red-300 text-red-900 font-bold text-xs flex items-center gap-2 text-left">
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                      <span>
                        <strong>Acesso Bloqueado:</strong> {currentSession.blockedReason || 'Seu período vigente expirou.'} Solicite a reativação no botão abaixo informando seu ID <strong>{currentUserCode}</strong>.
                      </span>
                    </div>
                  ) : currentSession?.planTier === 'vitalicio' ? (
                    <div className="w-full p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 font-bold text-xs flex items-center gap-2 text-left">
                      <Award className="w-5 h-5 text-amber-600 shrink-0" />
                      <span>
                        <strong>Plano Vitalício Exclusivo Ativo:</strong> Sua loja possui licença permanente, sem data de vencimento.
                      </span>
                    </div>
                  ) : (
                    <div className="w-full p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 font-bold text-xs flex items-center gap-2 text-left">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>
                        <strong>{currentSession?.planName || 'Período de Teste Grátis (5 dias)'}:</strong> Restam{' '}
                        <strong className="font-mono tabular-nums">{Math.max(0, daysUntilExpiry)} {Math.max(0, daysUntilExpiry) === 1 ? 'dia' : 'dias'}</strong>{' '}
                        {currentSession?.expiresAt ? `(expira em ${new Date(currentSession.expiresAt).toLocaleDateString('pt-BR')})` : ''}.
                      </span>
                    </div>
                  )}

                  {/* Alerta quando bloqueado tentar navegar */}
                  {blockedAlertNotice && (
                    <div className="w-full p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 font-bold text-xs flex items-center gap-2 text-left">
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                      <span>{blockedAlertNotice}</span>
                    </div>
                  )}

                  {/* Card do ID Próprio do Usuário */}
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 block">
                        Seu ID Próprio de Identificação no Sistema
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black font-mono text-slate-950 tracking-wide select-all">
                          {currentUserCode}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/80">
                        Esse ID vai automaticamente na mensagem para o administrador localizar sua conta na hora.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyUserCode}
                      className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                    >
                      {copiedUserCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUserCode ? 'ID Copiado!' : 'Copiar ID'}</span>
                    </button>
                  </div>

                  {/* SELEÇÃO DO PLANO DESEJADO COM OPÇÃO MARCADA DE FORMA EVIDENTE */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-1">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Crown className="w-4 h-4 text-amber-500" />
                          <h5 className="text-xs font-black uppercase tracking-wider text-slate-900">
                            Selecione o Plano Desejado para Renovação:
                          </h5>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Clique em uma opção para marcar o plano que deseja ativar.
                        </p>
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 w-fit flex items-center gap-1">
                        <Check className="w-3 h-3 text-emerald-700 stroke-[3]" />
                        <span>Plano Marcado: {RENEWAL_PLAN_OPTIONS.find((p) => p.id === selectedRenewalPlan)?.name}</span>
                      </span>
                    </div>

                    <div
                      className={`grid gap-2.5 ${
                        RENEWAL_PLAN_OPTIONS.length === 1
                          ? 'grid-cols-1 max-w-md'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                      }`}
                    >
                      {RENEWAL_PLAN_OPTIONS.map((plan) => {
                        const isSelected = selectedRenewalPlan === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => setSelectedRenewalPlan(plan.id)}
                            className={`p-3.5 rounded-2xl text-left transition-all cursor-pointer border flex flex-col justify-between gap-2 relative ${
                              isSelected
                                ? 'bg-emerald-50/90 border-2 border-emerald-600 ring-2 ring-emerald-400/40 text-emerald-950 shadow-sm'
                                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`text-xs font-black block leading-tight ${isSelected ? 'text-emerald-950' : 'text-slate-900'}`}>
                                    {plan.name}
                                  </span>
                                  {plan.badge && (
                                    <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                      isSelected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 border border-slate-200'
                                    }`}>
                                      {plan.badge}
                                    </span>
                                  )}
                                </div>
                                <span className={`text-[10px] block font-semibold mt-0.5 ${isSelected ? 'text-emerald-800' : 'text-slate-500'}`}>
                                  {plan.periodLabel}
                                </span>
                              </div>

                              {/* Indicador de Opção Marcada com Ícone de Check e Círculo */}
                              <div
                                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-all ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300'
                                    : 'border-2 border-slate-300 bg-white'
                                }`}
                              >
                                {isSelected ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : null}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                              <span className={`text-sm font-black font-mono tabular-nums ${isSelected ? 'text-emerald-950' : 'text-slate-900'}`}>
                                {formatCurrency(plan.price)}
                              </span>
                              {isSelected ? (
                                <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  <span>Marcado</span>
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 font-medium">
                                  Clique para marcar
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pré-visualização da Mensagem Organizada */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Mensagem Organizada que será enviada no WhatsApp:
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyRenewalMessage}
                        className="text-[11px] font-black text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer"
                      >
                        {copiedRenewalMessage ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedRenewalMessage ? 'Mensagem copiada!' : 'Copiar mensagem'}</span>
                      </button>
                    </div>
                    <pre className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] sm:text-xs font-sans text-slate-800 whitespace-pre-wrap leading-relaxed select-text">
                      {renewalWhatsAppMessage}
                    </pre>
                  </div>

                  {/* Botão Principal: Solicitar Renovação no WhatsApp */}
                  {renewalWhatsAppUrl ? (
                    <a
                      href={renewalWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-4 sm:py-5 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 via-emerald-600 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-sm sm:text-base uppercase tracking-wider flex items-center justify-center gap-3 cursor-pointer shadow-xl shadow-emerald-600/30 transition-all active:scale-98 ring-2 ring-emerald-300 no-underline"
                    >
                      <MessageCircle className="w-6 h-6 stroke-[2.5]" />
                      <span>Solicitar Renovação no WhatsApp</span>
                      <ArrowRight className="w-5 h-5 stroke-[2.5]" />
                    </a>
                  ) : (
                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs leading-relaxed flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        O WhatsApp oficial de atendimento ainda não foi configurado pelo administrador da plataforma. Utilize o botão <strong>"Copiar mensagem"</strong> acima para enviar os dados da sua loja.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* SEÇÃO DE HISTÓRICO DE FATURAS E COMPROVANTES */}
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold shrink-0">
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-black text-sm sm:text-base text-slate-900">
                        Histórico de Faturas & Comprovantes
                      </h4>
                      <p className="text-[10px] text-slate-500">
                        Registros de renovações aplicadas à sua loja
                      </p>
                    </div>
                  </div>

                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                    {invoicesList.length} {invoicesList.length === 1 ? 'fatura salva' : 'faturas salvas'}
                  </span>
                </div>

                {/* Lista de Faturas Registradas */}
                {invoicesList.length > 0 ? (
                  <div className="space-y-2.5">
                    {invoicesList.map((inv) => (
                      <div
                        key={inv.id}
                        className="p-3.5 rounded-2xl bg-slate-50 hover:bg-amber-50/50 border border-slate-200 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs text-slate-900">
                              #{inv.id}
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Confirmado
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Data: <strong>{new Date(inv.paidAt).toLocaleDateString('pt-BR')} às {new Date(inv.paidAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono truncate max-w-xs">
                            Protocolo: {inv.protocol}
                          </p>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                          <span className="font-black text-sm text-slate-900">
                            {formatCurrency(inv.amount || 29.99)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(inv)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-2xs"
                            title="Visualizar fatura e comprovante oficial"
                          >
                            <FileText className="w-3.5 h-3.5 text-amber-400" />
                            <span>Ver Fatura</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-1.5">
                    <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">
                      Nenhuma fatura registrada anteriormente
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                      Assim que sua renovação for confirmada junto ao administrador, o comprovante ficará registrado aqui.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer SF TECNOLOGIA */}
        <div className="bg-slate-900 text-slate-400 py-2.5 px-4 text-center text-[10px] font-bold border-t border-slate-800 shrink-0">
          CARDAPP • Desenvolvido por SF TECNOLOGIA • Todos os direitos reservados
        </div>
      </div>
    </div>

      {/* TWO-STEP CONFIRMATION MODAL TO DELETE ORDER */}
      {orderToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-red-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-black text-slate-950">
                {deleteConfirmationStep === 1
                  ? 'Excluir Pedido - Confirmação (1/2)'
                  : 'Atenção: Confirmação Definitiva (2/2)'}
              </h3>
            </div>

            {deleteConfirmationStep === 1 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed mb-4">
                  Você deseja remover a comanda <strong className="text-slate-900">{orderToDelete.displayId}</strong> de <strong>{orderToDelete.customer.name}</strong> ({formatCurrency(orderToDelete.total)}) do sistema?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderToDelete(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmationStep(2)}
                    className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-xs cursor-pointer"
                  >
                    Prosseguir para Confirmação Final →
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 font-medium mb-4">
                  Esta ação é irreversível. O pedido será excluído permanentemente do painel de pedidos e do histórico financeiro.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderToDelete(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Voltar / Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteOrder}
                    className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black shadow-md cursor-pointer active:scale-95"
                  >
                    Sim, Excluir Definitivamente!
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TWO-STEP CONFIRMATION MODAL TO DELETE NEIGHBORHOOD DELIVERY FEE */}
      {neighborhoodToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border-2 border-amber-300 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 stroke-[2.4]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 px-2 py-0.5 rounded-full inline-block mb-0.5">
                  {neighborhoodDeleteStep === 1
                    ? 'Confirmação de Exclusão (1/2)'
                    : 'Confirmação Definitiva (2/2)'}
                </span>
                <h3 className="text-base font-black text-slate-950">
                  {neighborhoodDeleteStep === 1
                    ? 'Excluir Taxa de Bairro?'
                    : 'Confirmar Remoção Permanente'}
                </h3>
              </div>
            </div>

            {neighborhoodDeleteStep === 1 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Você deseja remover a taxa de entrega configurada para o bairro{' '}
                  <strong className="text-slate-950">"{neighborhoodToDelete.neighborhood}"</strong> em{' '}
                  <strong className="text-slate-950">{neighborhoodToDelete.city} - {neighborhoodToDelete.state}</strong>{' '}
                  (Valor atual: {neighborhoodToDelete.fee > 0 ? formatCurrency(neighborhoodToDelete.fee) : 'Grátis'})?
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNeighborhoodToDelete(null);
                      setNeighborhoodDeleteStep(1);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setNeighborhoodDeleteStep(2)}
                    className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-xs cursor-pointer"
                  >
                    Prosseguir para Confirmação Final →
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 font-medium">
                  Atenção: Ao confirmar, pedidos enviados para <strong>"{neighborhoodToDelete.neighborhood}"</strong> voltarão a usar a taxa padrão da loja.
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNeighborhoodToDelete(null);
                      setNeighborhoodDeleteStep(1);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Voltar / Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteNeighborhood}
                    className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black shadow-md cursor-pointer active:scale-95 flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sim, Excluir Taxa!</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {printOrder && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-sm w-full p-4 sm:p-5 shadow-2xl space-y-4 my-auto border border-amber-300">
            {/* Modal Header Controls (Not Printed) */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-xs font-black uppercase text-slate-800">
                Visualização da Comanda
              </span>
              <button
                type="button"
                onClick={() => setPrintOrder(null)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* PAPER THERMAL RECEIPT AREA (PRINTED) - ASPECTO DA FOTO + FORNECIDO POR CARDAPP */}
            <div className="print-area bg-[#fafafa] text-black p-4 rounded-xl border border-dashed border-slate-400 font-mono text-[12px] leading-snug space-y-2 select-text shadow-xs">
              {/* CABEÇALHO DA COMANDA COM NÚMERO DO PEDIDO DO DIA */}
              <div className="text-center space-y-0.5 pb-1">
                <p className="font-black text-xs uppercase tracking-wider">
                  {settings.storeName}
                </p>
                <p className="font-black text-[11px] uppercase tracking-wider">
                  {getDeliveryTypeLabel(printOrder)}
                </p>
                <p className="text-xl font-black tracking-wider pt-0.5">
                  Pedido {formatOrderDisplayId(printOrder.displayId)}
                </p>
                <p className="text-[10px] font-semibold">
                  {formatDateTime(printOrder.createdAt)} • Previsão: {getEstimatedTimeWindow(printOrder.createdAt, settings.estimatedDeliveryTime)}
                </p>
              </div>

              {/* DADOS DO CLIENTE COMPACTOS */}
              <div className="border-t border-dashed border-black pt-1.5 space-y-0.5 text-[11px]">
                <p><strong className="font-bold">CLIENTE:</strong> {printOrder.customer.name} ({printOrder.customer.phone})</p>
                {printOrder.customer.deliveryType === 'delivery' && printOrder.customer.address && (
                  <p>
                    <strong className="font-bold">END:</strong> {printOrder.customer.address.street}, {printOrder.customer.address.number} - {printOrder.customer.address.neighborhood}
                    {printOrder.customer.address.complement ? ` (${printOrder.customer.address.complement})` : ''}
                  </p>
                )}
                {printOrder.customer.deliveryType === 'mesa' && (
                  <p>
                    <strong className="font-bold">LOCAL:</strong> Mesa {printOrder.customer.tableNumber || 'Salão'}
                  </p>
                )}
                {printOrder.customer.deliveryType === 'retirada' && (
                  <p>
                    <strong className="font-bold">LOCAL:</strong> Retirada no Balcão
                  </p>
                )}
              </div>

              {/* TÍTULO CENTRALIZADO + LINHA TRACEJADA (CONFORME A FOTO) */}
              <div className="pt-1">
                <p className="text-center font-bold tracking-wider uppercase text-[13px]">
                  ITENS DO PEDIDO
                </p>
                <div className="border-t-2 border-dashed border-black my-1" />
              </div>

              {/* FITA PRETA DE AVISO QUANDO O PEDIDO CONTÉM ACOMPANHAMENTOS (NÃO ESQUECER) */}
              {printOrder.items.some((it) => it.selectedComplements && it.selectedComplements.length > 0) && (
                <div className="bg-black text-white font-black text-center py-1.5 px-2 my-1.5 uppercase text-[11px] tracking-wider">
                  *** ATENÇÃO: CONTÉM ACOMPANHAMENTOS - NÃO ESQUECER ***
                </div>
              )}

              {/* LISTA DE ITENS: FITA PRETA SOMENTE SE O ITEM TIVER ACOMPANHAMENTO */}
              <div className="space-y-2">
                {printOrder.items.map((it, i) => {
                  const hasComplements = Boolean(it.selectedComplements && it.selectedComplements.length > 0);
                  return (
                    <div
                      key={i}
                      className={`space-y-0.5 ${
                        hasComplements ? 'border border-black p-1 bg-neutral-50 rounded-xs' : ''
                      }`}
                    >
                      <div
                        className={`flex items-baseline justify-between gap-2 px-1 py-0.5 ${
                          hasComplements
                            ? 'bg-black text-white font-black'
                            : 'text-black font-semibold'
                        }`}
                      >
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <span className="tabular-nums shrink-0">{it.quantity}</span>
                          <span className="truncate">{it.product.name}</span>
                        </div>
                        <span className="tabular-nums font-mono shrink-0">
                          {formatCurrency(it.totalPrice)}
                        </span>
                      </div>

                      {hasComplements && (
                        <div className="bg-black text-white px-2 py-0.5 text-[10px] font-black uppercase tracking-wider inline-block">
                          ▶ ACOMPANHAMENTOS (NÃO ESQUECER):
                        </div>
                      )}

                      {it.selectedComplements && it.selectedComplements.length > 0 && (
                        <div className="text-[11px] text-black pl-5 space-y-0.5 font-bold border-l-2 border-black ml-1 my-0.5">
                          {it.selectedComplements.map((c) => (
                            <p key={c.id}>
                              ▪ {c.name}{c.price > 0 ? ` (+${formatCurrency(c.price)})` : ''}
                            </p>
                          ))}
                        </div>
                      )}
                      {it.appliedPromotion && (
                        <p className="text-[10px] font-bold pl-7 text-black">
                          - Promoção ({it.appliedPromotion.promoQuantity} un)
                        </p>
                      )}
                      {it.notes && (
                        <p className="text-[11px] pl-7 text-black font-semibold">
                          - Obs: {it.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* QUANTIDADE DE ITENS */}
              <div className="border-t-2 border-dashed border-black pt-1.5 pb-0.5">
                <div className="flex justify-between items-baseline text-[12px] font-semibold">
                  <span>Quantidade de itens</span>
                  <span className="tabular-nums font-bold">
                    {printOrder.items.reduce((sum, item) => sum + (item.quantity || 0), 0)}
                  </span>
                </div>
              </div>

              {/* SUBTOTAL, TAXA E TOTAL GRANDE */}
              <div className="border-t-2 border-dashed border-black pt-1.5 space-y-1">
                <div className="flex justify-between items-baseline text-[12px]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatCurrency(printOrder.subtotal)}</span>
                </div>
                {printOrder.deliveryFee > 0 && (
                  <div className="flex justify-between items-baseline text-[12px]">
                    <span>Taxa de entrega</span>
                    <span className="tabular-nums">{formatCurrency(printOrder.deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1">
                  <span className="text-2xl font-black tracking-tight">Total</span>
                  <span className="text-2xl font-black tabular-nums tracking-tight">
                    {formatCurrency(printOrder.total)}
                  </span>
                </div>
              </div>

              {/* SEPARADOR DUPLO ================================= */}
              <div className="border-t-2 border-b-2 border-dashed border-black h-1.5 my-1" />

              {/* FORMAS DE PAGAMENTO */}
              <div className="space-y-0.5 pt-0.5 text-[12px]">
                <p className="uppercase font-bold tracking-wide">FORMAS DE PAGAMENTO</p>
                <div className="flex justify-between items-baseline">
                  <span>{getPaymentMethodLabel(printOrder.customer.paymentMethod)}</span>
                  <span className="tabular-nums font-semibold">{formatCurrency(printOrder.total)}</span>
                </div>
                {printOrder.customer.paymentMethod === 'dinheiro' && printOrder.customer.cashGiven && (
                  <div className="text-[10px] pt-1 space-y-0.5">
                    <div className="flex justify-between">
                      <span>Valor entregue</span>
                      <span className="tabular-nums">{formatCurrency(printOrder.customer.cashGiven)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Troco</span>
                      <span className="tabular-nums">{formatCurrency(printOrder.customer.changeToReturn || 0)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* RODAPÉ OFICIAL: Fornecido por CARDAPP */}
              <div className="text-center space-y-0.5 pt-3 text-[11px] leading-tight">
                <p className="font-bold">Fornecido por CARDAPP</p>
                <p className="uppercase tracking-wider font-semibold">NÃO É DOCUMENTO FISCAL</p>
              </div>
            </div>

            {/* Ações (Não impressas) */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-3 bg-slate-950 hover:bg-slate-800 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md active:scale-98"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Comanda Térmica</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const url = getOrderWhatsAppUrl(printOrder, settings);
                  window.open(url, '_blank', 'noopener,noreferrer');
                }}
                className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>Enviar Comanda no WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => setPrintOrder(null)}
                className="w-full py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE DUAS ETAPAS PARA SAIR DA CONTA DO CEO */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div
            className="bg-white rounded-3xl max-w-sm sm:max-w-md w-full border-2 border-amber-300 shadow-2xl p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {logoutConfirmationStep === 1 ? (
              <>
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto shadow-xs">
                  <LogOut className="w-6 h-6 stroke-[2.2]" />
                </div>

                <div className="text-center space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 inline-block">
                    Etapa 1 de 2 • Confirmação de Saída
                  </span>
                  <h3 className="text-lg font-black text-slate-950">
                    Deseja sair da conta do CEO?
                  </h3>
                  <p className="text-xs text-slate-600">
                    Você está prestes a sair do painel administrativo da loja <strong>{settings.storeName}</strong>. Deseja prosseguir para a confirmação final?
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsLogoutModalOpen(false)}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmationStep(2)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs transition-all shadow-xs cursor-pointer active:scale-95"
                  >
                    Avançar para Etapa 2
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto shadow-xs">
                  <ShieldAlert className="w-6 h-6 stroke-[2.2]" />
                </div>

                <div className="text-center space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 inline-block">
                    Etapa 2 de 2 • Confirmação Final
                  </span>
                  <h3 className="text-lg font-black text-red-950">
                    Tem certeza absoluta?
                  </h3>
                  <p className="text-xs text-slate-600">
                    Sua sessão no painel do CEO será encerrada. Para retornar, será necessário digitar suas credenciais de acesso novamente.
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmationStep(1)}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLogoutModalOpen(false);
                      setLogoutConfirmationStep(1);
                      if (onLogout) onLogout();
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs transition-all shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Confirmar e Sair</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* MODAL DE CONFIRMAÇÃO DE DUAS ETAPAS PARA EXCLUIR MESA INDIVIDUAL */}
      {tableToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 stroke-[2.4]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 px-2 py-0.5 rounded-full inline-block mb-0.5">
                  {tableDeleteStep === 1 ? 'Confirmação de Exclusão (1/2)' : 'Confirmação Definitiva (2/2)'}
                </span>
                <h3 className="text-base font-black text-slate-950">
                  {tableDeleteStep === 1 ? `Excluir ${tableToDelete}?` : 'Confirmar Remoção Permanente'}
                </h3>
              </div>
            </div>

            {tableDeleteStep === 1 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Deseja remover <strong className="text-slate-950">{tableToDelete}</strong> da lista de mesas do salão?
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTableToDelete(null);
                      setTableDeleteStep(1);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableDeleteStep(2)}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer"
                  >
                    Avançar (Etapa 2/2) →
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 font-medium">
                  Esta ação removerá definitivamente <strong>{tableToDelete}</strong> das opções do cardápio.
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTableDeleteStep(1)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteTable}
                    className="flex-1 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black cursor-pointer"
                  >
                    Sim, Excluir Mesa!
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE DUAS ETAPAS PARA EXCLUIR CATEGORIA */}
      {categoryToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 stroke-[2.4]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 px-2 py-0.5 rounded-full inline-block mb-0.5">
                  {categoryDeleteStep === 1 ? 'Confirmação de Exclusão (1/2)' : 'Confirmação Definitiva (2/2)'}
                </span>
                <h3 className="text-base font-black text-slate-950">
                  {categoryDeleteStep === 1 ? 'Excluir Categoria?' : 'Confirmar Exclusão Permanente'}
                </h3>
              </div>
            </div>

            {categoryDeleteStep === 1 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Você deseja excluir a categoria <strong className="text-slate-950">"{categoryToDelete.name}"</strong> do seu cardápio?
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryToDelete(null);
                      setCategoryDeleteStep(1);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryDeleteStep(2)}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer"
                  >
                    Avançar (Etapa 2/2) →
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 font-medium">
                  Atenção: A remoção da categoria <strong>"{categoryToDelete.name}"</strong> é permanente. Deseja realmente excluir?
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCategoryDeleteStep(1)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteCategory}
                    className="flex-1 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sim, Excluir Categoria!</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE DUAS ETAPAS PARA EXCLUIR PRODUTO */}
      {productToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 stroke-[2.4]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 px-2 py-0.5 rounded-full inline-block mb-0.5">
                  {productDeleteStep === 1 ? 'Confirmação de Exclusão (1/2)' : 'Confirmação Definitiva (2/2)'}
                </span>
                <h3 className="text-base font-black text-slate-950">
                  {productDeleteStep === 1 ? 'Excluir Produto do Cardápio?' : 'Confirmar Exclusão Permanente'}
                </h3>
              </div>
            </div>

            {productDeleteStep === 1 ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Você deseja remover o produto <strong className="text-slate-950">"{productToDelete.name}"</strong> ({formatCurrency(productToDelete.price)}) do cardápio?
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setProductToDelete(null);
                      setProductDeleteStep(1);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductDeleteStep(2)}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer"
                  >
                    Avançar (Etapa 2/2) →
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 font-medium">
                  Esta ação é irreversível. O produto <strong>"{productToDelete.name}"</strong> será removido permanentemente do seu cardápio.
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setProductDeleteStep(1)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteProduct}
                    className="flex-1 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-black cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sim, Excluir Produto!</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE DUAS ETAPAS PARA EXCLUIR TODAS AS MESAS */}
      {deleteAllTablesStep === 1 && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full border-2 border-red-300 shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-black text-slate-950 text-center">Apagar todas as mesas?</h3>
            <p className="text-xs text-center">Esta ação não pode ser desfeita. Deseja realmente apagar todas as mesas?</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDeleteAllTablesStep(0)} className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold">Cancelar</button>
              <button type="button" onClick={() => setDeleteAllTablesStep(2)} className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-black">Confirmar</button>
            </div>
          </div>
        </div>
      )}
      {deleteAllTablesStep === 2 && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full border-2 border-red-300 shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-black text-slate-950 text-center">Tem certeza absoluta?</h3>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDeleteAllTablesStep(0)} className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold">Cancelar</button>
              <button type="button" onClick={handleConfirmDeleteAllTables} className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-black">Apagar Todas</button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL DE FATURA DE CONFIRMAÇÃO DE PAGAMENTO OFICIAL */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
            {/* Header do Modal */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold shrink-0">
                  <Receipt className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-950">
                    Fatura & Comprovante Oficial
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500 block">
                    #{selectedInvoice.id}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* DOCUMENTO DA FATURA ESTILIZADO PARA VISUALIZAÇÃO E IMPRESSÃO */}
            <div id="printable-invoice-content" className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 text-xs select-text">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xs">
                    <ForkKnifeIcon className="w-4 h-4 stroke-[2.5]" />
                  </div>
                  <div>
                    <span className="font-black text-slate-950 text-sm tracking-tight block">
                      CARDAPP DIGITAL
                    </span>
                    <span className="text-[10px] text-slate-500">
                      SF TECNOLOGIA • Plataforma Oficial
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10px] uppercase tracking-wider inline-block">
                    PAGO E CONFIRMADO
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-1">
                    Via Pix SPI (Banco Central)
                  </span>
                </div>
              </div>

              {/* Informações da Loja e Cobrança */}
              <div className="grid grid-cols-2 gap-3 text-[11px] pt-1">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Cliente / Loja</span>
                  <p className="font-bold text-slate-900 truncate">
                    {selectedInvoice.storeName || currentSession?.storeName || 'CARDAPP Loja Parceira'}
                  </p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    ID: {currentSession?.storeId || 'CARDAPP'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Data de Liquidação</span>
                  <p className="font-bold text-slate-900">
                    {new Date(selectedInvoice.paidAt).toLocaleDateString('pt-BR')} às {new Date(selectedInvoice.paidAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>

              {/* Descrição do Serviço */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Item Faturado</span>
                <div className="flex justify-between items-center font-bold text-slate-900">
                  <span>{selectedInvoice.description || 'Assinatura Mensal da Plataforma CARDAPP Digital'}</span>
                  <span className="text-emerald-700 font-black text-sm">{formatCurrency(selectedInvoice.amount || 29.99)}</span>
                </div>
                <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-100 mt-1">
                  Vigência do Plano: <strong>Até {new Date(selectedInvoice.validUntil).toLocaleDateString('pt-BR')}</strong> (30 dias de acesso completo sem comissões)
                </p>
              </div>

              {/* Protocolo Bancário SPI */}
              <div className="p-3 rounded-xl bg-slate-100/80 font-mono text-[10px] text-slate-600 space-y-0.5">
                <span className="font-bold text-slate-700 uppercase block text-[9px]">Autenticação Digital SPI (Banco Central):</span>
                <p className="break-all font-semibold text-slate-900 select-all">{selectedInvoice.protocol}</p>
              </div>

              {/* Autenticidade */}
              <p className="text-[10px] text-slate-400 text-center italic">
                Comprovante gerado eletronicamente e registrado com segurança no histórico do cliente.
              </p>
            </div>

            {/* Ações: Imprimir / Salvar PDF e Fechar */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const printWin = window.open('', '_blank', 'width=700,height=750');
                  if (printWin) {
                    printWin.document.write(`
                      <!DOCTYPE html>
                      <html lang="pt-BR">
                        <head>
                          <meta charset="utf-8">
                          <title>Fatura ${selectedInvoice.id} - CARDAPP</title>
                          <style>
                            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 30px; color: #0f172a; max-width: 600px; margin: 0 auto; line-height: 1.5; }
                            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 15px; margin-bottom: 20px; }
                            .title { font-size: 20px; font-weight: 900; margin: 0; }
                            .badge { background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: bold; text-transform: uppercase; }
                            .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; margin-bottom: 15px; }
                            .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
                            .label { color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: bold; }
                            .val { font-weight: bold; color: #0f172a; }
                            .total { font-size: 18px; font-weight: 900; color: #059669; }
                            .protocol { font-family: monospace; font-size: 11px; background: #e2e8f0; padding: 8px; border-radius: 6px; word-break: break-all; margin-top: 15px; }
                            .footer { text-align: center; font-size: 11px; color: #94a3b8; margin-top: 25px; border-top: 1px solid #e2e8f0; padding-top: 15px; }
                          </style>
                        </head>
                        <body>
                          <div class="header">
                            <div>
                              <h1 class="title">CARDAPP DIGITAL</h1>
                              <p style="margin:2px 0 0; font-size:12px; color:#64748b;">Comprovante Oficial de Pagamento</p>
                            </div>
                            <span class="badge">PAGO E CONFIRMADO</span>
                          </div>
                          <div class="box">
                            <div class="row">
                              <div><div class="label">Número da Fatura</div><div class="val">#${selectedInvoice.id}</div></div>
                              <div style="text-align:right;"><div class="label">Data de Pagamento</div><div class="val">${new Date(selectedInvoice.paidAt).toLocaleDateString('pt-BR')} às ${new Date(selectedInvoice.paidAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div></div>
                            </div>
                            <div class="row" style="margin-top:12px;">
                              <div><div class="label">Estabelecimento / Loja</div><div class="val">${selectedInvoice.storeName || currentSession?.storeName || 'Loja Parceira'}</div></div>
                              <div style="text-align:right;"><div class="label">Forma de Liquidação</div><div class="val">Pix Instantâneo (SPI)</div></div>
                            </div>
                          </div>
                          <div class="box">
                            <div class="row" style="align-items:center;">
                              <div><div class="val">${selectedInvoice.description || 'Assinatura Mensal da Plataforma CARDAPP Digital'}</div><div style="font-size:11px; color:#64748b; margin-top:3px;">Vigência: Válido até ${new Date(selectedInvoice.validUntil).toLocaleDateString('pt-BR')}</div></div>
                              <div class="total">${formatCurrency(selectedInvoice.amount || 29.99)}</div>
                            </div>
                          </div>
                          <div class="protocol">
                            <strong style="display:block; margin-bottom:3px; font-size:10px; color:#475569;">PROTOCOLO ELETRÔNICO DO BANCO CENTRAL:</strong>
                            ${selectedInvoice.protocol}
                          </div>
                          <div class="footer">
                            CARDAPP DIGITAL • SF TECNOLOGIA • Todos os direitos reservados.
                          </div>
                          <script>window.onload = function() { window.print(); };</script>
                        </body>
                      </html>
                    `);
                    printWin.document.close();
                  } else {
                    window.print();
                  }
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md active:scale-95"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Imprimir / Salvar PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="py-3 px-5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE TUTORIAL BÁSICO DE PRIMEIRO ACESSO */}
      {showTutorialModal && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-xl w-full border border-amber-200 shadow-2xl p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-amber-100">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black shadow-md shadow-amber-500/20 shrink-0">
                  <HelpCircle className="w-6 h-6 stroke-[2.3]" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-slate-950 tracking-tight">
                    Bem-vindo ao CARDAPP! 🚀
                  </h3>
                  <p className="text-xs text-slate-500">
                    Guia rápido de configuração essencial para o seu negócio
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseTutorial}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                title="Fechar Tutorial"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <p className="font-medium text-slate-800">
                Parabéns por ativar sua plataforma digital! Para começar a receber pedidos e faturar sem comissões, siga estes <strong>4 passos simples e fundamentais</strong>:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-2 font-black text-amber-900 text-xs uppercase tracking-wider">
                    <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center text-xs font-bold">1</span>
                    <span>Dados & WhatsApp</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-normal">
                    Vá na aba <strong>Configurações</strong> e preencha o nome da sua loja e o número do seu WhatsApp comercial. É para lá que os pedidos chegarão formatados!
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-2 font-black text-amber-900 text-xs uppercase tracking-wider">
                    <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center text-xs font-bold">2</span>
                    <span>Cadastrar Cardápio</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-normal">
                    Vá na aba <strong>Cardápio</strong> e adicione categorias (ex: Lanches, Bebidas) e seus produtos com fotos nítidas, preços e complementos.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-2 font-black text-amber-900 text-xs uppercase tracking-wider">
                    <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center text-xs font-bold">3</span>
                    <span>Taxas de Entrega</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-normal">
                    Configure os bairros que você atende e suas respectivas taxas de frete para que o cliente calcule automaticamente no checkout.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                  <div className="flex items-center gap-2 font-black text-amber-900 text-xs uppercase tracking-wider">
                    <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center text-xs font-bold">4</span>
                    <span>Compartilhar Link</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-normal">
                    Na aba <strong>Compartilhar</strong>, copie seu link exclusivo e cole na bio do Instagram e no status do WhatsApp para divulgar aos clientes.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3 border-t border-amber-100">
              <button
                type="button"
                onClick={handleCloseTutorial}
                className="w-full sm:w-auto py-3 px-8 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-amber-500/20 cursor-pointer active:scale-95"
              >
                Entendi, Começar a Configurar!
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
