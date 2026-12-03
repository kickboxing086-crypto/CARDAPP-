import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  AlertCircle,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Store,
  Upload,
  User,
  KeyRound,
  Camera,
  Loader2,
  Instagram,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import { ForkKnifeIcon } from './ForkKnifeIcon';
import { CredentialSecurityChecklist } from './CredentialSecurityChecklist';
import { formatCurrency } from '../utils/formatters';
import { accountService } from '../services/accountService';
import { emailVerificationService } from '../services/emailVerificationService';
import { SubscriptionPlan, UserAccount, LandingExplanationConfig } from '../types';
import { formatBrazilPhoneInput, isValidBrazilPhone, toWhatsAppE164 } from '../utils/phoneUtils';
import {
  validateUsernameSecurity,
  validatePasswordSecurity,
  hasAccentsOrDiacritics,
} from '../utils/security';

interface LandingPageProps {
  onOpenLogin?: () => void;
  onOpenRegister?: () => void;
  onOpenDemoMenu: () => void;
  onOpenCeoPanelDirectly?: () => void;
  onLoginSuccess?: (user: UserAccount) => void;
}

function compressProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecione uma imagem válida (PNG, JPG ou WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const maxSize = 400;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenLogin,
  onOpenDemoMenu,
  onLoginSuccess,
}) => {
  const formPanelRef = useRef<HTMLDivElement | null>(null);

  const [plans, setPlans] = useState<SubscriptionPlan[]>(() =>
    accountService.getSubscriptionPlans().filter((p) => p.isActive)
  );
  const [supportWhatsapp, setSupportWhatsapp] = useState<string>(() =>
    accountService.getSupportWhatsapp()
  );
  const [landingConfig, setLandingConfig] = useState<LandingExplanationConfig>(() =>
    accountService.getLandingConfig()
  );

  useEffect(() => {
    const syncState = () => {
      setPlans(accountService.getSubscriptionPlans().filter((p) => p.isActive));
      setSupportWhatsapp(accountService.getSupportWhatsapp());
      setLandingConfig(accountService.getLandingConfig());
    };
    syncState();
    const unsub = accountService.subscribe(syncState);
    return () => unsub();
  }, []);

  const mensalPlan = plans.find((p) => p.period === 'mensal') || plans[0];
  const monthlyPrice = mensalPlan ? mensalPlan.price : 29.99;

  // Modo do painel direito: cadastro direto | login | recuperação
  const [panelMode, setPanelMode] = useState<'register' | 'login' | 'recover'>('register');
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4>(1);

  // Campos de Cadastro Direto da Loja
  const [regName, setRegName] = useState('');
  const [regStoreName, setRegStoreName] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);
  const [regLogoBase64, setRegLogoBase64] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [regTagline, setRegTagline] = useState('');
  const [regInstagram, setRegInstagram] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regError, setRegError] = useState('');
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Campos de Login
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoginLoading, setIsLoginLoading] = useState(false);

  // Recuperação de Conta
  const [recoverStep, setRecoverStep] = useState<1 | 2 | 3>(1);
  const [recoverIdentifier, setRecoverIdentifier] = useState('');
  const [identifiedAccount, setIdentifiedAccount] = useState<UserAccount | null>(null);
  const [recoverStoreNameInput, setRecoverStoreNameInput] = useState('');
  const [recoverUsernameInput, setRecoverUsernameInput] = useState('');
  const [recoverOwnerNameInput, setRecoverOwnerNameInput] = useState('');
  const [recoverEmailInput, setRecoverEmailInput] = useState('');
  const [recoverPhoneLast4Input, setRecoverPhoneLast4Input] = useState('');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');
  const [recoverRepeatPassword, setRecoverRepeatPassword] = useState('');
  const [showRecoverNewPassword, setShowRecoverNewPassword] = useState(false);
  const [showRecoverRepeatPassword, setShowRecoverRepeatPassword] = useState(false);
  const [recoverLoading, setRecoverLoading] = useState(false);
  const [recoverError, setRecoverError] = useState('');
  const [recoverSuccess, setRecoverSuccess] = useState('');

  const usernameSecurity = useMemo(() => validateUsernameSecurity(regUsername), [regUsername]);
  const passwordSecurity = useMemo(() => validatePasswordSecurity(regPassword), [regPassword]);
  const recoverPasswordSecurity = useMemo(
    () => validatePasswordSecurity(recoverNewPassword),
    [recoverNewPassword]
  );

  const usernameHasAccents = useMemo(() => hasAccentsOrDiacritics(regUsername), [regUsername]);
  const passwordHasAccents = useMemo(() => hasAccentsOrDiacritics(regPassword), [regPassword]);
  const recoverPasswordHasAccents = useMemo(
    () => hasAccentsOrDiacritics(recoverNewPassword),
    [recoverNewPassword]
  );

  const passwordsMatch = useMemo(
    () =>
      recoverNewPassword.length > 0 &&
      recoverRepeatPassword.length > 0 &&
      recoverNewPassword === recoverRepeatPassword,
    [recoverNewPassword, recoverRepeatPassword]
  );

  const previewSlug = useMemo(() => {
    const clean = regStoreName
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return clean || 'nome-da-sua-loja';
  }, [regStoreName]);

  const handleOpenWhatsappSupport = () => {
    const cleanPhone = toWhatsAppE164(supportWhatsapp || '5584986113980');
    const text =
      'Olá! Quero saber mais sobre o Cardapp, os 5 dias grátis e a assinatura mensal.';
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleProfilePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRegError('');
    setIsUploadingLogo(true);
    try {
      const compressed = await compressProfileImage(file);
      setRegLogoBase64(compressed);
    } catch (err: any) {
      setRegError(err?.message || 'Erro ao processar a foto da loja.');
    } finally {
      setIsUploadingLogo(false);
      e.target.value = '';
    }
  };

  const scrollFormTop = () => {
    if (formPanelRef.current) {
      formPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleNextRegStep = () => {
    setRegError('');

    if (regStep === 1) {
      if (!regName.trim() || regName.trim().length < 3) {
        setRegError('Informe seu nome completo (mínimo de 3 letras).');
        scrollFormTop();
        return;
      }
      if (!regStoreName.trim() || regStoreName.trim().length < 2) {
        setRegError('Informe o nome do seu estabelecimento / loja.');
        scrollFormTop();
        return;
      }
      setRegStep(2);
      scrollFormTop();
      return;
    }

    if (regStep === 2) {
      if (!regAddress.trim() || regAddress.trim().length < 5) {
        setRegError('Informe o endereço completo da loja (rua, número, bairro/cidade).');
        scrollFormTop();
        return;
      }
      if (!regLogoBase64 || !regLogoBase64.trim()) {
        setRegError('Envie a foto de perfil ou logomarca da sua loja para exibir no topo do cardápio.');
        scrollFormTop();
        return;
      }
      setRegStep(3);
      scrollFormTop();
      return;
    }

    if (regStep === 3) {
      if (!regPhone.trim() || !isValidBrazilPhone(regPhone)) {
        setRegError('Informe um número de WhatsApp válido com DDD (Ex: (11) 98765-4321).');
        scrollFormTop();
        return;
      }
      const normalizedEmail = regEmail.trim().toLowerCase();
      const emailValidation = emailVerificationService.validateEmail(normalizedEmail);
      if (!normalizedEmail || !emailValidation.isValid) {
        setRegError(emailValidation.errorMessage || 'Informe um endereço de e-mail válido.');
        scrollFormTop();
        return;
      }
      setRegStep(4);
      scrollFormTop();
    }
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (regStep < 4) {
      handleNextRegStep();
      return;
    }

    setRegError('');

    if (!regName.trim() || regName.trim().length < 3) {
      setRegStep(1);
      setRegError('Informe seu nome completo (mínimo de 3 letras).');
      scrollFormTop();
      return;
    }

    if (!regStoreName.trim() || regStoreName.trim().length < 2) {
      setRegStep(1);
      setRegError('Informe o nome do seu estabelecimento / loja.');
      scrollFormTop();
      return;
    }

    if (!regAddress.trim() || regAddress.trim().length < 5) {
      setRegStep(2);
      setRegError('Informe o endereço completo da loja (rua, número, bairro/cidade).');
      scrollFormTop();
      return;
    }

    if (!regLogoBase64 || !regLogoBase64.trim()) {
      setRegStep(2);
      setRegError('Envie a foto de perfil ou logomarca da sua loja para exibir no topo do cardápio.');
      scrollFormTop();
      return;
    }

    if (!regPhone.trim() || !isValidBrazilPhone(regPhone)) {
      setRegStep(3);
      setRegError('Informe um número de WhatsApp válido com DDD (Ex: (11) 98765-4321).');
      scrollFormTop();
      return;
    }

    const normalizedEmail = regEmail.trim().toLowerCase();
    const emailValidation = emailVerificationService.validateEmail(normalizedEmail);
    if (!normalizedEmail || !emailValidation.isValid) {
      setRegStep(3);
      setRegError(emailValidation.errorMessage || 'Informe um endereço de e-mail válido.');
      scrollFormTop();
      return;
    }

    if (!usernameSecurity.isValid) {
      if (usernameHasAccents) {
        setRegError('Não é permitido usar acentos ou cedilhas no nome de usuário.');
      } else if (regUsername.trim().length !== 8) {
        setRegError(
          `O nome de usuário deve ter exatamente 8 caracteres (digitado ${regUsername.trim().length}/8).`
        );
      } else {
        setRegError(
          'O nome de usuário deve ter exatamente 8 caracteres, com maiúscula, minúscula, número, caractere especial e sem espaços.'
        );
      }
      scrollFormTop();
      return;
    }

    if (!passwordSecurity.isValid) {
      if (passwordHasAccents) {
        setRegError('Não é permitido usar acentos ou cedilhas na senha.');
      } else if (regPassword.length !== 8) {
        setRegError(
          `A senha deve ter exatamente 8 caracteres (digitado ${regPassword.length}/8).`
        );
      } else {
        setRegError(
          'A senha deve ter exatamente 8 caracteres, com maiúscula, minúscula, número, caractere especial e sem espaços.'
        );
      }
      scrollFormTop();
      return;
    }

    setIsSubmittingReg(true);
    try {
      const res = accountService.registerClientAccount({
        name: regName.trim(),
        storeName: regStoreName.trim(),
        logoBase64: regLogoBase64,
        address: regAddress.trim(),
        tagline: regTagline.trim(),
        instagramHandle: regInstagram.trim(),
        phoneWhatsapp: regPhone.trim(),
        email: normalizedEmail,
        username: regUsername.trim(),
        password: regPassword,
      });

      if (!res.success) {
        setRegError(res.message);
        scrollFormTop();
        return;
      }

      emailVerificationService.clearSession();
      const loginRes = accountService.login(regUsername.trim(), regPassword);
      if (loginRes.success && loginRes.user && onLoginSuccess) {
        onLoginSuccess(loginRes.user);
      } else {
        setPanelMode('login');
        setLoginUsername(regUsername.trim());
        setLoginError('Loja criada com sucesso! Entre com seu usuário e senha abaixo.');
      }
    } finally {
      setIsSubmittingReg(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!loginUsername.trim() || !loginPassword.trim()) {
      setLoginError('Preencha o nome de usuário e a senha para entrar.');
      return;
    }

    setIsLoginLoading(true);
    try {
      const result = await accountService.loginAsync(loginUsername, loginPassword);
      if (result.success && result.user) {
        if (onLoginSuccess) {
          onLoginSuccess(result.user);
        } else if (onOpenLogin) {
          onOpenLogin();
        }
      } else {
        setLoginError(result.message);
      }
    } catch {
      setLoginError('Erro ao entrar na conta. Tente novamente.');
    } finally {
      setIsLoginLoading(false);
    }
  };

  const handleIdentifyAccountForRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError('');
    setRecoverSuccess('');

    const clean = recoverIdentifier.trim();
    if (!clean) {
      setRecoverError('Informe seu nome de usuário ou e-mail cadastrado.');
      return;
    }

    setRecoverLoading(true);
    try {
      const account = await accountService.findAccountByUsernameOrEmailAsync(clean);
      if (!account) {
        setRecoverError('Nenhuma conta encontrada com este usuário ou e-mail.');
        return;
      }
      setIdentifiedAccount(account);
      setRecoverStoreNameInput('');
      setRecoverUsernameInput('');
      setRecoverOwnerNameInput('');
      setRecoverEmailInput('');
      setRecoverPhoneLast4Input('');
      setRecoverStep(2);
      setRecoverSuccess('Conta localizada. Confirme os dados abaixo para redefinir sua senha.');
    } catch {
      setRecoverError('Erro ao consultar conta. Tente novamente.');
    } finally {
      setRecoverLoading(false);
    }
  };

  const handleVerifyRecoveryConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError('');
    if (!identifiedAccount) return;

    const cleanStoreInput = recoverStoreNameInput.trim().toLowerCase();
    const actualStoreName = (identifiedAccount.storeName || '').trim().toLowerCase();
    const cleanUsernameInput = recoverUsernameInput.trim().toLowerCase();
    const actualUsername = (identifiedAccount.username || '').trim().toLowerCase();
    const cleanOwnerInput = recoverOwnerNameInput.trim().toLowerCase();
    const actualOwnerName = (identifiedAccount.name || '').trim().toLowerCase();
    const cleanEmailInput = recoverEmailInput.trim().toLowerCase();
    const actualEmail = (identifiedAccount.email || '').trim().toLowerCase();
    const cleanPhoneInput = recoverPhoneLast4Input.trim().replace(/\D/g, '');
    const actualPhoneLast4 = (identifiedAccount.phoneWhatsapp || '').replace(/\D/g, '').slice(-4);

    if (!cleanStoreInput || cleanStoreInput !== actualStoreName) {
      setRecoverError('O nome da loja não confere com o cadastrado.');
      return;
    }
    if (!cleanUsernameInput || cleanUsernameInput !== actualUsername) {
      setRecoverError('O nome de usuário não confere com o cadastrado.');
      return;
    }
    if (!cleanOwnerInput || cleanOwnerInput !== actualOwnerName) {
      setRecoverError('O nome completo do responsável não confere.');
      return;
    }
    if (actualEmail && cleanEmailInput !== actualEmail) {
      setRecoverError('O e-mail oficial informado não confere.');
      return;
    }
    if (actualPhoneLast4 && (cleanPhoneInput.length !== 4 || cleanPhoneInput !== actualPhoneLast4)) {
      setRecoverError('Os 4 últimos dígitos do WhatsApp não conferem.');
      return;
    }

    setRecoverStep(3);
    setRecoverSuccess('Identidade confirmada. Crie sua nova senha abaixo.');
  };

  const handleSaveNewPasswordDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError('');

    if (!recoverNewPassword.trim() || !recoverRepeatPassword.trim()) {
      setRecoverError('Preencha a nova senha e confirme no segundo campo.');
      return;
    }
    if (recoverNewPassword !== recoverRepeatPassword) {
      setRecoverError('As senhas digitadas não coincidem.');
      return;
    }
    if (!recoverPasswordSecurity.isValid) {
      setRecoverError('A nova senha deve cumprir todos os requisitos de segurança.');
      return;
    }

    setRecoverLoading(true);
    try {
      const result = await accountService.resetPasswordDirectly(
        recoverIdentifier,
        recoverNewPassword
      );
      if (result.success && result.user) {
        if (onLoginSuccess) onLoginSuccess(result.user);
      } else {
        setRecoverError(result.message);
      }
    } catch {
      setRecoverError('Erro ao salvar nova senha. Tente novamente.');
    } finally {
      setRecoverLoading(false);
    }
  };

  const switchToLoginPanel = () => {
    setPanelMode('login');
    setLoginError('');
    scrollFormTop();
  };

  return (
    <div className="min-h-screen bg-[#FFFDF7] text-slate-900 font-sans flex flex-col">
      {/* BARRA SUPERIOR CENTRALIZADA COM O NOME Card (Branco) app (Amarelo) */}
      <header className="sticky top-0 z-40 bg-white border-b-2 border-amber-300 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-3.5 grid grid-cols-1 sm:grid-cols-3 items-center gap-3">
          {/* Esquerda (espaço de equilíbrio no desktop / link de exemplo) */}
          <div className="hidden sm:flex items-center justify-start">
            <button
              type="button"
              onClick={onOpenDemoMenu}
              className="text-xs font-bold text-slate-700 hover:text-slate-950 hover:underline transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver Cardápio Exemplo
            </button>
          </div>

          {/* CENTRO: Nome "Card" (Branco) + "app" (Amarelo) centralizado na parte superior */}
          <div className="flex items-center justify-center">
            <div className="inline-flex items-center gap-2 bg-slate-950 px-4 py-1.5 rounded-xl border-2 border-amber-400 shadow-xs">
              <div className="w-6 h-6 rounded-md bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 animate-float-soft">
                <ForkKnifeIcon className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
              <span className="font-display font-bold text-lg tracking-tight leading-none select-none">
                <span className="text-white">Card</span>
                <span className="text-amber-400">app</span>
              </span>
            </div>
          </div>

          {/* Direita: Ação principal única para quem já tem conta */}
          <div className="flex items-center justify-center sm:justify-end gap-4">
            <button
              type="button"
              onClick={onOpenDemoMenu}
              className="sm:hidden text-xs font-semibold text-slate-700 hover:text-slate-950 underline cursor-pointer whitespace-nowrap"
            >
              Ver Exemplo
            </button>
            <button
              type="button"
              onClick={() => {
                if (panelMode === 'login') {
                  setPanelMode('register');
                  scrollFormTop();
                } else {
                  switchToLoginPanel();
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs transition-colors shadow-2xs cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              {panelMode === 'login' ? (
                <>
                  <Store className="w-3.5 h-3.5" />
                  <span>Criar Minha Loja</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Entrar na Conta</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO PRINCIPAL: EXPLICAÇÃO DO VALOR MENSAL + INFORMAÇÕES PARA PREENCHER */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* COLUNA ESQUERDA: EXPLICAÇÃO CLARA SOBRE VALOR MENSAL, TESTE GRÁTIS E PLANOS */}
          <section className="lg:col-span-5 space-y-4 animate-fade-up">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                {landingConfig.heroTag}
              </p>
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-950 tracking-tight leading-snug">
                {landingConfig.heroTitle}
              </h1>
              <p className="text-sm text-slate-700 leading-relaxed">
                {landingConfig.heroSubtitle}
              </p>
            </div>

            {/* Cartão Amarelo e Branco com Explicação do Valor Mensal e Planos */}
            <div className="bg-white rounded-2xl border-2 border-amber-400 shadow-xs overflow-hidden">
              <div className="bg-amber-400 px-5 py-3.5 text-slate-950">
                <span className="text-xs font-bold uppercase tracking-wide block text-slate-900">
                  {landingConfig.monthlyCardLabel}
                </span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-950">
                    {formatCurrency(monthlyPrice)}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-slate-900">
                    {landingConfig.monthlySuffix}
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-950 mt-1.5 leading-snug">
                  {landingConfig.monthlyExplanation}
                </p>
              </div>

              <div className="p-4 sm:p-5 space-y-4 text-slate-900 bg-white">
                <div className="space-y-2 text-sm">
                  <div className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-amber-600 stroke-[2.5] shrink-0 mt-0.5" />
                    <span className="text-slate-700">
                      <strong className="text-slate-950 font-semibold">
                        {landingConfig.benefit1Title}
                      </strong>{' '}
                      {landingConfig.benefit1Text}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-amber-600 stroke-[2.5] shrink-0 mt-0.5" />
                    <span className="text-slate-700">
                      <strong className="text-slate-950 font-semibold">
                        {landingConfig.benefit2Title}
                      </strong>{' '}
                      {landingConfig.benefit2Text}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-amber-600 stroke-[2.5] shrink-0 mt-0.5" />
                    <span className="text-slate-700">
                      <strong className="text-slate-950 font-semibold">
                        {landingConfig.benefit3Title}
                      </strong>{' '}
                      {landingConfig.benefit3Text}
                    </span>
                  </div>
                </div>

                {plans.length > 0 && (
                  <div className="pt-3 border-t border-amber-200 space-y-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-900 block">
                      {landingConfig.plansSectionTitle}
                    </span>
                    <div className="divide-y divide-amber-100 text-sm">
                      {plans.map((plan) => (
                        <div
                          key={plan.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-950 block">{plan.name}</span>
                            <span className="text-xs text-slate-600 block">
                              {plan.period === 'vitalicio'
                                ? 'Acesso sem vencimento'
                                : `${plan.durationDays} dias de acesso completo`}
                            </span>
                            {plan.description && (
                              <span className="text-xs text-slate-500 block mt-0.5">
                                {plan.description}
                              </span>
                            )}
                          </div>
                          <span className="font-bold text-slate-950 text-sm tabular-nums shrink-0 bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-300">
                            {formatCurrency(plan.price)}
                            {plan.period === 'mensal' ? '/mês' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-amber-200 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenWhatsappSupport}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4 text-amber-700" />
                    <span>Falar no WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenDemoMenu}
                    className="py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ForkKnifeIcon className="w-4 h-4 text-amber-600" />
                    <span>Cardápio Demo</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* COLUNA DIREITA: FORMULÁRIO 2 EM 2 COM BOTÃO PROSSEGUIR */}
          <section
            ref={formPanelRef}
            style={{ animationDelay: '80ms' }}
            className="lg:col-span-7 animate-fade-up"
          >
            <div className="bg-white rounded-2xl border-2 border-amber-400 shadow-xs overflow-hidden">
              {/* Cabeçalho Amarelo do Formulário com Abas */}
              <div className="bg-amber-400 px-5 py-3.5 text-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold font-display tracking-tight text-slate-950">
                    {panelMode === 'register'
                      ? 'Preencha os dados para abrir sua loja'
                      : panelMode === 'login'
                      ? 'Acessar Minha Conta'
                      : 'Recuperar Acesso'}
                  </h2>
                  <p className="text-xs font-medium text-slate-900 mt-0.5">
                    {panelMode === 'register'
                      ? 'Preencha 2 informações por vez e clique em Prosseguir'
                      : panelMode === 'login'
                      ? 'Entre com o usuário e senha da sua loja'
                      : 'Confirme os dados da loja para criar uma nova senha'}
                  </p>
                </div>

                <div className="flex p-1 bg-amber-300/80 rounded-xl border border-amber-500/40 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPanelMode('register');
                      setRegError('');
                      setLoginError('');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      panelMode === 'register'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-900 hover:text-slate-950'
                    }`}
                  >
                    Criar Loja
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelMode('login');
                      setRegError('');
                      setLoginError('');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      panelMode === 'login' || panelMode === 'recover'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-900 hover:text-slate-950'
                    }`}
                  >
                    Já Tenho Conta
                  </button>
                </div>
              </div>

              {/* CORPO DO FORMULÁRIO EM FUNDO BRANCO LEGÍVEL */}
              <div className="p-5 sm:p-6 bg-white">
                {/* MODO 1: CADASTRO DE 2 EM 2 */}
                {panelMode === 'register' && (
                  <form onSubmit={handleRegisterSubmit} className="space-y-5 animate-in fade-in duration-200">
                    {/* Indicador de Etapas (4 etapas, 2 campos cada) */}
                    <div className="space-y-2 pb-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                        <span className="text-amber-800 font-bold">
                          Etapa {regStep} de 4
                        </span>
                        <span className="text-slate-600">
                          {regStep === 1 && 'Seu nome e nome da loja'}
                          {regStep === 2 && 'Endereço e foto da loja'}
                          {regStep === 3 && 'WhatsApp e e-mail oficial'}
                          {regStep === 4 && 'Usuário e senha (8 caracteres)'}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-amber-100 rounded-full overflow-hidden border border-amber-200">
                        <div
                          className="h-full bg-amber-400 transition-all duration-300 rounded-full"
                          style={{ width: `${(regStep / 4) * 100}%` }}
                        />
                      </div>
                    </div>

                    {regError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs sm:text-sm font-semibold flex items-start gap-2 animate-in fade-in slide-in-from-top-1 duration-200">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                        <span>{regError}</span>
                      </div>
                    )}

                    {/* ETAPA 1 DE 4: SEU NOME + NOME DA LOJA */}
                    {regStep === 1 && (
                      <div key="step-1" className="space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-900">
                              1. Seu Nome Completo *
                            </label>
                            <div className="relative">
                              <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                required
                                autoFocus
                                value={regName}
                                onChange={(e) => {
                                  setRegName(e.target.value);
                                  setRegError('');
                                }}
                                placeholder="Ex: Maria da Silva"
                                className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-900">
                              2. Nome da Loja / Estabelecimento *
                            </label>
                            <div className="relative">
                              <Store className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                required
                                value={regStoreName}
                                onChange={(e) => {
                                  setRegStoreName(e.target.value);
                                  setRegError('');
                                }}
                                placeholder="Ex: Pizzaria Bella Massa"
                                className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Prévia do Link da Loja */}
                        <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                          <span className="font-semibold text-slate-800 shrink-0">
                            Link exclusivo da sua loja:
                          </span>
                          <span className="font-mono font-semibold text-slate-950 truncate">
                            {typeof window !== 'undefined' && window.location?.host
                              ? `${window.location.host}/${previewSlug}`
                              : `/${previewSlug}`}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* ETAPA 2 DE 4: ENDEREÇO DA LOJA + FOTO DE PERFIL / LOGOMARCA */}
                    {regStep === 2 && (
                      <div key="step-2" className="space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-900">
                            3. Endereço Completo da Loja *
                          </label>
                          <div className="relative">
                            <MapPin className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              required
                              autoFocus
                              value={regAddress}
                              onChange={(e) => {
                                setRegAddress(e.target.value);
                                setRegError('');
                              }}
                              placeholder="Rua, número, bairro e cidade"
                              className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-900">
                            4. Foto de Perfil / Logomarca da Loja *
                          </label>
                          <div className="p-3.5 rounded-xl border border-dashed border-amber-400 bg-amber-50/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {regLogoBase64 ? (
                                <img
                                  src={regLogoBase64}
                                  alt="Prévia da logo da loja"
                                  className="w-12 h-12 rounded-full object-cover border-2 border-amber-400 bg-white shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-white border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                                  {isUploadingLogo ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                  ) : (
                                    <ImageIcon className="w-5 h-5" />
                                  )}
                                </div>
                              )}
                              <div className="text-left">
                                <span className="text-xs font-semibold text-slate-950 block">
                                  {regLogoBase64
                                    ? 'Logo carregada com sucesso'
                                    : isUploadingLogo
                                    ? 'Processando imagem...'
                                    : 'Envie a foto da sua loja (PNG ou JPG)'}
                                </span>
                                <span className="text-xs text-slate-600 block">
                                  Aparecerá no topo do seu cardápio digital
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <label className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer flex items-center gap-1.5 transition-colors whitespace-nowrap">
                                {regLogoBase64 ? (
                                  <Camera className="w-3.5 h-3.5" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>{regLogoBase64 ? 'Trocar Foto' : 'Escolher Foto'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleProfilePhotoChange}
                                  className="hidden"
                                />
                              </label>
                              {regLogoBase64 && (
                                <button
                                  type="button"
                                  onClick={() => setRegLogoBase64('')}
                                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:text-red-700 font-semibold text-xs cursor-pointer"
                                >
                                  Remover
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                          <summary className="text-xs font-semibold text-slate-700 cursor-pointer select-none">
                            Informações opcionais (frase de destaque e Instagram)
                          </summary>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                            <div className="space-y-1">
                              <label className="block text-xs font-medium text-slate-700">
                                Frase de Destaque
                              </label>
                              <div className="relative">
                                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={regTagline}
                                  onChange={(e) => setRegTagline(e.target.value)}
                                  placeholder="Ex: Sabor artesanal todo dia"
                                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="block text-xs font-medium text-slate-700">
                                Instagram
                              </label>
                              <div className="relative">
                                <Instagram className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={regInstagram}
                                  onChange={(e) => setRegInstagram(e.target.value)}
                                  placeholder="@sualoja"
                                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                                />
                              </div>
                            </div>
                          </div>
                        </details>
                      </div>
                    )}

                    {/* ETAPA 3 DE 4: WHATSAPP + E-MAIL OFICIAL */}
                    {regStep === 3 && (
                      <div key="step-3" className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in fade-in slide-in-from-top-1 duration-200">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-900">
                            5. WhatsApp da Loja (com DDD) *
                          </label>
                          <div className="relative">
                            <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="tel"
                              inputMode="tel"
                              maxLength={15}
                              required
                              autoFocus
                              value={regPhone}
                              onChange={(e) => {
                                setRegPhone(formatBrazilPhoneInput(e.target.value));
                                setRegError('');
                              }}
                              placeholder="(00) 00000-0000"
                              className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-900">
                            6. E-mail Oficial *
                          </label>
                          <div className="relative">
                            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="email"
                              required
                              value={regEmail}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setRegEmail(nextVal);
                                setRegError('');
                                const check = emailVerificationService.validateEmail(
                                  nextVal.trim().toLowerCase()
                                );
                                setEmailSuggestion(check.suggestion || null);
                              }}
                              placeholder="seunome@gmail.com"
                              className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                            />
                          </div>
                          {emailSuggestion &&
                            emailSuggestion !== regEmail.trim().toLowerCase() && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRegEmail(emailSuggestion);
                                  setEmailSuggestion(null);
                                }}
                                className="text-xs font-semibold text-amber-900 underline cursor-pointer mt-1 block"
                              >
                                Você quis dizer {emailSuggestion}? Toque para corrigir
                              </button>
                            )}
                        </div>
                      </div>
                    )}

                    {/* ETAPA 4 DE 4: USUÁRIO (8 CARACTERES) + SENHA (8 CARACTERES) */}
                    {regStep === 4 && (
                      <div key="step-4" className="space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
                        <p className="text-xs text-slate-700 leading-relaxed bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                          Para sua segurança, tanto o <strong>nome de usuário</strong> quanto a{' '}
                          <strong>senha</strong> devem ter exatamente <strong>8 caracteres</strong>{' '}
                          (letra maiúscula, minúscula, número e caractere especial).
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Usuário */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="block text-xs font-semibold text-slate-900">
                                7. Usuário (8 caracteres) *
                              </label>
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  usernameSecurity.isValid ? 'text-emerald-700' : 'text-slate-700'
                                }`}
                              >
                                {regUsername.length}/8
                              </span>
                            </div>
                            <div className="relative">
                              <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                required
                                autoFocus
                                minLength={8}
                                maxLength={8}
                                value={regUsername}
                                onChange={(e) => {
                                  setRegUsername(e.target.value.slice(0, 8));
                                  setRegError('');
                                }}
                                placeholder="Ex: Ana_12#@"
                                className={`w-full pl-10 pr-3 py-2.5 bg-white border rounded-xl text-sm font-mono font-semibold text-slate-950 placeholder:text-slate-400 focus:outline-none ${
                                  usernameHasAccents
                                    ? 'border-red-500 bg-red-50'
                                    : usernameSecurity.isValid
                                    ? 'border-emerald-500'
                                    : 'border-slate-300 focus:border-amber-500'
                                }`}
                              />
                            </div>
                            {usernameHasAccents && (
                              <p className="text-xs font-semibold text-red-700 flex items-center gap-1">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Sem acentos ou cedilhas</span>
                              </p>
                            )}
                            <CredentialSecurityChecklist
                              value={regUsername}
                              fieldType="username"
                              onQuickInsertChar={(char) =>
                                setRegUsername((prev) =>
                                  prev.length < 8 ? prev + char : prev
                                )
                              }
                            />
                          </div>

                          {/* Senha */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="block text-xs font-semibold text-slate-900">
                                8. Senha (8 caracteres) *
                              </label>
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  passwordSecurity.isValid ? 'text-emerald-700' : 'text-slate-700'
                                }`}
                              >
                                {regPassword.length}/8
                              </span>
                            </div>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type={showRegPassword ? 'text' : 'password'}
                                required
                                minLength={8}
                                maxLength={8}
                                value={regPassword}
                                onChange={(e) => {
                                  setRegPassword(e.target.value.slice(0, 8));
                                  setRegError('');
                                }}
                                placeholder="Ex: Cd2026@#"
                                className={`w-full pl-10 pr-10 py-2.5 bg-white border rounded-xl text-sm font-mono font-semibold text-slate-950 placeholder:text-slate-400 focus:outline-none ${
                                  passwordHasAccents
                                    ? 'border-red-500 bg-red-50'
                                    : passwordSecurity.isValid
                                    ? 'border-emerald-500'
                                    : 'border-slate-300 focus:border-amber-500'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => setShowRegPassword((s) => !s)}
                                tabIndex={-1}
                                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                {showRegPassword ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                            {passwordHasAccents && (
                              <p className="text-xs font-semibold text-red-700 flex items-center gap-1">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Sem acentos ou cedilhas</span>
                              </p>
                            )}
                            <CredentialSecurityChecklist
                              value={regPassword}
                              fieldType="password"
                              onQuickInsertChar={(char) =>
                                setRegPassword((prev) =>
                                  prev.length < 8 ? prev + char : prev
                                )
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* BOTÕES DE NAVEGAÇÃO (VOLTAR + PROSSEGUIR) */}
                    <div className="flex items-center gap-2.5 pt-2">
                      {regStep > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setRegError('');
                            setRegStep((prev) => (prev - 1) as 1 | 2 | 3 | 4);
                            scrollFormTop();
                          }}
                          className="px-4 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          <span>Voltar</span>
                        </button>
                      )}

                      {regStep < 4 ? (
                        <button
                          type="button"
                          onClick={handleNextRegStep}
                          disabled={regStep === 2 && isUploadingLogo}
                          className="flex-1 py-3 px-5 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-99 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <span>Prosseguir</span>
                          <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={isSubmittingReg || isUploadingLogo}
                          className="flex-1 py-3 px-5 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-99 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                          <span>
                            {isSubmittingReg
                              ? 'Criando sua loja...'
                              : 'Prosseguir e Criar Minha Loja'}
                          </span>
                          <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      )}
                    </div>
                  </form>
                )}

                {/* MODO 2: LOGIN */}
                {panelMode === 'login' && (
                  <form key="panel-login" onSubmit={handleLoginSubmit} className="space-y-4 animate-in fade-in duration-200">
                    {loginError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-900">
                        Usuário ou E-mail *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={loginUsername}
                          onChange={(e) => setLoginUsername(e.target.value)}
                          placeholder="Digite seu usuário cadastrado"
                          autoComplete="username"
                          className="w-full pl-10 pr-3 py-3 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold text-slate-900">
                          Senha *
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setPanelMode('recover');
                            setRecoverStep(1);
                            setRecoverError('');
                            setRecoverSuccess('');
                          }}
                          className="text-xs font-bold text-amber-800 hover:text-slate-950 underline cursor-pointer"
                        >
                          Esqueci a senha
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Digite sua senha de acesso"
                          autoComplete="current-password"
                          className="w-full pl-10 pr-10 py-3 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((s) => !s)}
                          tabIndex={-1}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoginLoading}
                      className="w-full py-3.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      <span>{isLoginLoading ? 'Autenticando...' : 'Entrar no Sistema'}</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </form>
                )}

                {/* MODO 3: RECUPERAÇÃO DE SENHA */}
                {panelMode === 'recover' && (
                  <div key="panel-recover" className="space-y-4 animate-in fade-in duration-200">
                    {recoverError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{recoverError}</span>
                      </div>
                    )}
                    {recoverSuccess && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-slate-900 text-xs font-bold flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>{recoverSuccess}</span>
                      </div>
                    )}

                    {recoverStep === 1 && (
                      <form onSubmit={handleIdentifyAccountForRecovery} className="space-y-3.5">
                        <div className="space-y-1">
                          <label className="block text-xs font-bold text-slate-900">
                            Usuário ou E-mail Cadastrado *
                          </label>
                          <div className="relative">
                            <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              required
                              value={recoverIdentifier}
                              onChange={(e) => setRecoverIdentifier(e.target.value)}
                              placeholder="Digite seu usuário ou e-mail"
                              className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPanelMode('login')}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Voltar</span>
                          </button>
                          <button
                            type="submit"
                            disabled={recoverLoading}
                            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
                          >
                            {recoverLoading ? 'Buscando...' : 'Localizar Conta'}
                          </button>
                        </div>
                      </form>
                    )}

                    {recoverStep === 2 && (
                      <form onSubmit={handleVerifyRecoveryConfirmation} className="space-y-3">
                        <input
                          type="text"
                          required
                          value={recoverStoreNameInput}
                          onChange={(e) => setRecoverStoreNameInput(e.target.value)}
                          placeholder="Nome exato da sua loja *"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          required
                          value={recoverUsernameInput}
                          onChange={(e) => setRecoverUsernameInput(e.target.value)}
                          placeholder="Seu usuário de login *"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          required
                          value={recoverOwnerNameInput}
                          onChange={(e) => setRecoverOwnerNameInput(e.target.value)}
                          placeholder="Seu nome completo *"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="email"
                          required
                          value={recoverEmailInput}
                          onChange={(e) => setRecoverEmailInput(e.target.value)}
                          placeholder="Seu e-mail oficial *"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          maxLength={4}
                          value={recoverPhoneLast4Input}
                          onChange={(e) =>
                            setRecoverPhoneLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="4 últimos dígitos do WhatsApp *"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-950 focus:outline-none focus:border-amber-500"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setRecoverStep(1)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-bold text-xs cursor-pointer"
                          >
                            Voltar
                          </button>
                          <button
                            type="submit"
                            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
                          >
                            Confirmar Dados
                          </button>
                        </div>
                      </form>
                    )}

                    {recoverStep === 3 && (
                      <form onSubmit={handleSaveNewPasswordDirect} className="space-y-3">
                        <div className="relative">
                          <input
                            type={showRecoverNewPassword ? 'text' : 'password'}
                            maxLength={8}
                            required
                            value={recoverNewPassword}
                            onChange={(e) => setRecoverNewPassword(e.target.value.slice(0, 8))}
                            placeholder="Nova senha (8 caracteres) *"
                            className="w-full px-3.5 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-950 focus:outline-none focus:border-amber-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRecoverNewPassword((s) => !s)}
                            tabIndex={-1}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500"
                          >
                            {showRecoverNewPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {recoverPasswordHasAccents && (
                          <p className="text-xs font-bold text-red-700">
                            Sem acentos ou cedilhas na senha.
                          </p>
                        )}
                        <div className="relative">
                          <input
                            type={showRecoverRepeatPassword ? 'text' : 'password'}
                            maxLength={8}
                            required
                            value={recoverRepeatPassword}
                            onChange={(e) => setRecoverRepeatPassword(e.target.value.slice(0, 8))}
                            placeholder="Repita a nova senha *"
                            className="w-full px-3.5 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-950 focus:outline-none focus:border-amber-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRecoverRepeatPassword((s) => !s)}
                            tabIndex={-1}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500"
                          >
                            {showRecoverRepeatPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <CredentialSecurityChecklist
                          value={recoverNewPassword}
                          fieldType="password"
                          onQuickInsertChar={(char) =>
                            setRecoverNewPassword((prev) =>
                              prev.length < 8 ? prev + char : prev
                            )
                          }
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setRecoverStep(1)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-bold text-xs cursor-pointer"
                          >
                            Voltar
                          </button>
                          <button
                            type="submit"
                            disabled={
                              !recoverPasswordSecurity.isValid ||
                              !passwordsMatch ||
                              recoverLoading
                            }
                            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                          >
                            {recoverLoading ? 'Salvando...' : 'Salvar Nova Senha'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* RODAPÉ DISCRETO */}
      <footer className="py-5 px-4 border-t border-amber-200 bg-white text-center text-xs text-slate-600">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="font-bold text-slate-900">
            Cardapp · Desenvolvido por SF Tecnologia
          </span>
          <a
            href="https://instagram.com/cardapp.us"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-bold text-slate-900 hover:text-amber-700 transition-colors"
          >
            <Instagram className="w-3.5 h-3.5 text-pink-600" />
            <span>Instagram: @Cardapp.us</span>
          </a>
          <span>© {new Date().getFullYear()} · Todos os direitos reservados</span>
        </div>
      </footer>
    </div>
  );
};
