import React, { useState, useEffect, useMemo } from 'react';
import {
  Lock,
  User,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Mail,
  Store,
  Phone,
  CheckCircle2,
  X,
  Check,
  ShieldAlert,
  MessageCircle,
  KeyRound,
  Loader2,
  Camera,
  Upload,
  MapPin,
  Instagram,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import { accountService } from '../services/accountService';
import { emailVerificationService } from '../services/emailVerificationService';
import { UserAccount } from '../types';
import {
  validateUsernameSecurity,
  validatePasswordSecurity,
  hasAccentsOrDiacritics,
} from '../utils/security';
import { formatBrazilPhoneInput, isValidBrazilPhone } from '../utils/phoneUtils';
import { ForkKnifeIcon } from './ForkKnifeIcon';
import { CredentialSecurityChecklist } from './CredentialSecurityChecklist';
import {
  loadLoginModalDraft,
  saveLoginModalDraft,
  peekExplicitLoginModeOverride,
  consumeExplicitLoginModeOverride,
} from '../utils/viewStatePersistence';

interface LoginModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onLoginSuccess: (user: UserAccount) => void;
  isStandalone?: boolean;
  initialMode?: 'login' | 'register';
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  isStandalone = false,
  initialMode = 'login',
}) => {
  const initialDraft = useMemo(() => {
    const explicitMode = peekExplicitLoginModeOverride();
    if (explicitMode) return null;
    return loadLoginModalDraft();
  }, []);

  // Mode: 'login' | 'register' | 'recover'
  const [activeMode, setActiveMode] = useState<'login' | 'register' | 'recover'>(() => {
    const m = initialDraft?.activeMode;
    if (m === 'login' || m === 'register' || m === 'recover') return m;
    return initialMode;
  });

  // Login Form State
  const [loginUsername, setLoginUsername] = useState(() => initialDraft?.loginUsername || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoginLoading, setIsLoginLoading] = useState(false);

  // Cadastro Passo a Passo (2 em 2 campos)
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(() => {
    const s = Number(initialDraft?.wizardStep);
    if (s >= 1 && s <= 4) return s as 1 | 2 | 3 | 4;
    if (s > 4) return 4;
    return 1;
  });
  const [regName, setRegName] = useState(() => initialDraft?.regName || '');
  const [regStoreName, setRegStoreName] = useState(() => initialDraft?.regStoreName || '');
  const [regAddress, setRegAddress] = useState(() => initialDraft?.regAddress || '');
  const [regTagline, setRegTagline] = useState(() => initialDraft?.regTagline || '');
  const [regInstagram, setRegInstagram] = useState(() => initialDraft?.regInstagram || '');
  const [regLogoBase64, setRegLogoBase64] = useState(() => initialDraft?.regLogoBase64 || '');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [regPhone, setRegPhone] = useState(() => formatBrazilPhoneInput(initialDraft?.regPhone || ''));
  const [regEmail, setRegEmail] = useState(() => initialDraft?.regEmail || '');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);
  const [regUsername, setRegUsername] = useState(() => initialDraft?.regUsername || '');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regError, setRegError] = useState('');

  // Recuperação de Conta CEO
  const [recoverStep, setRecoverStep] = useState<1 | 2 | 3>(() => {
    const rs = initialDraft?.recoverStep;
    if (rs === 1 || rs === 2 || rs === 3) return rs;
    return 1;
  });
  const [recoverIdentifier, setRecoverIdentifier] = useState(
    () => initialDraft?.recoverIdentifier || ''
  );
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

  // Validações em tempo real de Usuário e Senha (Cadastro)
  const usernameSecurity = useMemo(() => validateUsernameSecurity(regUsername), [regUsername]);
  const passwordSecurity = useMemo(() => validatePasswordSecurity(regPassword), [regPassword]);

  // Validação em tempo real da Nova Senha (Recuperação)
  const recoverPasswordSecurity = useMemo(
    () => validatePasswordSecurity(recoverNewPassword),
    [recoverNewPassword]
  );

  // Alertas de acentos em tempo real
  const usernameHasAccents = useMemo(() => hasAccentsOrDiacritics(regUsername), [regUsername]);
  const passwordHasAccents = useMemo(() => hasAccentsOrDiacritics(regPassword), [regPassword]);
  const recoverPasswordHasAccents = useMemo(
    () => hasAccentsOrDiacritics(recoverNewPassword),
    [recoverNewPassword]
  );

  // Validação se Nova Senha e Repita a Senha conferem
  const passwordsMatch = useMemo(
    () =>
      recoverNewPassword.length > 0 &&
      recoverRepeatPassword.length > 0 &&
      recoverNewPassword === recoverRepeatPassword,
    [recoverNewPassword, recoverRepeatPassword]
  );
  const passwordsMismatch = useMemo(
    () =>
      recoverRepeatPassword.length > 0 && recoverNewPassword !== recoverRepeatPassword,
    [recoverNewPassword, recoverRepeatPassword]
  );

  useEffect(() => {
    const explicitMode = consumeExplicitLoginModeOverride();
    if (explicitMode) {
      setActiveMode(explicitMode);
      setWizardStep(1);
      setRecoverStep(1);
      setRecoverIdentifier('');
      setIdentifiedAccount(null);
      setRecoverStoreNameInput('');
      setRecoverUsernameInput('');
      setRecoverOwnerNameInput('');
      setRecoverEmailInput('');
      setRecoverPhoneLast4Input('');
      setRecoverNewPassword('');
      setRecoverRepeatPassword('');
      setRegError('');
      setLoginError('');
      setRecoverError('');
      setRecoverSuccess('');
      setEmailSuggestion(null);
    }
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    saveLoginModalDraft({
      activeMode,
      loginUsername,
      wizardStep,
      regName,
      regStoreName,
      regAddress,
      regTagline,
      regInstagram,
      regLogoBase64,
      regPhone,
      regEmail,
      regUsername,
      recoverStep: identifiedAccount ? recoverStep : 1,
      recoverIdentifier,
    });
  }, [
    isOpen,
    activeMode,
    loginUsername,
    wizardStep,
    regName,
    regStoreName,
    regAddress,
    regTagline,
    regInstagram,
    regLogoBase64,
    regPhone,
    regEmail,
    regUsername,
    recoverStep,
    recoverIdentifier,
    identifiedAccount,
  ]);

  const compressProfileImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) {
        reject(new Error('Selecione um arquivo de imagem válido (PNG, JPG ou WebP).'));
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
      setRegError(err?.message || 'Erro ao processar a foto de perfil da loja.');
    } finally {
      setIsUploadingLogo(false);
      e.target.value = '';
    }
  };

  if (!isOpen) return null;

  // Login Tradicional por Usuário e Senha (com sincronização cross-device)
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!loginUsername.trim() || !loginPassword.trim()) {
      setLoginError('Por favor, preencha o nome de usuário e a senha.');
      return;
    }

    setIsLoginLoading(true);
    try {
      const result = await accountService.loginAsync(loginUsername, loginPassword);
      if (result.success && result.user) {
        saveLoginModalDraft(null);
        onLoginSuccess(result.user);
      } else {
        setLoginError(result.message);
      }
    } catch {
      setLoginError('Erro ao entrar na conta. Tente novamente.');
    } finally {
      setIsLoginLoading(false);
    }
  };

  // Avançar no Wizard de Cadastro (2 em 2 campos -> botão Prosseguir)
  const handleNextWizardStep = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setRegError('');

    if (wizardStep === 1) {
      if (!regName.trim() || regName.trim().length < 3) {
        setRegError('Por favor, informe seu nome completo (mínimo de 3 letras).');
        return;
      }
      if (!regStoreName.trim() || regStoreName.trim().length < 2) {
        setRegError('Por favor, informe o nome do seu estabelecimento / loja.');
        return;
      }
      setWizardStep(2);
    } else if (wizardStep === 2) {
      if (!regAddress.trim() || regAddress.trim().length < 5) {
        setRegError('Por favor, informe o endereço completo da loja (Rua, número e bairro/cidade).');
        return;
      }
      if (!regLogoBase64 || !regLogoBase64.trim()) {
        setRegError('A foto de perfil (logomarca) da loja é obrigatória antes de prosseguir.');
        return;
      }
      setWizardStep(3);
    } else if (wizardStep === 3) {
      if (!regPhone.trim() || !isValidBrazilPhone(regPhone)) {
        setRegError('Por favor, informe um número de WhatsApp válido com DDD (Ex: (11) 98765-4321).');
        return;
      }
      const cleanEmail = regEmail.trim().toLowerCase();
      if (!cleanEmail) {
        setRegError('O e-mail é obrigatório para identificar e recuperar sua conta com segurança.');
        return;
      }
      const validation = emailVerificationService.validateEmail(cleanEmail);
      if (!validation.isValid) {
        setRegError(validation.errorMessage || 'Por favor, informe um endereço de e-mail válido.');
        return;
      }
      setWizardStep(4);
    } else if (wizardStep === 4) {
      handleFinishRegistration();
    }
  };

  // Voltar um passo no wizard
  const handlePrevWizardStep = () => {
    setRegError('');
    if (wizardStep > 1) {
      setWizardStep((prev) => (prev - 1) as 1 | 2 | 3 | 4);
    }
  };

  // Finalizar Cadastro e Entrar Imediatamente com 5 Dias Grátis
  const handleFinishRegistration = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setRegError('');

    if (!regName.trim() || regName.trim().length < 3) {
      setWizardStep(1);
      setRegError('Informe seu nome completo antes de concluir o cadastro.');
      return;
    }

    if (!regStoreName.trim() || regStoreName.trim().length < 2) {
      setWizardStep(1);
      setRegError('Informe o nome do estabelecimento antes de criar seu acesso.');
      return;
    }

    if (!regAddress.trim() || regAddress.trim().length < 5) {
      setWizardStep(2);
      setRegError('Informe o endereço completo da loja antes de concluir o cadastro.');
      return;
    }

    if (!regLogoBase64 || !regLogoBase64.trim()) {
      setWizardStep(2);
      setRegError('Envie a foto de perfil da sua loja antes de finalizar o cadastro.');
      return;
    }

    if (!regPhone.trim() || !isValidBrazilPhone(regPhone)) {
      setWizardStep(3);
      setRegError('Informe um WhatsApp válido com DDD antes de concluir o cadastro.');
      return;
    }

    const normalizedEmail = regEmail.trim().toLowerCase();
    const emailValidation = emailVerificationService.validateEmail(normalizedEmail);
    if (!normalizedEmail || !emailValidation.isValid) {
      setWizardStep(3);
      setRegError(emailValidation.errorMessage || 'Informe um e-mail válido antes de concluir o cadastro.');
      return;
    }

    if (!usernameSecurity.isValid) {
      setWizardStep(4);
      if (usernameHasAccents) {
        setRegError('Não é permitido adicionar acentos nem cedilhas no nome de usuário.');
      } else if (regUsername.trim().length !== 8) {
        setRegError(`O nome de usuário deve ter exatamente 8 caracteres (digitado ${regUsername.trim().length}/8).`);
      } else {
        setRegError('Verifique todos os requisitos do nome de usuário (8 caracteres, maiúscula, minúscula, número e especial).');
      }
      return;
    }

    if (!passwordSecurity.isValid) {
      setWizardStep(4);
      if (passwordHasAccents) {
        setRegError('Não é permitido adicionar acentos nem cedilhas na senha.');
      } else if (regPassword.length !== 8) {
        setRegError(`A senha deve ter exatamente 8 caracteres (digitado ${regPassword.length}/8).`);
      } else {
        setRegError('Verifique todos os requisitos da senha (8 caracteres, maiúscula, minúscula, número e especial).');
      }
      return;
    }

    // Registra a conta com 5 dias grátis de período de teste (sem necessidade de aprovação) e obrigações da loja salvas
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
      return;
    }

    emailVerificationService.clearSession();

    // Faz o login automático na nova conta criada
    const loginRes = accountService.login(regUsername.trim(), regPassword);
    if (loginRes.success && loginRes.user) {
      saveLoginModalDraft(null);
      onLoginSuccess(loginRes.user);
    } else {
      setActiveMode('login');
      setLoginError('Conta criada com sucesso! Faça seu login abaixo.');
    }
  };

  // 1. Identificar conta por Nome de Usuário ou E-mail (com busca local e Firestore)
  const handleIdentifyAccountForRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError('');
    setRecoverSuccess('');

    const clean = recoverIdentifier.trim();
    if (!clean) {
      setRecoverError('Por favor, informe seu nome de usuário ou e-mail cadastrado.');
      return;
    }

    // Se digitou algo parecendo e-mail (contém @), faz validação básica de formato
    if (clean.includes('@')) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(clean)) {
        setRecoverError('O e-mail informado não é válido. Verifique se digitou corretamente.');
        return;
      }
    }

    setRecoverLoading(true);
    try {
      const account = await accountService.findAccountByUsernameOrEmailAsync(clean);
      if (!account) {
        setRecoverError('Nenhuma conta encontrada com este usuário ou e-mail. Verifique a digitação ou cadastre sua loja.');
        return;
      }

      setIdentifiedAccount(account);
      setRecoverStoreNameInput('');
      setRecoverUsernameInput('');
      setRecoverOwnerNameInput('');
      setRecoverEmailInput('');
      setRecoverPhoneLast4Input('');
      setRecoverStep(2);
      setRecoverSuccess('Conta localizada! Para segurança do CEO, confirme todas as informações da loja e do titular abaixo.');
    } catch {
      setRecoverError('Erro ao consultar banco de dados. Tente novamente.');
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
    const actualPhone = (identifiedAccount.phoneWhatsapp || '').replace(/\D/g, '');
    const actualPhoneLast4 = actualPhone.slice(-4);

    if (!cleanStoreInput || cleanStoreInput !== actualStoreName) {
      setRecoverError('O nome da loja / estabelecimento não confere com o cadastrado nesta conta.');
      return;
    }

    if (!cleanUsernameInput || cleanUsernameInput !== actualUsername) {
      setRecoverError('O nome de usuário (login) não confere com o cadastrado nesta conta.');
      return;
    }

    if (!cleanOwnerInput || cleanOwnerInput !== actualOwnerName) {
      setRecoverError('O nome completo do responsável (CEO) não confere com o cadastrado nesta conta.');
      return;
    }

    if (actualEmail && cleanEmailInput !== actualEmail) {
      setRecoverError('O e-mail oficial informado não confere com o cadastrado nesta conta.');
      return;
    }

    if (actualPhoneLast4 && (cleanPhoneInput.length !== 4 || cleanPhoneInput !== actualPhoneLast4)) {
      setRecoverError('Os 4 últimos dígitos do WhatsApp não conferem com o cadastrado nesta conta.');
      return;
    }

    setRecoverStep(3);
    setRecoverSuccess('Identidade do CEO confirmada! Crie sua nova senha de segurança abaixo.');
  };

  // 2. Salvar Nova Senha e Repita a Senha com Criptografia no Firebase
  const handleSaveNewPasswordDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError('');

    if (!recoverNewPassword.trim() || !recoverRepeatPassword.trim()) {
      setRecoverError('Preencha a Nova Senha e confirme no campo Repita a Senha.');
      return;
    }

    if (recoverNewPassword !== recoverRepeatPassword) {
      setRecoverError('As senhas digitadas não coincidem. Digite exatamente a mesma senha nos dois campos.');
      return;
    }

    if (!recoverPasswordSecurity.isValid) {
      if (recoverPasswordHasAccents) {
        setRecoverError('Não é permitido adicionar acentos ou cedilhas na senha.');
      } else {
        setRecoverError('A nova senha precisa cumprir todos os requisitos de segurança indicados.');
      }
      return;
    }

    setRecoverLoading(true);

    try {
      const result = await accountService.resetPasswordDirectly(
        recoverIdentifier,
        recoverNewPassword
      );

      if (result.success && result.user) {
        saveLoginModalDraft(null);
        onLoginSuccess(result.user);
      } else {
        setRecoverError(result.message);
      }
    } catch {
      setRecoverError('Erro ao salvar nova senha. Tente novamente.');
    } finally {
      setRecoverLoading(false);
    }
  };

  const formContent = (
    <div className="bg-white rounded-3xl max-w-sm sm:max-w-lg w-full shadow-2xl border-2 border-amber-300 overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col">
      {/* Top Header */}
      <div className="bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 p-5 sm:p-6 text-slate-950 relative">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-950/10 hover:bg-slate-950/20 text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="w-11 h-11 rounded-2xl bg-slate-950 text-amber-400 flex items-center justify-center mb-3 shadow-md">
          {activeMode === 'login' ? (
            <Lock className="w-5 h-5 stroke-[2.5]" />
          ) : activeMode === 'recover' ? (
            <KeyRound className="w-5 h-5 stroke-[2.5]" />
          ) : (
            <Store className="w-5 h-5 stroke-[2.5]" />
          )}
        </div>

        <h2 className="text-base sm:text-lg font-bold tracking-tight font-display">
          {activeMode === 'login'
            ? 'Acessar Minha Conta'
            : activeMode === 'recover'
            ? 'Recuperação de Conta'
            : 'Cadastro da Loja'}
        </h2>
        <p className="text-xs text-slate-900 font-medium mt-0.5">
          {activeMode === 'login'
            ? 'Área de acesso para o lojista e administrador'
            : activeMode === 'recover'
            ? 'Recupere sua senha via E-mail ou Nome de Usuário'
            : 'Preencha 2 informações por vez e clique em Prosseguir'}
        </p>

        {/* Tab Switcher: Login vs Cadastro */}
        <div className="mt-4 flex p-1 bg-slate-950/15 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveMode('login');
              setLoginError('');
              setRegError('');
              setRecoverError('');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeMode === 'login'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-900/80 hover:text-slate-950'
            }`}
          >
            Acessar Conta
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveMode('register');
              setWizardStep(1);
              setLoginError('');
              setRegError('');
              setRecoverError('');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeMode === 'register'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-900/80 hover:text-slate-950'
            }`}
          >
            Cadastrar Loja
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-5 sm:p-6 space-y-4 bg-white overflow-y-auto max-h-[75vh]">
        {/* ============================================================== */}
        {/* ABA 1: LOGIN TRADICIONAL + GOOGLE OAUTH + RECUPERAÇÃO          */}
        {/* ============================================================== */}
        {activeMode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}



            {/* Usuário */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black text-slate-800 uppercase tracking-wide">
                Usuário
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Digite seu usuário cadastrado"
                  autoComplete="username"
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-200 transition-all text-slate-900"
                />
              </div>
              <CredentialSecurityChecklist value={loginUsername} fieldType="username" compact />
            </div>

            {/* Senha */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-black text-slate-800 uppercase tracking-wide">
                  Senha
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setActiveMode('recover');
                    setRecoverStep(1);
                    setRecoverError('');
                    setRecoverSuccess('');
                  }}
                  className="text-[11px] font-medium text-amber-800 hover:text-amber-950 hover:underline cursor-pointer"
                >
                  Esqueci a senha
                </button>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Digite sua senha de acesso"
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-200 transition-all text-slate-900"
                />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <CredentialSecurityChecklist value={loginPassword} fieldType="password" compact />
              </div>

            <button
              type="submit"
              disabled={isLoginLoading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-98 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              {isLoginLoading ? (
                <span>Autenticando...</span>
              ) : (
                <>
                  <span>Entrar no Sistema</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              )}
            </button>

            <div className="pt-2 text-center">
              <p className="text-xs text-slate-500">
                Ainda não tem uma conta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setActiveMode('register');
                    setWizardStep(1);
                  }}
                  className="text-amber-800 font-extrabold hover:underline cursor-pointer"
                >
                  Cadastre sua loja agora
                </button>
              </p>
            </div>
          </form>
        )}

        {/* ============================================================== */}
        {/* ABA 2: CADASTRO DE 2 EM 2 CAMPOS COM BOTÃO PROSSEGUIR          */}
        {/* ============================================================== */}
        {activeMode === 'register' && (
          <div className="space-y-4">
            {/* Barra de Progresso do Wizard (1 a 4) */}
            <div className="space-y-1.5 pb-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="text-amber-800 font-bold">
                  Etapa {wizardStep} de 4
                </span>
                <span className="text-slate-600">
                  {wizardStep === 1 && 'Nome e Loja'}
                  {wizardStep === 2 && 'Endereço e Foto'}
                  {wizardStep === 3 && 'WhatsApp e E-mail'}
                  {wizardStep === 4 && 'Usuário e Senha (8 caract.)'}
                </span>
              </div>
              <div className="w-full bg-amber-100 rounded-full h-2 overflow-hidden border border-amber-200">
                <div
                  className="bg-amber-400 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${(wizardStep / 4) * 100}%` }}
                />
              </div>
            </div>

            {/* Mensagem de Erro Geral */}
            {regError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{regError}</span>
              </div>
            )}

            {/* ETAPA 1 DE 4: SEU NOME + NOME DA LOJA */}
            {wizardStep === 1 && (
              <form onSubmit={handleNextWizardStep} className="space-y-4 animate-in fade-in duration-150">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 font-display">
                    Dados iniciais da sua loja
                  </h3>
                  <p className="text-xs text-slate-600">
                    Informe seu nome completo e o nome do seu estabelecimento.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      1. Seu Nome Completo *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        name="cardapp-owner-name"
                        autoComplete="off"
                        autoFocus
                        required
                        value={regName}
                        onChange={(e) => {
                          setRegName(e.target.value);
                          setRegError('');
                        }}
                        placeholder="Digite seu nome completo"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      2. Nome da Loja / Estabelecimento *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Store className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        value={regStoreName}
                        onChange={(e) => {
                          setRegStoreName(e.target.value);
                          setRegError('');
                        }}
                        placeholder="Ex: Pizzaria Bella Massa"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {/* Prévia do Link da Loja */}
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-950 shrink-0">Link da loja:</span>
                  <span className="font-mono font-semibold text-slate-900 truncate">
                    {typeof window !== 'undefined' && window.location?.host ? `${window.location.host}/` : '/'}
                    {regStoreName.trim()
                      ? regStoreName
                          .toLowerCase()
                          .trim()
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '')
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-+|-+$/g, '')
                      : 'nome-da-sua-loja'}
                  </span>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                >
                  <span>Prosseguir</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              </form>
            )}

            {/* ETAPA 2 DE 4: ENDEREÇO + FOTO DE PERFIL */}
            {wizardStep === 2 && (
              <form onSubmit={handleNextWizardStep} className="space-y-4 animate-in fade-in duration-150">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 font-display">
                    Endereço e logomarca da loja
                  </h3>
                  <p className="text-xs text-slate-600">
                    Informe o endereço e envie a foto que aparecerá no topo do seu cardápio.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      3. Endereço Completo da Loja *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        autoFocus
                        required
                        value={regAddress}
                        onChange={(e) => {
                          setRegAddress(e.target.value);
                          setRegError('');
                        }}
                        placeholder="Rua, número, bairro e cidade"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      4. Foto de Perfil / Logomarca da Loja *
                    </label>
                    <div className="p-3.5 rounded-xl border border-dashed border-amber-400 bg-amber-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {regLogoBase64 ? (
                          <img
                            src={regLogoBase64}
                            alt="Foto de perfil da loja"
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
                          <span className="text-xs font-semibold text-slate-900 block">
                            {regLogoBase64
                              ? 'Foto carregada com sucesso'
                              : isUploadingLogo
                              ? 'Processando imagem...'
                              : 'Envie a foto da loja (PNG ou JPG)'}
                          </span>
                          <span className="text-xs text-slate-500 block">
                            Exibida no topo do cardápio
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer flex items-center gap-1.5">
                          {regLogoBase64 ? <Camera className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{regLogoBase64 ? 'Trocar' : 'Escolher Foto'}</span>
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
                            className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-600 hover:text-red-700 font-semibold text-xs cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <summary className="text-xs font-semibold text-slate-700 cursor-pointer">
                      Opcionais (frase de destaque e Instagram)
                    </summary>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5">
                      <div className="relative">
                        <FileText className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={regTagline}
                          onChange={(e) => setRegTagline(e.target.value)}
                          placeholder="Frase de destaque"
                          className="w-full pl-8 pr-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="relative">
                        <Instagram className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={regInstagram}
                          onChange={(e) => setRegInstagram(e.target.value)}
                          placeholder="@sualoja"
                          className="w-full pl-8 pr-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </details>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handlePrevWizardStep}
                    className="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isUploadingLogo}
                    className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <span>Prosseguir</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </form>
            )}

            {/* ETAPA 3 DE 4: WHATSAPP + E-MAIL */}
            {wizardStep === 3 && (
              <form onSubmit={handleNextWizardStep} className="space-y-4 animate-in fade-in duration-150">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 font-display">
                    Contato da loja
                  </h3>
                  <p className="text-xs text-slate-600">
                    Informe o WhatsApp para receber pedidos e seu e-mail oficial para recuperação.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      5. WhatsApp com DDD *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Phone className="w-4 h-4" />
                      </div>
                      <input
                        type="tel"
                        name="cardapp-store-whatsapp"
                        autoComplete="off"
                        inputMode="tel"
                        maxLength={15}
                        autoFocus
                        required
                        value={regPhone}
                        onChange={(e) => {
                          setRegPhone(formatBrazilPhoneInput(e.target.value));
                          setRegError('');
                        }}
                        placeholder="(00) 00000-0000"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      6. E-mail Oficial do Responsável *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type="email"
                        name="cardapp-owner-email"
                        autoComplete="off"
                        required
                        value={regEmail}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setRegEmail(nextVal);
                          setRegError('');
                          const norm = nextVal.trim().toLowerCase();
                          const check = emailVerificationService.validateEmail(norm);
                          setEmailSuggestion(check.suggestion || null);
                        }}
                        placeholder="seunome@gmail.com"
                        className="w-full pl-10 pr-3 py-2.5 border border-slate-300 bg-slate-50 focus:border-amber-500 focus:bg-white rounded-xl text-sm font-medium focus:outline-none text-slate-900"
                      />
                    </div>
                    {emailSuggestion && emailSuggestion !== regEmail.trim().toLowerCase() && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegEmail(emailSuggestion);
                          setEmailSuggestion(null);
                          setRegError('');
                        }}
                        className="w-full text-left p-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold flex items-center justify-between hover:bg-amber-100 cursor-pointer"
                      >
                        <span>Você quis dizer <strong className="underline">{emailSuggestion}</strong>?</span>
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-xs font-bold">Corrigir</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handlePrevWizardStep}
                    className="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <button
                    type="submit"
                    className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  >
                    <span>Prosseguir</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </form>
            )}

            {/* ETAPA 4 DE 4: USUÁRIO (8 CARACTERES) + SENHA (8 CARACTERES) */}
            {wizardStep === 4 && (
              <form onSubmit={handleFinishRegistration} className="space-y-4 animate-in fade-in duration-150">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 font-display">
                    Crie seu Usuário e Senha (8 caracteres)
                  </h3>
                  <p className="text-xs text-slate-600">
                    Ambos precisam ter exatamente <strong>8 caracteres</strong>, com letra maiúscula, minúscula, número e caractere especial.
                  </p>
                </div>

                {/* Usuário */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-800">
                      7. Nome de Usuário (8 caracteres) *
                    </label>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        usernameSecurity.isValid ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {regUsername.length}/8
                    </span>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      autoFocus
                      required
                      minLength={8}
                      maxLength={8}
                      value={regUsername}
                      onChange={(e) => {
                        setRegUsername(e.target.value.slice(0, 8));
                        setRegError('');
                      }}
                      placeholder="Ex: Ana_12#@"
                      className={`w-full pl-10 pr-3 py-2.5 bg-slate-50 border rounded-xl text-sm font-mono font-semibold focus:outline-none ${
                        usernameHasAccents
                          ? 'border-red-500 bg-red-50 text-red-900'
                          : usernameSecurity.isValid
                          ? 'border-emerald-500 bg-emerald-50/30 text-slate-900'
                          : 'border-slate-300 focus:border-amber-500 text-slate-900'
                      }`}
                    />
                  </div>
                  {usernameHasAccents && (
                    <p className="text-xs font-semibold text-red-700">
                      Não é permitido usar acentos ou cedilhas no usuário.
                    </p>
                  )}
                  <CredentialSecurityChecklist
                    value={regUsername}
                    fieldType="username"
                    onQuickInsertChar={(char) => {
                      setRegUsername((prev) => (prev.length < 8 ? prev + char : prev));
                      setRegError('');
                    }}
                  />
                </div>

                {/* Senha */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-800">
                      8. Senha de Acesso (8 caracteres) *
                    </label>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        passwordSecurity.isValid ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {regPassword.length}/8
                    </span>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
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
                      className={`w-full pl-10 pr-10 py-2.5 bg-slate-50 border rounded-xl text-sm font-mono font-semibold focus:outline-none ${
                        passwordHasAccents
                          ? 'border-red-500 bg-red-50 text-red-900'
                          : passwordSecurity.isValid
                          ? 'border-emerald-500 bg-emerald-50/30 text-slate-900'
                          : 'border-slate-300 focus:border-amber-500 text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passwordHasAccents && (
                    <p className="text-xs font-semibold text-red-700">
                      Não é permitido usar acentos ou cedilhas na senha.
                    </p>
                  )}
                  <CredentialSecurityChecklist
                    value={regPassword}
                    fieldType="password"
                    onQuickInsertChar={(char) => {
                      setRegPassword((prev) => (prev.length < 8 ? prev + char : prev));
                      setRegError('');
                    }}
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handlePrevWizardStep}
                    className="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <button
                    type="submit"
                    className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                    <span>Prosseguir e Criar Loja</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* ABA 3: RECUPERAÇÃO DE CONTA POR E-MAIL E GOOGLE OAUTH          */}
        {/* ============================================================== */}
        {activeMode === 'recover' && (
          <div className="space-y-4">
            {/* Feedbacks de Alerta / Sucesso */}
            {recoverError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{recoverError}</span>
              </div>
            )}

            {recoverSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{recoverSuccess}</span>
              </div>
            )}

            {/* ETAPA 1: DIGITAR NOME DE USUÁRIO OU E-MAIL */}
            {recoverStep === 1 && (
              <form onSubmit={handleIdentifyAccountForRecovery} className="space-y-4 animate-in fade-in">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black uppercase tracking-wider mb-1">
                    <ShieldCheck className="w-3 h-3 text-amber-700" />
                    <span>Recuperação Segura Criptografada</span>
                  </div>
                  <h3 className="text-base font-black text-slate-950 font-display">
                    Esqueceu sua senha de acesso?
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Informe seu <strong>Nome de Usuário</strong> ou <strong>E-mail</strong> para localizar sua conta e redefinir sua senha com segurança.
                  </p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="block text-xs font-black text-slate-800 uppercase tracking-wide">
                    Nome de Usuário ou E-mail *
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={recoverIdentifier}
                      onChange={(e) => {
                        setRecoverIdentifier(e.target.value);
                        setRecoverError('');
                      }}
                      placeholder="Ex: SeuUsuario ou seunome@gmail.com"
                      className="w-full pl-10 pr-3 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                    />
                  </div>
                </div>

                {/* Badge de Criptografia Segura */}
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 text-[11px] flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Criptografia Ativa:</strong> Todos os dados e senhas são protegidos de ponta a ponta contra vazamentos.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={!recoverIdentifier.trim() || recoverLoading}
                  className="w-full py-3.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-98 text-slate-950 font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {recoverLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Localizando Conta...</span>
                    </>
                  ) : (
                    <>
                      <span>Localizar Conta e Redefinir Senha</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </>
                  )}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMode('login');
                      setRecoverError('');
                    }}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Lembrei da senha • Voltar ao Login
                  </button>
                </div>
              </form>
            )}

            {/* ETAPA 2: CONFIRMAÇÃO DE SEGURANÇA DO CEO (LOJA, USUÁRIO, RESPONSÁVEL, E-MAIL E WHATSAPP) */}
            {recoverStep === 2 && (
              <form onSubmit={handleVerifyRecoveryConfirmation} className="space-y-4 animate-in fade-in">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black uppercase tracking-wider mb-1">
                    <ShieldCheck className="w-3 h-3 text-amber-700" />
                    <span>Validação Rigorosa do CEO</span>
                  </div>
                  <h3 className="text-base font-black text-slate-950 font-display">
                    Confirme os dados oficiais da loja e da conta
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Para proteger o acesso administrativo do CEO, preencha corretamente todas as informações vinculadas a esta conta antes de criar uma nova senha:
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  {/* 1. Nome da Loja */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                      1. Nome da Loja / Estabelecimento *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Store className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        autoFocus
                        value={recoverStoreNameInput}
                        onChange={(e) => {
                          setRecoverStoreNameInput(e.target.value);
                          setRecoverError('');
                        }}
                        placeholder="Ex: Pizzaria Bella Vista"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  {/* 2. Nome de Usuário */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                      2. Nome de Usuário (Login Exato) *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        value={recoverUsernameInput}
                        onChange={(e) => {
                          setRecoverUsernameInput(e.target.value);
                          setRecoverError('');
                        }}
                        placeholder="Ex: Ana_12#@"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  {/* 3. Nome Completo do Responsável (CEO) */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                      3. Nome Completo do Responsável (CEO) *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        autoComplete="off"
                        required
                        value={recoverOwnerNameInput}
                        onChange={(e) => {
                          setRecoverOwnerNameInput(e.target.value);
                          setRecoverError('');
                        }}
                        placeholder="Nome completo do responsável"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  {/* 4. E-mail Oficial Cadastrado */}
                  {identifiedAccount?.email && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                        4. E-mail Oficial Cadastrado *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          type="email"
                          required
                          value={recoverEmailInput}
                          onChange={(e) => {
                            setRecoverEmailInput(e.target.value);
                            setRecoverError('');
                          }}
                          placeholder="Ex: seunome@gmail.com"
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* 5. 4 Últimos Dígitos do Celular / WhatsApp */}
                  {identifiedAccount?.phoneWhatsapp && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                        {identifiedAccount?.email ? '5.' : '4.'} 4 Últimos Dígitos do WhatsApp *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                          <Phone className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={4}
                          value={recoverPhoneLast4Input}
                          onChange={(e) => {
                            setRecoverPhoneLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4));
                            setRecoverError('');
                          }}
                          placeholder="Ex: 4321"
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold tracking-widest focus:outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoverStep(1);
                      setRecoverError('');
                    }}
                    className="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <button
                    type="submit"
                    disabled={
                      !recoverStoreNameInput.trim() ||
                      !recoverUsernameInput.trim() ||
                      !recoverOwnerNameInput.trim() ||
                      (Boolean(identifiedAccount?.email) && !recoverEmailInput.trim()) ||
                      (Boolean(identifiedAccount?.phoneWhatsapp) && recoverPhoneLast4Input.length < 4)
                    }
                    className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-98 text-slate-950 font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    <span>Validar Dados e Redefinir</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </form>
            )}

            {/* ETAPA 3: NOVA SENHA E REPITA A SENHA */}
            {recoverStep === 3 && (
              <form onSubmit={handleSaveNewPasswordDirect} className="space-y-4 animate-in fade-in">
                {/* Cartão de Identificação da Conta */}
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-950">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div className="text-xs">
                    <span className="font-bold block text-emerald-900">
                      Conta Localizada: {identifiedAccount?.name || identifiedAccount?.username}
                    </span>
                    <span className="text-[11px] text-emerald-700">
                      {identifiedAccount?.storeName} • Usuário: @{identifiedAccount?.username}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <h3 className="text-base font-black text-slate-950 font-display">
                    Crie sua Nova Senha
                  </h3>
                  <p className="text-xs text-slate-500">
                    Defina sua nova senha e repita no campo abaixo para confirmar.
                  </p>
                </div>

                {/* CAMPO 1: NOVA SENHA */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-800 uppercase tracking-wide">
                      • NOVA SENHA (8 CARACTERES) *
                    </label>
                    {recoverNewPassword && (
                      <span className={`text-[10px] font-bold ${recoverPasswordSecurity.isValid ? 'text-emerald-700' : recoverNewPassword.length > 8 ? 'text-red-600' : 'text-amber-700'}`}>
                        Força: {recoverPasswordSecurity.strengthLabel} ({recoverNewPassword.length}/8)
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showRecoverNewPassword ? 'text' : 'password'}
                      autoFocus
                      required
                      minLength={8}
                      maxLength={8}
                      value={recoverNewPassword}
                      onChange={(e) => {
                        setRecoverNewPassword(e.target.value.slice(0, 8));
                        setRecoverError('');
                      }}
                      placeholder="Exatamente 8 caracteres"
                      className={`w-full pl-10 pr-10 py-3 bg-slate-50 border rounded-xl text-sm font-mono font-bold focus:outline-none transition-colors ${
                        recoverPasswordHasAccents
                          ? 'border-red-500 bg-red-50 text-red-900 ring-2 ring-red-200'
                          : recoverPasswordSecurity.isValid
                          ? 'border-emerald-500 bg-emerald-50/30 text-slate-900'
                          : 'border-slate-300 focus:border-amber-500 text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverNewPassword(!showRecoverNewPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showRecoverNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Alerta de Acentos */}
                  {recoverPasswordHasAccents && (
                    <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>Não é permitido adicionar acentos nem cedilhas na senha.</span>
                    </div>
                  )}

                  {/* Atalhos rápidos para inserir Caracteres Especiais */}
                  <div className="space-y-1 pt-0.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Toque para inserir um caractere especial (máx. 8):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {['@', '#', '$', '%', '&', '*', '!', '_', '-'].map((char) => (
                        <button
                          key={char}
                          type="button"
                          disabled={recoverNewPassword.length >= 8}
                          onClick={() => {
                            setRecoverNewPassword((prev) => (prev.length < 8 ? prev + char : prev));
                            setRecoverError('');
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-amber-100 border border-slate-300 hover:border-amber-400 rounded-lg text-xs font-mono font-black text-slate-800 hover:text-amber-950 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {char}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* CAMPO 2: REPITA A SENHA */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-black text-slate-800 uppercase tracking-wide">
                      • REPITA A SENHA *
                    </label>
                    {recoverRepeatPassword && (
                      <span className={`text-[10px] font-bold ${passwordsMatch ? 'text-emerald-700' : 'text-red-600'}`}>
                        {passwordsMatch ? 'Senhas conferem ✓' : 'Senhas não conferem'}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showRecoverRepeatPassword ? 'text' : 'password'}
                      required
                      maxLength={8}
                      value={recoverRepeatPassword}
                      onChange={(e) => {
                        setRecoverRepeatPassword(e.target.value.slice(0, 8));
                        setRecoverError('');
                      }}
                      placeholder="Repita exatamente a mesma senha"
                      className={`w-full pl-10 pr-10 py-3 bg-slate-50 border rounded-xl text-sm font-mono font-bold focus:outline-none transition-colors ${
                        passwordsMatch
                          ? 'border-emerald-500 bg-emerald-50/30 text-slate-900 ring-2 ring-emerald-200'
                          : passwordsMismatch
                          ? 'border-red-500 bg-red-50 text-red-900 ring-2 ring-red-200'
                          : 'border-slate-300 focus:border-amber-500 text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoverRepeatPassword(!showRecoverRepeatPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showRecoverRepeatPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Checklist de Validação das Obrigações de Segurança */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <span className="text-[11px] uppercase font-bold text-slate-600 block">
                    Obrigações da Nova Senha (Máximo 8 Caracteres):
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasMinLength && recoverPasswordSecurity.hasMaxLength ? 'text-emerald-700 font-bold' : recoverNewPassword.length > 8 ? 'text-red-600 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasMinLength && recoverPasswordSecurity.hasMaxLength ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : recoverNewPassword.length > 8 ? (
                        <X className="w-3.5 h-3.5 text-red-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Até 8 caracteres ({recoverNewPassword.length}/8)</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasUppercase ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasUppercase ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Letra maiúscula (A-Z)</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasLowercase ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasLowercase ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Letra minúscula (a-z)</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasNumber ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasNumber ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Número (0-9)</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasSpecialChar ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasSpecialChar ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Caractere especial (@, #...)</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasNoAccents ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}`}>
                      {recoverPasswordSecurity.hasNoAccents ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-red-600 stroke-[3]" />
                      )}
                      <span>Sem acentos ou cedilhas</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${recoverPasswordSecurity.hasNoSpaces ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {recoverPasswordSecurity.hasNoSpaces ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Sem espaços</span>
                    </div>

                    <div className={`flex items-center gap-2 transition-colors ${passwordsMatch ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                      {passwordsMatch ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300" />
                      )}
                      <span>Senhas idênticas</span>
                    </div>
                  </div>
                </div>

                {/* Banner de Proteção Segura */}
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-950 text-[11px] flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Proteção Avançada:</strong> Sua nova senha é protegida de forma segura antes do armazenamento, garantindo a privacidade da sua conta.
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoverStep(1);
                      setRecoverError('');
                    }}
                    className="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <button
                    type="submit"
                    disabled={!recoverPasswordSecurity.isValid || !passwordsMatch || recoverLoading}
                    className="flex-1 py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 active:scale-98 text-white font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {recoverLoading ? (
                      <span>Criptografando e Salvando...</span>
                    ) : (
                      <>
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>Salvar Nova Senha e Acessar Conta</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Footer branding */}
        <div className="pt-3 border-t border-slate-100 text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-display">
            CARDAPP DIGITAL • SF TECNOLOGIA
          </span>
        </div>
      </div>
    </div>
  );

  if (isStandalone) {
    return (
      <div className="min-h-screen bg-[#FFFDF7] flex flex-col items-center justify-center p-4 relative overflow-hidden">
        {/* Glow ambient background */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 sm:w-[500px] h-96 sm:h-[500px] bg-amber-300/20 blur-3xl rounded-full pointer-events-none -z-10" />

        {/* Brand Header Centralized */}
        <div className="text-center mb-6 flex flex-col items-center">
          <div className="inline-flex items-center gap-2 bg-slate-950 px-4 py-1.5 rounded-xl border-2 border-amber-400 shadow-xs mb-2">
            <div className="w-6 h-6 rounded-md bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
              <ForkKnifeIcon className="w-3.5 h-3.5 stroke-[2.2]" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight leading-none">
              <span className="text-white">Card</span>
              <span className="text-amber-400">app</span>
            </span>
          </div>
          <p className="text-xs font-bold text-slate-700">
            Portal do Lojista e Cadastro Oficial
          </p>
        </div>

        {formContent}

        <p className="mt-6 text-xs font-bold text-slate-500 text-center font-display">
          Cardapp · SF Tecnologia · Todos os direitos reservados
        </p>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
      {formContent}
    </div>
  );
};
