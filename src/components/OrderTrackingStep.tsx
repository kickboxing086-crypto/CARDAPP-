import React, { useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Bike,
  PackageCheck,
  Copy,
  Check,
  MessageCircle,
  RotateCcw,
  MapPin,
  Calendar,
  Banknote,
  Tag,
  UtensilsCrossed,
  Bell,
  BellRing,
  QrCode,
  Send,
  Smartphone,
  Navigation,
  ExternalLink,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Order, OrderStatus, StoreSettings } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { getOrderWhatsAppUrl, formatOrderDisplayId } from '../utils/comandaFormatter';
import { generatePixPayload, extractCleanPixKey } from '../utils/pixPayload';
import {
  subscribeToBackgroundPush,
  getBackgroundPushStatus,
  sendTestBackgroundPush,
  playNotificationSound,
} from '../utils/notificationService';
import { storageService } from '../services/storageService';
import { PWAInstallButton } from './PWAInstallButton';

interface OrderTrackingStepProps {
  order: Order | null;
  allOrders?: Order[];
  onSelectOrder?: (orderId: string) => void;
  settings: StoreSettings;
  storeId?: string;
  onNewOrder: () => void;
  onRefresh?: () => void;
}

export const OrderTrackingStep: React.FC<OrderTrackingStepProps> = ({
  order,
  allOrders = [],
  onSelectOrder,
  settings,
  storeId,
  onNewOrder,
}) => {
  const effectiveStoreId = storeId || storageService.currentStoreId;
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPixCode, setCopiedPixCode] = useState(false);
  const [orderPixQrUrl, setOrderPixQrUrl] = useState('');
  const [notificationsActive, setNotificationsActive] = useState<boolean>(() => {
    return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
  });
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushLoading, setPushLoading] = useState<boolean>(false);
  const [pushFeedback, setPushFeedback] = useState<string>('');

  const cleanStorePixKey = React.useMemo(
    () => extractCleanPixKey(settings.pixKey || ''),
    [settings.pixKey]
  );

  const orderPixPayload = React.useMemo(() => {
    if (!order || order.customer.paymentMethod !== 'pix' || !cleanStorePixKey || order.total <= 0) {
      return '';
    }
    return generatePixPayload({
      pixKey: cleanStorePixKey,
      amount: order.total,
      merchantName: settings.storeName || 'CARDAPP',
      merchantCity: order.customer.address?.city || 'BRASIL',
      transactionId: order.displayId.replace(/[^a-zA-Z0-9]/g, ''),
    });
  }, [order, cleanStorePixKey, settings.storeName]);

  React.useEffect(() => {
    let active = true;
    if (orderPixPayload) {
      QRCode.toDataURL(orderPixPayload, {
        width: 220,
        margin: 1,
        color: { dark: '#022c22', light: '#ffffff' },
      })
        .then((url) => {
          if (active) setOrderPixQrUrl(url);
        })
        .catch(() => {
          if (active) setOrderPixQrUrl('');
        });
    } else {
      setOrderPixQrUrl('');
    }
    return () => {
      active = false;
    };
  }, [orderPixPayload]);

  const handleCopyOrderPix = async () => {
    if (!orderPixPayload) return;
    try {
      await navigator.clipboard.writeText(orderPixPayload);
      setCopiedPixCode(true);
      setTimeout(() => setCopiedPixCode(false), 2500);
    } catch {}
  };

  React.useEffect(() => {
    let mounted = true;
    getBackgroundPushStatus(effectiveStoreId, 'customer').then((status) => {
      if (!mounted) return;
      setNotificationsActive(status.permission === 'granted');
      setPushSubscribed(status.subscribed);
    });
    return () => {
      mounted = false;
    };
  }, [effectiveStoreId, order?.id]);

  const handleEnableNotifications = async () => {
    setPushLoading(true);
    setPushFeedback('');
    try {
      const targetOrderIds = Array.from(
        new Set([...(allOrders || []).map((o) => o.id), ...(order?.id ? [order.id] : [])])
      );
      const res = await subscribeToBackgroundPush({
        storeId: effectiveStoreId,
        role: 'customer',
        orderIds: targetOrderIds,
        askPermission: true,
      });
      if (res.permission === 'granted') {
        setNotificationsActive(true);
        setPushSubscribed(res.subscribed);
        playNotificationSound();
        setPushFeedback(
          res.subscribed
            ? 'Notificações com tela desligada ativadas para seu pedido!'
            : res.reason || 'Alertas ativados neste navegador.'
        );
      } else {
        setPushFeedback(
          res.reason || 'Permita as notificações no navegador para receber avisos com a tela desligada.'
        );
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushFeedback('Enviando alerta em 5 segundos — você pode bloquear a tela para testar...');
    const res = await sendTestBackgroundPush({
      storeId: effectiveStoreId,
      role: 'customer',
      delaySeconds: 5,
    });
    if (!res.success) {
      setPushFeedback(res.message || 'Ative as notificações primeiro para testar.');
    }
  };

  const whatsappUrl = React.useMemo(() => {
    if (!order) return '';
    return getOrderWhatsAppUrl(order, settings);
  }, [order, settings]);

  if (!order) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center animate-in fade-in duration-300">
        <div className="w-20 h-20 bg-amber-100 text-amber-800 rounded-3xl mx-auto flex items-center justify-center mb-5">
          <PackageCheck className="w-10 h-10 stroke-[1.8]" />
        </div>
        <h2 className="text-2xl font-black text-slate-900 mb-2">Nenhum pedido ativo no momento</h2>
        <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-6">
          Você ainda não realizou um pedido nesta sessão. Volte ao cardápio para montar sua comanda!
        </p>
        <button
          type="button"
          onClick={onNewOrder}
          className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-sm shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Iniciar Novo Pedido</span>
        </button>
      </div>
    );
  }

  const handleCopyId = () => {
    navigator.clipboard.writeText(order.displayId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const isTable = order.customer.deliveryType === 'mesa';
  const isPickup = order.customer.deliveryType === 'retirada';
  const tableLabel = order.customer.tableNumber ? `Mesa ${order.customer.tableNumber}` : 'sua Mesa';

  const statusSteps: {
    key: OrderStatus;
    title: string;
    description: string;
    icon: React.ElementType;
  }[] = isTable
    ? [
        {
          key: 'recebido',
          title: '1. Na Cozinha',
          description: `Pedido anotado para a ${tableLabel} e enviado diretamente para a cozinha`,
          icon: CheckCircle2,
        },
        {
          key: 'em_producao',
          title: '2. Em Preparo',
          description: 'Ingredientes frescos selecionados e preparo em andamento pelo chef',
          icon: ChefHat,
        },
        {
          key: 'em_rota',
          title: '3. Saindo para sua Mesa!',
          description: 'Prato pronto! O atendente/garçom já está levando o pedido até a sua mesa.',
          icon: UtensilsCrossed,
        },
        {
          key: 'finalizado',
          title: '4. Servido na Mesa',
          description: 'Pedido servido na sua mesa com sucesso! Tenha um excelente apetite!',
          icon: PackageCheck,
        },
      ]
    : isPickup
    ? [
        {
          key: 'recebido',
          title: '1. Recebido',
          description: 'Pedido confirmado e enviado para o terminal da cozinha',
          icon: CheckCircle2,
        },
        {
          key: 'em_producao',
          title: '2. Em Produção',
          description: 'Ingredientes frescos selecionados e preparo em andamento',
          icon: ChefHat,
        },
        {
          key: 'em_rota',
          title: '3. Pronto para Retirada',
          description: 'Pedido embalado e pronto para você retirar no balcão',
          icon: PackageCheck,
        },
        {
          key: 'finalizado',
          title: '4. Retirado no Balcão',
          description: 'Pedido entregue com sucesso! Bom apetite!',
          icon: CheckCircle2,
        },
      ]
    : [
        {
          key: 'recebido',
          title: '1. Recebido',
          description: 'Pedido confirmado e enviado para o terminal da cozinha',
          icon: CheckCircle2,
        },
        {
          key: 'em_producao',
          title: '2. Em Produção',
          description: 'Ingredientes frescos selecionados e preparo em andamento',
          icon: ChefHat,
        },
        {
          key: 'em_rota',
          title: '3. Em Rota de Entrega',
          description: 'Entregador em deslocamento com seu pacote aquecido até seu endereço',
          icon: Bike,
        },
        {
          key: 'finalizado',
          title: '4. Entregue',
          description: 'Pedido entregue com sucesso! Bom apetite!',
          icon: PackageCheck,
        },
      ];

  const getStatusIndex = (st: OrderStatus): number => {
    switch (st) {
      case 'recebido':
        return 0;
      case 'em_producao':
        return 1;
      case 'em_rota':
        return 2;
      case 'finalizado':
        return 3;
      default:
        return 0;
    }
  };

  const currentIndex = getStatusIndex(order.status);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 animate-in fade-in duration-200">
      {/* SELETOR E LISTA DE MÚLTIPLOS PEDIDOS DO CLIENTE */}
      {allOrders && allOrders.length > 0 && (
        <div className="mb-6 p-4 rounded-3xl bg-white border-2 border-amber-300 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-amber-100">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xs">
                {allOrders.length}
              </span>
              <span className="text-xs font-black uppercase text-slate-900 tracking-wide">
                {allOrders.length === 1 ? 'Seu Pedido em Andamento' : `Seus Pedidos Realizados (${allOrders.length})`}
              </span>
            </div>

            <button
              type="button"
              onClick={onNewOrder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs transition-all active:scale-95 shadow-xs cursor-pointer self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>+ Fazer Mais um Pedido</span>
            </button>
          </div>

          {/* Abas de Navegação entre os Pedidos */}
          {allOrders.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {allOrders.map((o) => {
                const isSelected = order.id === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrder && onSelectOrder(o.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-black shrink-0 transition-all cursor-pointer flex items-center gap-2 border ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-xs ring-2 ring-amber-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300'
                    }`}
                  >
                    <span>{formatOrderDisplayId(o.displayId)}</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                        o.status === 'recebido'
                          ? 'bg-amber-100 text-amber-950'
                          : o.status === 'em_producao'
                          ? 'bg-blue-100 text-blue-900'
                          : o.status === 'em_rota'
                          ? 'bg-purple-100 text-purple-900'
                          : 'bg-emerald-100 text-emerald-950'
                      }`}
                    >
                      {o.status === 'recebido'
                        ? '1. Recebido'
                        : o.status === 'em_producao'
                        ? '2. Preparo'
                        : o.status === 'em_rota'
                        ? '3. Rota'
                        : '4. Entregue'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Table Special Live Notification Banner */}
      {isTable && order.status === 'em_rota' && (
        <div className="mb-6 p-4 sm:p-5 rounded-3xl bg-amber-400 text-slate-950 border-2 border-amber-500 shadow-lg flex items-center gap-3.5 sm:gap-4 animate-in slide-in-from-top-2">
          <div className="w-12 h-12 rounded-2xl bg-slate-950 text-amber-400 flex items-center justify-center shrink-0 shadow-md">
            <UtensilsCrossed className="w-6 h-6 stroke-[2.4]" />
          </div>
          <div>
            <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md bg-slate-950 text-amber-300 inline-block mb-1">
              Prato Pronto • Saindo Agora!
            </span>
            <h3 className="font-black text-sm sm:text-base leading-tight">
              O seu pedido já está saindo para ser entregue na sua mesa!
            </h3>
            <p className="text-xs font-semibold text-slate-900 mt-0.5">
              Nossa equipe já está a caminho com o seu pedido para a <strong>{tableLabel}</strong>. Fique à vontade!
            </p>
          </div>
        </div>
      )}

      {isTable && order.status === 'em_producao' && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-slate-900 flex items-center gap-3 text-xs sm:text-sm">
          <ChefHat className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            <strong>Atendimento na {tableLabel}:</strong> Seus pratos estão sendo preparados fresquinhos na cozinha!
          </span>
        </div>
      )}

      {/* BANNER DE ENVIO / CONFIRMAÇÃO DO WHATSAPP DA LOJA */}
      <div className="mb-6 p-4 sm:p-5 rounded-3xl bg-emerald-600 text-white shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-2 border-emerald-400 animate-in slide-in-from-top-1">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <MessageCircle className="w-7 h-7 fill-white text-emerald-600" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-white text-emerald-950 inline-block mb-1">
              {whatsappUrl ? 'Envio Automático • WhatsApp' : 'Pedido Registrado'}
            </span>
            <h3 className="font-black text-sm sm:text-base leading-tight">
              {whatsappUrl
                ? 'Pedido Enviado para o WhatsApp da Loja!'
                : 'Pedido Confirmado no Painel da Loja!'}
            </h3>
            <p className="text-xs text-emerald-100 font-medium mt-0.5">
              {whatsappUrl
                ? 'A comanda com todos os itens foi aberta no WhatsApp da loja. Caso não tenha aberto no seu aparelho, toque no botão ao lado.'
                : 'A loja ainda não cadastrou um número de WhatsApp nas configurações, mas seu pedido já chegou no painel.'}
            </p>
          </div>
        </div>
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white hover:bg-emerald-50 text-emerald-950 font-black text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <MessageCircle className="w-4 h-4 fill-emerald-700 text-emerald-700" />
            <span>Enviar / Reenviar no WhatsApp</span>
          </a>
        )}
      </div>

      {/* CARTÃO EM DESTAQUE: PAGAMENTO VIA PIX DO PEDIDO */}
      {order.customer.paymentMethod === 'pix' && (
        <div className="mb-6 p-5 rounded-3xl bg-gradient-to-br from-emerald-50 via-white to-teal-50 border-2 border-emerald-500 shadow-lg space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-200">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5 stroke-[2.4]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                  Pagamento Instantâneo • br.gov.bcb.pix
                </span>
                <h3 className="text-sm sm:text-base font-black text-slate-950">
                  Pagamento via Pix • Pedido {order.displayId}
                </h3>
              </div>
            </div>
            <span className="px-3.5 py-1.5 rounded-xl bg-slate-950 text-emerald-300 font-mono font-black text-sm self-start sm:self-auto">
              {formatCurrency(order.total)}
            </span>
          </div>

          {orderPixPayload ? (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              {orderPixQrUrl && (
                <div className="p-2.5 rounded-2xl bg-white border-2 border-emerald-400 shadow-sm shrink-0">
                  <img
                    src={orderPixQrUrl}
                    alt="QR Code Pix do Pedido"
                    className="w-36 h-36 object-contain"
                  />
                </div>
              )}
              <div className="flex-1 w-full space-y-2.5">
                <p className="text-xs text-emerald-950 font-semibold">
                  Escaneie o QR Code ou copie o código Pix abaixo para concluir o pagamento e envie o comprovante no WhatsApp da loja.
                </p>
                <div className="p-2.5 rounded-xl bg-white border border-emerald-300">
                  <span className="text-[11px] font-mono font-bold text-slate-800 block truncate select-all">
                    {orderPixPayload}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyOrderPix}
                  className={`w-full py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm ${
                    copiedPixCode
                      ? 'bg-slate-950 text-emerald-300'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {copiedPixCode ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Código Pix Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar Pix Copia e Cola</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-emerald-950 font-semibold">
              Pagamento selecionado via <strong>Pix ({formatCurrency(order.total)})</strong>. Solicite ou confirme a chave Pix diretamente no botão de WhatsApp acima para agilizar seu pedido.
            </p>
          )}
        </div>
      )}

      {/* Header Card */}
      <div className="bg-white rounded-3xl border border-amber-200 p-6 sm:p-8 shadow-sm mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-amber-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">
                {isTable
                  ? `Etapa 04 de 04 • Atendimento na ${tableLabel}`
                  : 'Etapa 04 de 04 • Rastreamento ao Vivo'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight flex items-center gap-3">
              <span>Pedido</span>
              <span className="text-amber-600 font-mono">{order.displayId}</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Copiar código do pedido"
              >
                {copiedId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </h1>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5" />
              <span>Realizado às {formatDateTime(order.createdAt)}</span>
              <span>•</span>
              <span>Cliente: {order.customer.name}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEnableNotifications}
              disabled={pushLoading}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                pushSubscribed
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-300'
                  : notificationsActive
                  ? 'bg-amber-100 text-amber-950 border border-amber-300'
                  : 'bg-amber-400 hover:bg-amber-500 text-slate-950 shadow-xs ring-2 ring-amber-300/50'
              }`}
              title="Receber alertas sonoros e notificação push mesmo com a tela desligada"
            >
              <BellRing
                className={`w-4 h-4 ${
                  pushSubscribed
                    ? 'text-emerald-600'
                    : notificationsActive
                    ? 'text-amber-700'
                    : 'text-slate-950 animate-bounce'
                }`}
              />
              <span>
                {pushLoading
                  ? 'Ativando Push...'
                  : pushSubscribed
                  ? 'Push Tela Desligada Ativo'
                  : 'Ativar Push (Tela Desligada)'}
              </span>
            </button>

            {pushSubscribed && (
              <button
                type="button"
                onClick={handleSendTestPush}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs cursor-pointer transition-colors"
                title="Dispara uma notificação push de teste em 5 segundos"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Testar (5s)</span>
              </button>
            )}

            <PWAInstallButton compact label="Instalar App" />

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>Avisar no WhatsApp</span>
              </a>
            )}
          </div>
        </div>

        {/* Faixa de status das notificações em segundo plano */}
        {(pushFeedback || !pushSubscribed) && (
          <div className="mt-4 p-3 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-800">
              <Smartphone className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {pushFeedback ||
                  'Ative o Push para receber avisos quando o pedido entrar em preparo, sair para entrega ou chegar, mesmo com a tela desligada.'}
              </span>
            </div>
            {!pushSubscribed && (
              <button
                type="button"
                onClick={handleEnableNotifications}
                disabled={pushLoading}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-[11px] shrink-0 cursor-pointer"
              >
                {pushLoading ? 'Ativando...' : 'Ativar Agora'}
              </button>
            )}
          </div>
        )}

        {/* Live Status Analysis Stepper */}
        <div className="pt-6">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-black uppercase tracking-wider text-slate-900">
              {isTable
                ? `Status do Pedido na ${tableLabel}:`
                : 'Status da Análise do Pedido:'}
            </span>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-400 text-slate-950 animate-pulse">
              ● Atualizado em tempo real
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 relative">
            {statusSteps.map((step, idx) => {
              const isPast = idx < currentIndex;
              const isCurrent = idx === currentIndex;
              const Icon = step.icon;

              return (
                <div
                  key={step.key}
                  className={`p-4 rounded-2xl border transition-all duration-300 flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-amber-500/10 border-amber-500 ring-2 ring-amber-300 shadow-sm'
                      : isPast
                      ? 'bg-amber-50/60 border-amber-200 text-slate-700'
                      : 'bg-slate-50/50 border-slate-200 opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${
                        isCurrent
                          ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                          : isPast
                          ? 'bg-amber-400 text-amber-950 font-extrabold'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4 stroke-[2.5]" />
                    </div>

                    {isCurrent && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-400 text-slate-950">
                        Agora
                      </span>
                    )}
                    {isPast && (
                      <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-0.5">
                        <Check className="w-3 h-3 stroke-[3]" /> Concluído
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="font-extrabold text-sm text-slate-900 mb-0.5">
                      {step.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Order Itemized Summary Card */}
      <div className="bg-white rounded-3xl border border-amber-200 p-6 shadow-sm mb-6">
        <h2 className="font-black text-slate-900 text-xs uppercase tracking-wider mb-4">
          Detalhes da Comanda
        </h2>

        <div className="divide-y divide-slate-100 mb-4">
          {order.items.map((item, idx) => (
            <div key={idx} className="py-3 flex items-start justify-between gap-3 text-sm">
              <div className="flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-black text-amber-600 font-mono">
                    {item.quantity}x
                  </span>
                  <span className="font-bold text-slate-900">{item.product.name}</span>
                </div>

                {/* Complements */}
                {item.selectedComplements && item.selectedComplements.length > 0 && (
                  <div className="text-xs text-slate-600 ml-6 mt-1">
                    <span className="font-semibold text-amber-900">Complementos: </span>
                    {item.selectedComplements.map((c) => c.name).join(', ')}
                  </div>
                )}

                {/* Promotion badge */}
                {item.appliedPromotion && (
                  <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded ml-6 mt-1">
                    <Tag className="w-3 h-3" />
                    <span>Promoção aplicada ({item.appliedPromotion.promoQuantity} un)</span>
                  </div>
                )}

                {item.notes && (
                  <p className="text-xs text-slate-500 italic ml-6 mt-1">
                    Obs: {item.notes}
                  </p>
                )}
              </div>

              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatCurrency(item.totalPrice)}
              </span>
            </div>
          ))}
        </div>

        {/* Breakdown */}
        <div className="pt-3 border-t border-amber-100 space-y-1.5 text-xs text-slate-600">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatCurrency(order.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>
              {isTable
                ? 'Taxa de Serviço no Salão'
                : isPickup
                ? 'Taxa de Retirada no Balcão'
                : 'Taxa de Entrega (Delivery)'}
            </span>
            <span className="font-mono tabular-nums">
              {order.deliveryFee > 0 ? formatCurrency(order.deliveryFee) : 'Grátis'}
            </span>
          </div>
          <div className="pt-2 border-t border-amber-200 flex justify-between text-base font-black text-slate-950">
            <span>Total da Comanda</span>
            <span className="font-mono tabular-nums text-lg text-slate-950">
              {formatCurrency(order.total)}
            </span>
          </div>
        </div>

        {/* Customer & Address Details + Change info */}
        <div className="mt-5 p-4 rounded-2xl bg-amber-50/60 border border-amber-200 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
            <div className="flex items-start gap-2 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span className="font-bold shrink-0">
                {order.customer.deliveryType === 'retirada' ? 'Local de Retirada:' : 'Destino:'}
              </span>
              <span className="break-words">
                {order.customer.deliveryType === 'delivery' && order.customer.address
                  ? `${order.customer.address.street}, ${order.customer.address.number} - ${order.customer.address.neighborhood}${order.customer.address.complement ? ` (${order.customer.address.complement})` : ''} • ${order.customer.address.city}${order.customer.address.cep ? ` [CEP: ${order.customer.address.cep}]` : ''}`
                  : order.customer.deliveryType === 'mesa'
                  ? `Consumo no local - ${order.customer.tableNumber || 'Mesa não informada'}`
                  : settings.address?.trim()
                  ? `Retirada no Balcão • ${settings.address.trim()}`
                  : 'Retirada no Balcão'}
              </span>
            </div>

            {order.customer.deliveryType === 'retirada' &&
              (settings.address?.trim() || settings.storeName?.trim()) && (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                    settings.address?.trim() || settings.storeName.trim()
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-[11px] shrink-0 transition-colors"
                >
                  <Navigation className="w-3 h-3 stroke-[2.5]" />
                  <span>Ver rota</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
          </div>

          <div className="flex items-center gap-2 text-slate-700">
            <span className="font-bold">Forma de Pagamento:</span>
            <span className="capitalize">{order.customer.paymentMethod.replace('_', ' ')}</span>
          </div>

          {order.customer.paymentMethod === 'dinheiro' && order.customer.cashGiven && (
            <div className="p-2.5 rounded-xl bg-white border border-amber-300 text-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-emerald-600" />
                <span>Pago em dinheiro: {formatCurrency(order.customer.cashGiven)}</span>
              </div>
              <span className="font-black text-emerald-700">
                Troco a levar: {formatCurrency(order.customer.changeToReturn || 0)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Button to Start New Order */}
      <div className="text-center space-y-3">
        <button
          type="button"
          onClick={onNewOrder}
          className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Fazer Outro Pedido no Cardápio</span>
        </button>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
          Desenvolvido por SF TECNOLOGIA
        </p>
      </div>
    </div>
  );
};
