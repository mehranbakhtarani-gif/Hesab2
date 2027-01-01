import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import {
  BH_SPRING,
  BH_SPRING_SOFT,
  BH_TRANSITION_FAST,
  useIcePointerProps,
  useMotionAllowed,
} from './MotionPrimitives';
import { aiFetch } from '../../lib/firebase';
import { useSmartViewportLayout } from '../../hooks/useSmartViewportLayout';
import { ModalPortal } from './ModalPortal';
import Avatar from '@/components/ui/components-primitives-avatar';
import {
  computeLiveTrialBalance,
  getFiscalYearEndDate,
  normalizeFiscalYearCode,
} from '../../core/domain/accountingCore';
import {
  formatMoney,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  type AiAppCommand,
  computePartySummaries,
  parseOfflineAiAppCommands,
  parseVoiceAccountingCommand,
  runEnterpriseAuditChecks,
  runLocalCopilotQuery,
  type VoiceParsedDraft,
} from '../../core/services/enterpriseEngines';
import {
  answerBusinessSearchQuery,
  type ParsedChatVoucherAction,
} from '../../core/services/aiBusinessInsights';
import {
  buildPageContextAnalysis,
  diagnoseMetricRootCause,
  loadAiBusinessRules,
  parseBatchVoucherCommands,
  translateStatementsToPlainPersian,
  type BatchVoucherLineItem,
  type RootCauseDiagnosis,
} from '../../core/services/aiAdvancedCopilot';
import {
  AI_BEHAVIOR_CHANGED_EVENT,
  getAdaptiveStarterPrompts,
  getBehaviorProfile,
  getProficiencySummary,
  isBehaviorLearningPaused,
  recordUserBehaviorEvent,
  resetBehaviorProfile,
  setBehaviorLearningPaused,
  type AiBehaviorProfile,
} from '../../core/services/aiBehaviorCoach';
import {
  loadUiLayoutPrefs,
  saveUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
} from '../../core/storage/uiLayoutPrefs';
import {
  buildOmniscientErpContext,
  computeProactiveErpNudges,
  isSensitiveAiCommand,
  tryAnswerOmniscientLocalQuery,
  type OmniscientErpInput,
} from '../../core/services/aiOmniscientBridge';
import type {
  AccountNode,
  ChequeItem,
  CompanySettings,
  CurrencyRate,
  CurrencyUnit,
  EmployeeRecord,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  NavTab,
  PartyRecord,
  UserRole,
  VoiceAssistantLaunchRequest,
  VoiceLaunchPageContext,
} from '../../core/domain/types';
import {
  type BrowserSpeechRecognition,
  getSpeechRecognitionConstructor,
  type MediaPermissionState,
  probeMicrophonePermission,
} from './aiMediaHelpers';
import type {
  DictationPayMode,
  SecondaryAiTab,
  VisionExtracted,
  VisionScanMode,
} from './AiAssistantTools';

const loadAiAssistantTools = () =>
  import('./AiAssistantTools').then((m) => ({ default: m.AiAssistantTools }));

export const preloadAiAssistantTools = () => {
  void loadAiAssistantTools().catch(() => {});
};

const AiAssistantTools = lazy(loadAiAssistantTools);

interface AiAssistantModalProps {
  open: boolean;
  onClose: () => void;
  launchContext?: VoiceAssistantLaunchRequest | null;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  employees?: EmployeeRecord[];
  assets?: FixedAsset[];
  accounts?: AccountNode[];
  company?: CompanySettings;
  currentRole?: UserRole;
  models: LocalAiModelConfig[];
  selectedModelId: string;
  ensembleEnabled: boolean;
  voiceOutputEnabled: boolean;
  onSelectModel: (id: string) => void;
  onToggleModel: (id: string) => void;
  onUpdateModelWeight: (id: string, weight: number) => void;
  onInstallModel: (model: LocalAiModelConfig) => void;
  onToggleEnsemble: (enabled: boolean) => void;
  onToggleVoiceOutput: (enabled: boolean) => void;
  onOpenTimeMachine: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onFinalizeAllDrafts: () => number;
  onCreateInvoiceFromAi: (inv: InvoiceRecord) => void;
  onCreateJournalFromAi: (entry: JournalEntry) => void;
  onAddChequeFromAi?: (cheque: ChequeItem) => void;
  onAddPartyFromAi?: (party: PartyRecord) => void;
  onExecuteAiCommand?: (commands: AiAppCommand[]) => string[] | Promise<string[]>;
  onNotify: (msg: string) => void;
  fiscalYear?: string;
}

type AiTab = 'chat' | SecondaryAiTab;
type AiEngine = 'local_slm' | 'online_gemini';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreviewUrl?: string;
  extractedInvoice?: VisionExtracted;
  pendingVoucher?: ParsedChatVoucherAction;
  pendingVoucherCommitted?: boolean;
  batchVouchers?: BatchVoucherLineItem[];
  batchVouchersCommitted?: boolean;
  rootCause?: RootCauseDiagnosis;
  engineLabel?: string;
  appliedLabels?: string[];
  pendingCommands?: AiAppCommand[];
  pendingCommandsStatus?: 'pending' | 'executed' | 'cancelled';
  actions?: {
    type: 'navigate' | 'finalize_clean_drafts' | 'generate_debtor_reminders' | 'open_vision_scanner';
    label: string;
    module?: NavTab;
  }[];
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-ai',
  role: 'assistant',
  engineLabel: 'دستیار هوشمند بیلیون حساب',
  text: 'سلام! کنترل گزارش‌ها، اسناد حسابداری، انبار و ظاهر برنامه اینجاست. می‌توانید بپرسید، عکس فاکتور بفرستید یا با صدا فرمان دهید.',
  actions: [
    { type: 'navigate', module: 'audit', label: 'مرکز حسابرسی' },
    { type: 'navigate', module: 'reports', label: 'گزارش‌های مالی' },
  ],
};

const STARTER_PROMPTS = [
  'گزارش جامع کل برنامه و همه ماژول‌ها',
  'پیش‌بینی فروش، اتمام موجودی و نقدینگی BI',
  'وضعیت سرنخ‌ها و فرصت‌های CRM',
  'وضعیت خرید، سفارش‌ها و تطبیق سه‌جانبه',
  'وضعیت تیکت‌ها و خدمات پس از فروش',
  'مشتریان پرریسک و وضعیت اعتبارسنجی',
];

const CONTEXT_STARTER_PROMPTS: Record<VoiceLaunchPageContext, string[]> = {
  overview: STARTER_PROMPTS,
  invoices: [
    'فروش 10 کارتن نخ پلی‌استر به مجتمع صنعتی کاوه فی 240 هزار تومان',
    'فاکتورهای معوق و بدهکاران اولویت‌دار را نشان بده',
    'فروش نقدی و نسیه این ماه چقدر بوده؟',
    'ثبت فاکتور جدید را باز کن',
  ],
  inventory: [
    'وضعیت موجودی انبار و کالاهای زیر نقطه سفارش',
    'ارزش موجودی انبار FIFO چقدر است؟',
    'کدام کالاها بیشترین سود ناخالص را دارند؟',
    'چک‌آپ جامع ۱۶ بخش بیلیون حساب',
  ],
  reports: [
    'خلاصه فروش، سود و نقدینگی',
    'ترازنامه و سود و زیان را به زبان ساده فارسی در ۵ جمله توضیح بده',
    'چک‌های نزدیک سررسید را لیست کن',
    'چرا نقدینگی یا سود کم شده؟',
  ],
  ledger: [
    'تحلیل صفحه دفتر روزنامه: اسناد نامتوازن و پیش‌نویس‌ها را بررسی کن',
    'چرا هزینه‌ها بالا رفته؟',
    'خرید کاغذ ۵۰۰ هزار تومان و پرداخت پیک ۲۰۰ هزار تومان',
    'اسناد پیش‌نویس آماده قطعی‌سازی را نشان بده',
  ],
  parties: [
    'تحلیل صفحه طرف‌حساب‌ها: مشتری‌های پرریسک و بدهکاران اصلی را معرفی کن',
    'بزرگ‌ترین بدهکاران فعلی چه کسانی هستند؟',
    'چرا نقدینگی درگیر شده؟',
    'متن یادآوری محترمانه برای بدهکاران آماده کن',
  ],
  assets: [
    'تحلیل صفحه چک‌ها و دارایی‌ها: چک‌های نزدیک سررسید را بررسی کن',
    'چک‌های برگشتی و پرریسک را نشان بده',
    'چرا فشار نقدینگی در چک‌ها ایجاد شده؟',
    'وضعیت نقدینگی صندوق و بانک را بگو',
  ],
};


export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  onClose,
  launchContext,
  journals,
  invoices,
  inventory,
  cheques,
  parties,
  currencies,
  currencyUnit,
  employees,
  assets,
  accounts,
  company,
  currentRole,
  models,
  selectedModelId,
  ensembleEnabled,
  voiceOutputEnabled,
  onSelectModel,
  onToggleModel,
  onUpdateModelWeight,
  onInstallModel,
  onToggleEnsemble,
  onToggleVoiceOutput,
  onOpenTimeMachine,
  onNavigateTab,
  onFinalizeAllDrafts,
  onCreateInvoiceFromAi,
  onCreateJournalFromAi,
  onAddChequeFromAi,
  onAddPartyFromAi,
  onExecuteAiCommand,
  onNotify,
  fiscalYear = '1404',
}) => {
  const defaultDueDate = getFiscalYearEndDate(normalizeFiscalYearCode(fiscalYear));
  const [activeTab, setActiveTab] = useState<AiTab>('chat');
  const chatIceProps = useIcePointerProps();
  const [engine, setEngine] = useState<AiEngine>('local_slm');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [promptInput, setPromptInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [debtorReminders, setDebtorReminders] = useState<string[]>([]);

  // Optional inline photo / data file attached inside Chat composer
  const [chatAttachedImageUrl, setChatAttachedImageUrl] = useState('');
  const [chatAttachedMime, setChatAttachedMime] = useState('image/jpeg');
  const [chatAttachedFileName, setChatAttachedFileName] = useState('');
  const [chatAttachedTextContent, setChatAttachedTextContent] = useState('');

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const chatImageInputRef = useRef<HTMLInputElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);

  // Permissions & conversational speech recognition + TTS state
  const [micPermission, setMicPermission] = useState<MediaPermissionState>('unknown');
  const [cameraPermission, setCameraPermission] = useState<MediaPermissionState>('unknown');
  const [chatListening, setChatListening] = useState(false);
  const [chatInterimText, setChatInterimText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const chatRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  // Voice accounting state
  const [voiceText, setVoiceText] = useState('');
  const [dictationPayMode, setDictationPayMode] = useState<DictationPayMode>('credit');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  // Vision OCR state
  const [visionScanMode, setVisionScanMode] = useState<VisionScanMode>('invoice');
  const [visionImageUrl, setVisionImageUrl] = useState('');
  const [visionMime, setVisionMime] = useState('image/jpeg');
  const [visionNote, setVisionNote] = useState('');
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [visionExtracted, setVisionExtracted] = useState<VisionExtracted | null>(null);

  // What-If Simulator state
  const [fxShockPct, setFxShockPct] = useState(12);
  const [salesDeltaPct, setSalesDeltaPct] = useState(15);
  const [arDelayDays, setArDelayDays] = useState(10);
  const [geminiServerState, setGeminiServerState] = useState<
    'unknown' | 'ready' | 'missing_key' | 'offline'
  >('unknown');
  const motionAllowed = useMotionAllowed();
  const smartLayout = useSmartViewportLayout();

  const [alertsReady, setAlertsReady] = useState(false);

  useEffect(() => {
    if (!open) {
      setAlertsReady(false);
      return;
    }
    preloadAiAssistantTools();
    if (typeof window === 'undefined') {
      setAlertsReady(true);
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      setAlertsReady(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [open]);

  const parsedVoiceDraft: VoiceParsedDraft | null = useMemo(() => {
    if (!open || activeTab !== 'voice' || !voiceText.trim()) return null;
    return parseVoiceAccountingCommand(voiceText, parties, inventory);
  }, [open, activeTab, voiceText, parties, inventory]);

  const simulatorResult = useMemo(() => {
    if (!open || activeTab !== 'simulator') {
      return {
        baseCash: 0,
        projectedCash: 0,
        salesEffect: 0,
        fxEffect: 0,
        delayPenalty: 0,
        riskLevel: '',
        riskTone: 'safe',
      };
    }
    const liveTrial = computeLiveTrialBalance(journals, { includeDrafts: false });
    const baseCash =
      (liveTrial.find((r) => r.code === '10101')?.closingDebit ?? 0) +
      (liveTrial.find((r) => r.code === '10201')?.closingDebit ?? 0);
    const openAr = invoices
      .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    const fxExposure = invoices
      .filter((i) => i.currencyCode !== 'IRR')
      .reduce((s, i) => s + i.amount, 0);
    const monthlyBaseSales =
      liveTrial.find((r) => r.code === '60101')?.closingCredit || 480_000_000;
    const salesEffect = Math.round((monthlyBaseSales * salesDeltaPct) / 100);
    const fxEffect = Math.round((fxExposure * fxShockPct) / 100);
    const delayPenalty = Math.round((openAr * arDelayDays) / 90);
    const projectedCash = baseCash + salesEffect + fxEffect - delayPenalty;
    const riskLevel =
      projectedCash < 150_000_000
        ? 'هشدار نقدینگی بالا'
        : projectedCash < 280_000_000
        ? 'نیازمند مدیریت وصول مطالبات'
        : 'وضعیت نقدینگی ایمن و متعادل';
    const riskTone =
      projectedCash < 150_000_000
        ? 'error'
        : projectedCash < 280_000_000
        ? 'warning'
        : 'safe';
    return {
      baseCash,
      projectedCash,
      salesEffect,
      fxEffect,
      delayPenalty,
      riskLevel,
      riskTone,
    };
  }, [open, activeTab, journals, invoices, fxShockPct, salesDeltaPct, arDelayDays]);

  const activeModels = models.filter((m) => m.enabled);
  const selectedModel = models.find((m) => m.id === selectedModelId) ?? activeModels[0] ?? models[0];
  const proactiveAlerts = useMemo(() => {
    if (!open || (!alertsReady && activeTab !== 'alerts')) return [];
    return runEnterpriseAuditChecks({ journals, invoices, inventory, cheques, parties }).filter(
      (c) => c.status !== 'pass'
    );
  }, [open, alertsReady, activeTab, journals, invoices, inventory, cheques, parties]);

  // Sync browser permission indicators silently when available
  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let active = true;
    const queryPerm = async (name: 'microphone' | 'camera', setter: (s: MediaPermissionState) => void) => {
      try {
        const res = await navigator.permissions.query({ name: name as PermissionName });
        if (!active) return;
        if (res.state === 'granted' || res.state === 'denied') {
          setter(res.state);
        }
      } catch {
        // Browsers like Safari/Firefox may not support querying camera/microphone via Permissions API
      }
    };
    void queryPerm('microphone', setMicPermission);
    void queryPerm('camera', setCameraPermission);
    return () => {
      active = false;
    };
  }, [open]);

  // Check Gemini availability lazily only when user switches to online Gemini or Vision OCR
  useEffect(() => {
    if (!open || (engine !== 'online_gemini' && activeTab !== 'vision')) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGeminiServerState('offline');
      return;
    }
    let active = true;
    const probeHealth = async () => {
      try {
        const resp = await fetch('/api/health', { cache: 'no-store' });
        if (!active) return;
        if (!resp.ok) {
          setGeminiServerState('offline');
          return;
        }
        const data = (await resp.json()) as { geminiConfigured?: boolean };
        if (!active) return;
        setGeminiServerState(data.geminiConfigured ? 'ready' : 'missing_key');
      } catch {
        if (active) setGeminiServerState('offline');
      }
    };
    void probeHealth();
    const onOffline = () => setGeminiServerState('offline');
    const onOnline = () => void probeHealth();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [open, engine, activeTab]);

  const [behaviorProfile, setBehaviorProfile] = useState<AiBehaviorProfile>(() =>
    getBehaviorProfile()
  );
  const [behaviorPaused, setBehaviorPaused] = useState<boolean>(() =>
    isBehaviorLearningPaused()
  );
  const [hoverCoachEnabled, setHoverCoachEnabled] = useState<boolean>(
    () => loadUiLayoutPrefs().hoverCoachEnabled !== false
  );

  useEffect(() => {
    if (open) {
      setBehaviorProfile(getBehaviorProfile());
      setBehaviorPaused(isBehaviorLearningPaused());
      setHoverCoachEnabled(loadUiLayoutPrefs().hoverCoachEnabled !== false);
    }
  }, [open]);

  useEffect(() => {
    const syncBehavior = () => {
      setBehaviorProfile(getBehaviorProfile());
      setBehaviorPaused(isBehaviorLearningPaused());
    };
    const syncLayout = () => {
      setHoverCoachEnabled(loadUiLayoutPrefs().hoverCoachEnabled !== false);
    };
    window.addEventListener(AI_BEHAVIOR_CHANGED_EVENT, syncBehavior);
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, syncLayout);
    return () => {
      window.removeEventListener(AI_BEHAVIOR_CHANGED_EVENT, syncBehavior);
      window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, syncLayout);
    };
  }, []);

  // Keep welcome screen anchored at top; only auto-scroll during active conversation
  useEffect(() => {
    if (!open || isMinimized || activeTab !== 'chat') return;
    const el = chatScrollRef.current;
    if (!el) return;
    if (messages.length <= 1 && !loadingChat && debtorReminders.length === 0) {
      el.scrollTop = 0;
      return;
    }
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loadingChat, debtorReminders, open, isMinimized, activeTab]);

  // Reset minimized state and stop active mics when closed
  useEffect(() => {
    if (open) {
      setIsMinimized(false);
    } else {
      chatRecognitionRef.current?.stop();
      recognitionRef.current?.stop();
      setChatListening(false);
      setListening(false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsSpeaking(false);
    }
  }, [open]);

  // Cleanup copy indicator
  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const speakPersianReply = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[*•]/g, '').replace(/\n+/g, '، ');
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = 'fa-IR';
      utter.rate = 1.02;
      utter.onstart = () => setIsSpeaking(true);
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
    }
  };

  const handledLaunchNonceRef = useRef<number>(0);

  useEffect(() => {
    if (!open || !launchContext) return;
    if (handledLaunchNonceRef.current === launchContext.nonce) return;
    handledLaunchNonceRef.current = launchContext.nonce;
    setIsMinimized(false);
    setActiveTab(launchContext.tab);
    if (launchContext.initialPrompt && launchContext.autoSend) {
      const promptToSend = launchContext.initialPrompt;
      const timer = window.setTimeout(() => {
        void handleSendChat(promptToSend);
      }, 140);
      return () => window.clearTimeout(timer);
    }
    if (launchContext.autoListen) {
      const timer = window.setTimeout(() => {
        if (launchContext.tab === 'voice') {
          if (!listening) void toggleVoiceListening();
        } else {
          if (!chatListening) void toggleChatSpeechConversation();
        }
      }, 160);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, launchContext]);

  const proficiencySummary = useMemo(
    () => getProficiencySummary(behaviorProfile),
    [behaviorProfile]
  );

  const adaptiveSignals = useMemo(() => {
    const draftJournalsCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
    const overdueInvoicesCount = invoices.filter(
      (i) => i.daysOverdue > 0 && i.creditAmount > 0 && i.status !== 'ابطال‌شده'
    ).length;
    const lowStockCount = inventory.filter((it) => it.qtyOnHand <= it.reorderPoint).length;
    const fxInvoicesCount = invoices.filter(
      (i) => i.currencyCode !== 'IRR' && i.status !== 'ابطال‌شده'
    ).length;
    return {
      draftJournalsCount,
      overdueInvoicesCount,
      lowStockCount,
      fxInvoicesCount,
    };
  }, [journals, invoices, inventory]);

  const activeStarterPrompts = useMemo(() => {
    const base =
      CONTEXT_STARTER_PROMPTS[launchContext?.context ?? 'overview'] ?? STARTER_PROMPTS;
    return getAdaptiveStarterPrompts(
      launchContext?.context ?? 'overview',
      base,
      adaptiveSignals,
      behaviorProfile
    );
  }, [launchContext?.context, adaptiveSignals, behaviorProfile]);

  if (!open) return null;

  const copyText = (id: string, text: string, notifyMsg?: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    if (notifyMsg) onNotify(notifyMsg);
  };

  const handleResetChat = () => {
    stopSpeaking();
    setMessages([WELCOME_MESSAGE]);
    setDebtorReminders([]);
    setChatError(null);
    setShowSuggestions(false);
    setChatAttachedImageUrl('');
    chatInputRef.current?.focus();
  };

  const [erpPulseTick, setErpPulseTick] = useState(0);
  useEffect(() => {
    const onModulesChanged = () => setErpPulseTick((t) => t + 1);
    window.addEventListener('bh-erp-modules-changed', onModulesChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onModulesChanged);
  }, []);

  const omniscientInput: OmniscientErpInput = useMemo(
    () => ({
      journals,
      invoices,
      inventory,
      cheques,
      parties,
      currencies,
      currencyUnit,
      employees,
      assets,
      accounts,
      company,
      currentRole,
    }),
    [journals, invoices, inventory, cheques, parties, currencies, currencyUnit, employees, assets, accounts, company, currentRole, erpPulseTick]
  );

  const proactiveNudges = useMemo(
    () => computeProactiveErpNudges(omniscientInput),
    [omniscientInput]
  );

  const buildFinancialContext = () => buildOmniscientErpContext(omniscientInput);

  const commitVisionInvoiceRecord = (extracted: VisionExtracted) => {
    const total = Math.max(1000, Number(extracted.totalAmountIrr) || 0);
    const num = `INV-OCR-${Math.floor(1000 + Math.random() * 8999)}`;
    onCreateInvoiceFromAi({
      id: `inv-ocr-${Date.now()}`,
      invoiceNumber: num,
      invoiceType: 'purchase',
      partyName: extracted.partyName || 'تامین‌کننده (اسکن OCR)',
      warehouse: 'انبار مرکزی FIFO',
      date: extracted.dateShamsi || getTodayShamsi(),
      dueDate: defaultDueDate,
      subtotal: total,
      discountAmount: 0,
      vatAmount: 0,
      amount: total,
      paidAmount: 0,
      creditAmount: total,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'پیش‌نویس',
      paymentTerms: 'ثبت‌شده از اسکنر Gemini Vision OCR',
      items: [
        {
          id: `it-ocr-${Date.now()}`,
          sku: 'OCR-SCAN',
          productName: extracted.productOrDescription || 'اقلام استخراج‌شده از تصویر',
          quantity: Math.max(1, Number(extracted.quantity) || 1),
          unit: 'عدد',
          unitPrice: Math.max(1, Number(extracted.unitPriceIrr) || total),
          discountPct: 0,
          vatPct: 0,
          lineTotal: total,
        },
      ],
    });
    onNavigateTab('invoices');
    if (window.innerWidth < 768) onClose();
  };

  const commitVisionExtractedByMode = (extracted: VisionExtracted) => {
    if (visionScanMode === 'cheque') {
      if (!onAddChequeFromAi) {
        onNotify('قابلیت ثبت مستقیم چک از اسکنر فعال نیست.');
        return;
      }
      const rawSayadi = String(extracted.sayadiId || '').replace(/[^0-9]/g, '');
      const sayadiId = rawSayadi.length === 16 ? rawSayadi : undefined;
      const amount = Math.max(0, Math.round(Number(extracted.totalAmountIrr) || 0));
      if (amount <= 0) {
        onNotify('لطفاً مبلغ چک (به ریال) را پیش از ثبت وارد کنید.');
        return;
      }
      const dueDate = (extracted.dueDateShamsi || extracted.dateShamsi || defaultDueDate).trim();
      onAddChequeFromAi({
        id: `chk-ocr-${Date.now()}`,
        chequeNumber: extracted.chequeNumber?.trim() || `CHK-${Math.floor(1000 + Math.random() * 8999)}`,
        sayadiId,
        party: extracted.partyName?.trim() || 'طرف‌حساب نامشخص',
        bank: extracted.bankName?.trim() || 'نامشخص',
        branchName: extracted.branchName?.trim() || undefined,
        issueDate: getTodayShamsi(),
        dueDate,
        reason: extracted.productOrDescription || extracted.summary || 'ثبت از اسکنر چک صیادی',
        amount,
        type: extracted.chequeType === 'پرداختنی' ? 'پرداختنی' : 'دریافتنی',
        status: 'نزد صندوق',
      });
      setVisionExtracted(null);
      setVisionImageUrl('');
      onNavigateTab('assets');
      if (window.innerWidth < 768) onClose();
      return;
    }

    if (visionScanMode === 'business_card') {
      if (!onAddPartyFromAi) {
        onNotify('قابلیت افزودن مستقیم طرف‌حساب فعال نیست.');
        return;
      }
      const name = extracted.partyName?.trim();
      if (!name) {
        onNotify('لطفاً نام شخص یا شرکت را پیش از ثبت وارد کنید.');
        return;
      }
      const nextCode = String(1000 + parties.length + 1);
      onAddPartyFromAi({
        id: `party-ocr-${Date.now()}`,
        code: nextCode,
        name,
        partyType: 'both',
        nationalId: extracted.nationalId?.trim() || '',
        economicCode: extracted.economicCode?.trim() || '',
        phone: extracted.contactPhone?.trim() || '',
        email: extracted.contactEmail?.trim() || '',
        city: extracted.city?.trim() || '',
        address: extracted.address?.trim() || '',
        creditLimit: 0,
        priceTier: 'wholesale',
        discountPct: 0,
        openingBalance: 0,
        status: 'فعال',
      });
      setVisionExtracted(null);
      setVisionImageUrl('');
      onNavigateTab('parties');
      if (window.innerWidth < 768) onClose();
      return;
    }

    if (visionScanMode === 'pos_receipt') {
      const total = Math.round(Number(extracted.totalAmountIrr) || 0);
      if (total <= 0) {
        onNotify('لطفاً مبلغ رسید کارتخوان (به ریال) را پیش از ثبت وارد کنید.');
        return;
      }
      const refText = extracted.trackingNumber ? ` — پیگیری ${extracted.trackingNumber}` : '';
      const desc = `رسید کارتخوان ${extracted.partyName ? `(${extracted.partyName})` : ''}${refText}`;
      const docNum = `POS-${Math.floor(1000 + Math.random() * 8999)}`;
      onCreateJournalFromAi({
        id: `j-pos-${Date.now()}`,
        docNumber: docNum,
        date: extracted.dateShamsi || getTodayShamsi(),
        description: desc,
        accountCode: '10201',
        accountName: 'بانک ملت — جاری ۲۴۸۹',
        partyName: extracted.partyName?.trim() || undefined,
        voucherType: 'خزانه‌داری',
        debit: total,
        credit: total,
        status: 'پیش‌نویس',
        reference: extracted.trackingNumber || undefined,
        lineItems: [
          {
            accountCode: '10201',
            accountName: 'بانک ملت — جاری ۲۴۸۹',
            description: desc,
            debit: total,
            credit: 0,
          },
          {
            accountCode: '10301',
            accountName: 'حساب‌های دریافتنی تجاری',
            description: desc,
            partyName: extracted.partyName?.trim() || undefined,
            debit: 0,
            credit: total,
          },
        ],
      });
      setVisionExtracted(null);
      setVisionImageUrl('');
      onNavigateTab('ledger');
      if (window.innerWidth < 768) onClose();
      return;
    }

    commitVisionInvoiceRecord(extracted);
  };

  const handleChatImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setChatError('حجم تصویر پیوست‌شده نباید از ۵ مگابایت بیشتر باشد.');
      e.target.value = '';
      return;
    }
    setChatAttachedMime(file.type || 'image/jpeg');
    setChatAttachedFileName(file.name);
    setChatAttachedTextContent('');
    setChatError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setChatAttachedImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleChatFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setChatError('حجم فایل پیوست‌شده نباید از ۵ مگابایت بیشتر باشد.');
      e.target.value = '';
      return;
    }
    setChatError(null);
    if (file.type.startsWith('image/')) {
      setChatAttachedMime(file.type);
      setChatAttachedFileName(file.name);
      setChatAttachedTextContent('');
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setChatAttachedImageUrl(reader.result);
      };
      reader.readAsDataURL(file);
    } else {
      setChatAttachedMime(file.type || 'text/plain');
      setChatAttachedFileName(file.name);
      setChatAttachedImageUrl('');
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setChatAttachedTextContent(reader.result.slice(0, 60000));
        }
      };
      reader.readAsText(file, 'utf-8');
    }
    e.target.value = '';
  };

  const clearChatAttachment = () => {
    setChatAttachedImageUrl('');
    setChatAttachedFileName('');
    setChatAttachedTextContent('');
  };

  const handleSendChat = async (customText?: string) => {
    const rawText = (customText ?? promptInput).trim();
    const attachedImg = customText ? '' : chatAttachedImageUrl;
    const attachedText = customText ? '' : chatAttachedTextContent;
    const attachedName = customText ? '' : chatAttachedFileName;
    const attachedMime = chatAttachedMime;
    const hasAnyAttachment = Boolean(attachedImg || attachedText);
    if ((!rawText && !hasAnyAttachment) || loadingChat) return;

    const q =
      rawText ||
      (attachedImg
        ? 'تصویر پیوست‌شده را تحلیل کن و اگر فاکتور است استخراج کن یا اگر ظاهر/چیدمان است پیشنهاد و اعمال کن'
        : `فایل «${attachedName || 'پیوست'}» را تحلیل کن و بهترین خروجی یا اقدام را پیشنهاد بده`);
    setChatError(null);
    setShowSuggestions(false);
    setBehaviorProfile(recordUserBehaviorEvent('ai_query', q.slice(0, 60)));
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: attachedText ? `${q}\n📎 ${attachedName}` : q,
      imagePreviewUrl: attachedImg || undefined,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) {
      setPromptInput('');
      clearChatAttachment();
    }

    // Only route pure explicit invoice-scan image requests to Vision OCR; otherwise let Gemini Copilot analyze & autonomously run UI commands or suggestions
    const wantsStrictOcr = attachedImg && /(اسکن فاکتور|استخراج فاکتور|ocr)/i.test(rawText);
    if (wantsStrictOcr) {
      setLoadingChat(true);
      try {
        const resp = await aiFetch('/api/ai/vision-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: attachedImg,
            mimeType: attachedMime,
            note: rawText,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          extracted?: VisionExtracted;
        };
        if (!resp.ok || !data.ok || !data.extracted) {
          setChatError(data.error || 'تحلیل تصویر فاکتور با Gemini Vision انجام نشد (برای استفاده آفلاین به تب «اسکن فاکتور» بروید).');
          return;
        }
        const ex = data.extracted;
        setVisionImageUrl(attachedImg);
        setVisionMime(attachedMime);
        setVisionExtracted(ex);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: 'Gemini Vision OCR',
            text: `اطلاعات تصویر استخراج شد:\n• طرف‌حساب: ${ex.partyName || 'نامشخص'}\n• شرح / کالا: ${ex.productOrDescription}\n• مبلغ کل: ${formatMoney(ex.totalAmountIrr || 0, currencyUnit)}`,
            extractedInvoice: ex,
            actions: [{ type: 'open_vision_scanner', label: 'مشاهده و ویرایش در اسکنر' }],
          },
        ]);
      } catch (err) {
        const errMsg = err instanceof Error && err.message ? err.message : '';
        setChatError(
          errMsg || 'عدم دسترسی به سرویس آنلاین اسکن تصویر؛ در حالت آفلاین می‌توانید از ثبت سریع استفاده کنید.'
        );
      } finally {
        setLoadingChat(false);
      }
      return;
    }

    if (engine === 'local_slm') {
      // 1) Multi-entry batch voucher parser (>= 2 entries in one prompt)
      const batchVouchers = parseBatchVoucherCommands({
        text: q,
        journals,
        rules: loadAiBusinessRules(),
      });
      if (batchVouchers.length >= 2) {
        const total = batchVouchers.reduce((s, b) => s + b.amountIrr, 0);
        const reply = `${toPersianDigits(batchVouchers.length)} ردیف سند مالی با جمع کل ${formatMoney(total, currencyUnit)} شناسایی شد. پس از بررسی می‌توانید همه را با یک کلیک به‌عنوان پیش‌نویس ثبت کنید.`;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: 'ثبت گروهی اسناد آفلاین',
            text: reply,
            batchVouchers,
          },
        ]);
        if (voiceOutputEnabled) speakPersianReply(reply);
        return;
      }

      // 2) Plain-Persian Balance Sheet & P&L 5-sentence translator
      if (/(زبان ساده|۵ جمله|5 جمله|ترجمه ساده|خلاصه ترازنامه)/.test(q)) {
        const plain = translateStatementsToPlainPersian({
          journals,
          invoices,
          currencyUnit,
        });
        const reply = plain.sentences.join('\n');
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: 'مترجم ساده صورت‌های مالی',
            text: reply,
            actions: [{ type: 'navigate', module: 'reports', label: 'مشاهده گزارش‌های کامل' }],
          },
        ]);
        if (voiceOutputEnabled) speakPersianReply(reply);
        return;
      }

      // 3) Root-cause "Why?" drilldown (چرا؟)
      if (/(چرا|دلیل|ریشه|علت)/.test(q) && /(سود|زیان|نقد|موجودی|فروش|هزینه|کاهش|کم شد|افت|فشار)/.test(q)) {
        const rootCause = diagnoseMetricRootCause({
          query: q,
          invoices,
          journals,
          cheques,
          currencyUnit,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: 'ریشه‌یاب هوشمند آفلاین',
            text: `${rootCause.headline}\n${rootCause.summary}`,
            rootCause,
          },
        ]);
        if (voiceOutputEnabled) speakPersianReply(rootCause.summary);
        return;
      }

      // 4) Contextual "تحلیل این صفحه" analysis
      if (q.includes('تحلیل صفحه')) {
        const targetTab = (launchContext?.context ?? 'overview') as NavTab;
        const pageInsight = buildPageContextAnalysis({
          tab: targetTab,
          invoices,
          inventory,
          journals,
          cheques,
          parties,
          currencyUnit,
        });
        const reply = `${pageInsight.title}:\n${pageInsight.bullets.map((b) => `• ${b}`).join('\n')}`;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: 'تحلیلگر هوشمند صفحه فعال',
            text: reply,
            actions: pageInsight.actionTab && pageInsight.actionLabel
              ? [{ type: 'navigate', module: pageInsight.actionTab, label: pageInsight.actionLabel }]
              : undefined,
          },
        ]);
        if (voiceOutputEnabled) speakPersianReply(reply);
        return;
      }

      // 5) Omniscient ERP cross-module queries & direct actions (CRM, Support, Procurement, Credit, Approvals, Portal, No-Code, BI, HR/Assets, Excel Export)
      const omniRes = tryAnswerOmniscientLocalQuery(q, omniscientInput);
      if (omniRes && omniRes.matched) {
        const safeCmds = (omniRes.commands ?? []).filter((c) => !isSensitiveAiCommand(c));
        const sensitiveCmds = (omniRes.commands ?? []).filter((c) => isSensitiveAiCommand(c));
        let appliedLabels: string[] = [];
        if (safeCmds.length > 0 && onExecuteAiCommand) {
          appliedLabels = await onExecuteAiCommand(safeCmds);
        }
        const replyText =
          sensitiveCmds.length > 0
            ? `پیش‌نمایش عملیات آماده است؛ برای اعمال نهایی، دکمه «تایید و اجرا» را بزنید.`
            : omniRes.reply;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: omniRes.engineLabel,
            text: replyText,
            appliedLabels,
            pendingCommands: sensitiveCmds.length > 0 ? sensitiveCmds : undefined,
            pendingCommandsStatus: sensitiveCmds.length > 0 ? 'pending' : undefined,
            actions: omniRes.actions,
          },
        ]);
        if (voiceOutputEnabled) speakPersianReply(replyText);
        return;
      }

      const biRes = answerBusinessSearchQuery({
        query: q,
        journals,
        invoices,
        inventory,
        cheques,
        parties,
        currencyUnit,
      });
      if (biRes.matched) {
        const modelTag = ensembleEnabled
          ? `Ensemble (${toPersianDigits(activeModels.length)} مدل فعال)`
          : selectedModel
          ? `${selectedModel.name} (${selectedModel.provider})`
          : 'هوش تجاری آفلاین بیلیون حساب';
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            engineLabel: modelTag,
            text: biRes.reply,
            actions: biRes.actions,
            pendingVoucher: biRes.pendingVoucher,
          },
        ]);
        if (voiceOutputEnabled) {
          speakPersianReply(biRes.reply);
        }
        return;
      }

      const localRes = runLocalCopilotQuery({
        query: q,
        journals,
        invoices,
        inventory,
        cheques,
        parties,
        currencyUnit,
      });
      const localSafe = (localRes.commands ?? []).filter((c) => !isSensitiveAiCommand(c));
      const localSensitive = (localRes.commands ?? []).filter((c) => isSensitiveAiCommand(c));
      let appliedLabels: string[] = [];
      if (localSafe.length > 0 && onExecuteAiCommand) {
        appliedLabels = await onExecuteAiCommand(localSafe);
      }
      const modelTag = ensembleEnabled
        ? `Ensemble (${toPersianDigits(activeModels.length)} مدل فعال)`
        : selectedModel
        ? `${selectedModel.name} (${selectedModel.provider})`
        : localRes.engineLabel;
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          engineLabel: modelTag,
          text: localRes.reply,
          appliedLabels,
          pendingCommands: localSensitive.length > 0 ? localSensitive : undefined,
          pendingCommandsStatus: localSensitive.length > 0 ? 'pending' : undefined,
          actions: localRes.actions,
        },
      ]);
      if (voiceOutputEnabled) {
        speakPersianReply(localRes.reply);
      }
      return;
    }

    // Online Gemini Copilot via server-side /api/ai/copilot (+ safe local UI command execution)
    const inlineCommands = parseOfflineAiAppCommands(q, parties, inventory);
    const safeInlineCommands = inlineCommands.filter((c) => !isSensitiveAiCommand(c));
    const sensitiveInlineCommands = inlineCommands.filter((c) => isSensitiveAiCommand(c));
    let inlineApplied: string[] = [];
    if (safeInlineCommands.length > 0 && onExecuteAiCommand) {
      inlineApplied = await onExecuteAiCommand(safeInlineCommands);
    }

    setLoadingChat(true);
    try {
      const resp = await aiFetch('/api/ai/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: q,
          financialContext: buildFinancialContext(),
          history: messages.slice(-6).map((m) => ({
            role: m.role === 'user' ? 'user' : 'model',
            text: m.text,
          })),
          ...(hasAnyAttachment
            ? {
                attachment: {
                  name: attachedName || 'attachment',
                  mimeType: attachedMime,
                  ...(attachedImg ? { dataBase64: attachedImg } : {}),
                  ...(attachedText ? { textContent: attachedText } : {}),
                },
              }
            : {}),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
        model?: string;
        reply?: string;
        suggestedActions?: ChatMessage['actions'];
        uiCommands?: AiAppCommand[];
      };
      if (!resp.ok || !data.ok) {
        if (data.code === 'MISSING_API_KEY') {
          setGeminiServerState('missing_key');
        }
        setChatError(data.error || 'خطا در ارتباط با هوش مصنوعی Gemini.');
        return;
      }
      setGeminiServerState('ready');
      let remoteApplied: string[] = [];
      let pendingRemote: AiAppCommand[] = [];
      if (
        Array.isArray(data.uiCommands) &&
        data.uiCommands.length > 0 &&
        onExecuteAiCommand
      ) {
        const inlineTypes = new Set(inlineCommands.map((c) => c.type));
        const freshRemote = data.uiCommands.filter(
          (c) => c && typeof c === 'object' && typeof c.type === 'string' && !inlineTypes.has(c.type)
        );
        const safeRemote = freshRemote.filter((c) => !isSensitiveAiCommand(c));
        pendingRemote = freshRemote.filter((c) => isSensitiveAiCommand(c));
        if (safeRemote.length > 0) {
          remoteApplied = await onExecuteAiCommand(safeRemote);
        }
      }
      const combinedPending = [...sensitiveInlineCommands, ...pendingRemote];
      const replyText = data.reply || '';
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          engineLabel: `Gemini (${data.model || 'gemini-4-hydrogen'})`,
          text: replyText,
          appliedLabels: [...inlineApplied, ...remoteApplied],
          pendingCommands: combinedPending.length > 0 ? combinedPending : undefined,
          pendingCommandsStatus: combinedPending.length > 0 ? 'pending' : undefined,
          actions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        },
      ]);
      if (voiceOutputEnabled && replyText) {
        speakPersianReply(replyText);
      }
    } catch (err) {
      const errMsg = err instanceof Error && err.message ? err.message : '';
      setChatError(
        errMsg || 'عدم دسترسی به سرور /api/ai/copilot. اتصال سرور یا شبکه را بررسی کنید.'
      );
    } finally {
      setLoadingChat(false);
    }
  };

  const toggleChatSpeechConversation = async () => {
    if (chatListening && chatRecognitionRef.current) {
      chatRecognitionRef.current.stop();
      setChatListening(false);
      return;
    }
    const Rec = getSpeechRecognitionConstructor();
    if (!Rec) {
      setMicPermission('unsupported');
      onNotify(
        'مرورگر فعلی از تشخیص گفتار زنده پشتیبانی نمی‌کند؛ لطفاً از Chrome یا Edge استفاده کنید یا متن فرمان را تایپ کنید.'
      );
      return;
    }

    const perm = await probeMicrophonePermission();
    setMicPermission(perm.state);
    if (!perm.ok) {
      setChatError(perm.errorMessage || 'دسترسی به میکروفون تایید نشد.');
      onNotify(perm.errorMessage || 'دسترسی به میکروفون مسدود است.');
      return;
    }

    stopSpeaking();
    const rec = new Rec();
    rec.lang = 'fa-IR';
    rec.interimResults = true;
    rec.continuous = false;
    let latestTranscript = '';
    let submitted = false;

    rec.onresult = (ev) => {
      const parts: string[] = [];
      let hasFinal = false;
      for (let i = 0; i < ev.results.length; i += 1) {
        const resItem = ev.results[i];
        if (resItem?.[0]?.transcript) {
          parts.push(resItem[0].transcript);
        }
        if (resItem?.isFinal) hasFinal = true;
      }
      latestTranscript = parts.join(' ').trim();
      setChatInterimText(latestTranscript);
      setPromptInput(latestTranscript);
      if (hasFinal && latestTranscript && !submitted) {
        submitted = true;
        setChatListening(false);
        setChatInterimText('');
        setPromptInput('');
        void handleSendChat(latestTranscript);
      }
    };
    rec.onerror = (ev) => {
      setChatListening(false);
      setChatInterimText('');
      const errCode = ev?.error;
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        setMicPermission('denied');
        onNotify('دسترسی به میکروفون توسط مرورگر مسدود شده است؛ مجوز میکروفون را تایید کنید.');
      } else if (errCode === 'no-speech') {
        onNotify('صدایی دریافت نشد؛ دوباره روی دکمه میکروفون بزنید.');
      } else if (errCode === 'network') {
        onNotify('تشخیص گفتار این مرورگر نیازمند دسترسی اینترنت است؛ می‌توانید دستور را تایپ کنید.');
      }
    };
    rec.onend = () => {
      setChatListening(false);
      setChatInterimText('');
      if (latestTranscript && !submitted) {
        submitted = true;
        setPromptInput('');
        void handleSendChat(latestTranscript);
      }
    };
    chatRecognitionRef.current = rec;
    setChatListening(true);
    try {
      rec.start();
    } catch {
      setChatListening(false);
      onNotify('شروع تشخیص گفتار با خطا مواجه شد.');
    }
  };

  const handleRunChatAction = (action: NonNullable<ChatMessage['actions']>[number]) => {
    if (action.type === 'navigate' && action.module) {
      const mappedTab: NavTab =
        (action.module as string) === 'treasury'
          ? 'assets'
          : (action.module as string) === 'dashboard'
          ? 'overview'
          : action.module;
      onNavigateTab(mappedTab);
      if (window.innerWidth < 768) {
        onClose();
      }
      return;
    }
    if (action.type === 'finalize_clean_drafts') {
      const count = onFinalizeAllDrafts();
      onNotify(`${toPersianDigits(count)} سند پیش‌نویس با تایید دستیار هوشمند قطعی شد.`);
      return;
    }
    if (action.type === 'generate_debtor_reminders') {
      const debtors = computePartySummaries(parties, invoices)
        .filter((s) => s.netBalanceIrr > 0)
        .sort((a, b) => b.netBalanceIrr - a.netBalanceIrr)
        .slice(0, 5);
      const drafts = debtors.map(
        (d) =>
          `سلام جناب/شرکت «${d.party.name}»، مانده حساب باز شما نزد بیلیون حساب مبلغ ${formatMoney(
            d.netBalanceIrr,
            currencyUnit
          )} می‌باشد. خواهشمند است نسبت به تسویه اقدام فرمایید.`
      );
      setDebtorReminders(drafts);
      onNotify('پیش‌نویس یادآوری پرداخت برای بدهکاران آماده کپی شد.');
      return;
    }
    if (action.type === 'open_vision_scanner') {
      setActiveTab('vision');
    }
  };

  const toggleVoiceListening = async () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const Rec = getSpeechRecognitionConstructor();
    if (!Rec) {
      setMicPermission('unsupported');
      onNotify('مرورگر فعلی از میکروفون Web Speech پشتیبانی نمی‌کند؛ متن فرمان را مستقیم بنویسید.');
      return;
    }
    const perm = await probeMicrophonePermission();
    setMicPermission(perm.state);
    if (!perm.ok) {
      onNotify(perm.errorMessage || 'دسترسی به میکروفون مسدود است.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'fa-IR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        if (ev.results[i]?.[0]?.transcript) {
          parts.push(ev.results[i][0].transcript);
        }
      }
      setVoiceText(parts.join(' '));
    };
    rec.onerror = (ev) => {
      setListening(false);
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        setMicPermission('denied');
      }
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleCommitVoiceDraft = () => {
    if (!parsedVoiceDraft) return;
    if (parsedVoiceDraft.kind === 'invoice') {
      const subtotal = Math.round(parsedVoiceDraft.quantity * parsedVoiceDraft.unitPriceIrr);
      const vatAmount = Math.round(subtotal * 0.1);
      const grandTotal = subtotal + vatAmount;
      const num = `INV-AI-${Math.floor(1000 + Math.random() * 8999)}`;
      const isPaidFull = dictationPayMode === 'cash' || dictationPayMode === 'bank';
      const isSplit = dictationPayMode === 'split';
      const paidAmount = isPaidFull ? grandTotal : isSplit ? Math.round(grandTotal * 0.5) : 0;
      const creditAmount = Math.max(0, grandTotal - paidAmount);
      const payLabel: Record<DictationPayMode, string> = {
        cash: 'نقدی صندوق (ثبت صوتی)',
        bank: 'کارتخوان / پایا بانکی (ثبت صوتی)',
        cheque: 'چک صیادی (ثبت صوتی)',
        split: 'تسویه ترکیبی ۵۰٪ نقد / ۵۰٪ نسیه',
        credit: 'اعتباری / نسیه (ثبت صوتی)',
      };
      onCreateInvoiceFromAi({
        id: `inv-ai-${Date.now()}`,
        invoiceNumber: num,
        invoiceType: 'sale',
        partyName: parsedVoiceDraft.partyName,
        warehouse: 'انبار مرکزی FIFO',
        date: getTodayShamsi(),
        dueDate: defaultDueDate,
        subtotal,
        discountAmount: 0,
        vatAmount,
        amount: grandTotal,
        paidAmount,
        creditAmount,
        currencyCode: 'IRR',
        exchangeRate: 1,
        daysOverdue: 0,
        status: isPaidFull ? 'تسویه شده' : 'پیش‌نویس',
        paymentTerms: payLabel[dictationPayMode],
        items: [
          {
            id: `it-ai-${Date.now()}`,
            sku: 'AI-VOICE',
            productName: parsedVoiceDraft.productOrDescription,
            cartonCount: parsedVoiceDraft.cartons,
            quantity: parsedVoiceDraft.quantity,
            unit: 'کیلوگرم',
            unitPrice: parsedVoiceDraft.unitPriceIrr,
            discountPct: 0,
            vatPct: 10,
            lineTotal: grandTotal,
          },
        ],
      });
      setVoiceText('');
      onNavigateTab('invoices');
      if (window.innerWidth < 768) onClose();
    } else {
      const docNum = `DOC-AI-${Math.floor(1000 + Math.random() * 8999)}`;
      onCreateJournalFromAi({
        id: `j-ai-${Date.now()}`,
        docNumber: docNum,
        date: getTodayShamsi(),
        description: parsedVoiceDraft.productOrDescription,
        accountCode: parsedVoiceDraft.accountCode || '70204',
        accountName:
          parsedVoiceDraft.accountCode === '10201'
            ? 'بانک ملت — جاری ۲۴۸۹'
            : 'هزینه‌های گمرکی، حمل و ترخیص',
        partyName: parsedVoiceDraft.partyName,
        voucherType: 'عمومی',
        debit: parsedVoiceDraft.totalIrr,
        credit: parsedVoiceDraft.totalIrr,
        status: 'پیش‌نویس',
        lineItems: [
          {
            accountCode: parsedVoiceDraft.accountCode || '70204',
            accountName: 'سرفصل هوشمند ثبت صوتی',
            description: parsedVoiceDraft.productOrDescription,
            debit: parsedVoiceDraft.totalIrr,
            credit: 0,
          },
          {
            accountCode: '10201',
            accountName: 'بانک ملت — جاری ۲۴۸۹',
            description: parsedVoiceDraft.productOrDescription,
            debit: 0,
            credit: parsedVoiceDraft.totalIrr,
          },
        ],
      });
      setVoiceText('');
      onNavigateTab('ledger');
      if (window.innerWidth < 768) onClose();
    }
  };

  const handleVisionUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVisionMime(file.type || 'image/jpeg');
    setVisionError(null);
    setVisionExtracted(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setVisionImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRunVisionScan = async () => {
    if (!visionImageUrl || visionLoading) return;
    setVisionLoading(true);
    setVisionError(null);
    try {
      const resp = await aiFetch('/api/ai/vision-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: visionImageUrl,
          mimeType: visionMime,
          note: visionNote,
          scanMode: visionScanMode,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        extracted?: VisionExtracted;
      };
      if (!resp.ok || !data.ok || !data.extracted) {
        setVisionError(data.error || 'تحلیل تصویر با Gemini Vision انجام نشد.');
        return;
      }
      setVisionExtracted(data.extracted);
    } catch (err) {
      const errMsg = err instanceof Error && err.message ? err.message : '';
      setVisionError(errMsg || 'ارتباط با سرویس اسکن تصویر برقرار نشد.');
    } finally {
      setVisionLoading(false);
    }
  };

  const tabs: { id: AiTab; label: string; icon: string; badge?: number }[] = [
    { id: 'chat', label: 'گفتگو', icon: 'auto_awesome' },
    { id: 'insights', label: 'هوش تجاری', icon: 'analytics' },
    { id: 'voice', label: 'دیکته صوتی', icon: 'mic' },
    { id: 'vision', label: 'اسکنر هوشمند', icon: 'photo_camera' },
    { id: 'alerts', label: 'هشدارها', icon: 'warning', badge: proactiveAlerts.length },
    { id: 'simulator', label: 'شبیه‌ساز ریسک', icon: 'monitoring' },
    { id: 'models', label: 'مدل‌ها', icon: 'tune' },
  ];

  const hasConversation = messages.length > 1;
  const headerEngineTitle =
    engine === 'online_gemini'
      ? 'Gemini 4'
      : ensembleEnabled
      ? 'موتور ترکیبی آفلاین'
      : selectedModel?.name || 'مدل بومی آفلاین';
  const engineSubtitle =
    engine === 'local_slm'
      ? ensembleEnabled
        ? `آفلاین · ترکیب ${toPersianDigits(activeModels.length)} مدل بومی`
        : `آفلاین · ${selectedModel?.provider ?? 'موتور بومی'}`
      : 'آنلاین · هوش مصنوعی ابری';

  // Minimized sleek bar on desktop
  if (isMinimized) {
    return (
      <ModalPortal>
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 12, scale: 0.94 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 10, scale: 0.94 } : undefined}
        transition={BH_SPRING}
        style={{
          bottom: `calc(${smartLayout.minimizedAiBottomPx}px + env(safe-area-inset-bottom, 0px))`,
        }}
        className="hidden md:flex fixed lg:bottom-5 end-5 z-[90] no-print items-center gap-2.5 ps-3 pe-2 py-2 rounded-full bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border border-indigo-500/25 shadow-xl shadow-indigo-950/15 transition-[bottom] duration-200 ease-out"
        role="region"
        aria-label="دستیار هوشمند کوچک‌شده"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2.5 text-start cursor-pointer group"
        >
          <Avatar
            size="sm"
            color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
            shape="circle"
            interactive={false}
            decorative
          />
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight">
              دستیار هوشمند
            </div>
            <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {engineSubtitle}
            </div>
          </div>
          <span className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant group-hover:bg-light-surface-container-low dark:group-hover:bg-dark-surface-container ms-1">
            <Icon name="expand_less" className="w-[16px] h-[16px]" />
          </span>
        </button>
        <motion.button
          type="button"
          whileTap={motionAllowed ? { scale: 0.9 } : undefined}
          onClick={onClose}
          aria-label="بستن دستیار هوشمند"
          className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface cursor-pointer"
        >
          <Icon name="close" className="w-[15px] h-[15px]" />
        </motion.button>
      </motion.div>
      </ModalPortal>
    );
  }

  return (
    <ModalPortal>
      {/* Mobile-only invisible dismiss layer (no dimmed background) */}
      <motion.div
        initial={motionAllowed ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        exit={motionAllowed ? { opacity: 0 } : undefined}
        transition={BH_TRANSITION_FAST}
        className="md:hidden fixed inset-0 z-[88] bg-transparent no-print"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Truly Floating Translucent Glass Assistant Window */}
      <motion.aside
        role="dialog"
        aria-modal="false"
        aria-label="دستیار هوش مصنوعی بیلیون حساب"
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className={`bh-gemini-stage fixed z-[90] no-print flex flex-col bg-white/52 dark:bg-slate-950/48 backdrop-blur-md ring-1 ring-white/55 dark:ring-white/14 border border-indigo-400/32 dark:border-indigo-300/24 shadow-[0_26px_76px_-18px_rgba(30,27,75,0.36)] dark:shadow-[0_30px_84px_-16px_rgba(0,0,0,0.75)] transition-[width,height] duration-200 ease-out
          inset-x-2.5 bottom-[calc(0.65rem+env(safe-area-inset-bottom,0px))] h-[min(86dvh,740px)] rounded-3xl
          md:inset-x-auto md:bottom-6 md:end-6
          ${
            isExpanded
              ? 'md:w-[min(900px,calc(100vw-3rem))] md:h-[min(820px,calc(100dvh-3rem))]'
              : 'md:w-[460px] md:h-[min(710px,calc(100dvh-3rem))]'
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dynamic Multi-Orb Aurora Background */}
        <div className="bh-gemini-aurora-layer" aria-hidden="true">
          <div className="bh-gemini-orb-1" />
          <div className="bh-gemini-orb-2" />
          <div className="bh-gemini-orb-3" />
        </div>

        {/* Mobile grab affordance */}
        <div className="relative z-10 md:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant" />
        </div>

        {/* Authentic Gemini Header with Integrated Engine Switcher */}
        <header className="relative z-10 px-4 pt-2.5 md:pt-3.5 pb-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar
              size="sm"
              color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
              shape="squircle"
              decorative
              className="size-9"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14px] font-bold bg-gradient-to-l from-indigo-600 via-sky-600 to-teal-600 dark:from-indigo-300 dark:via-sky-300 dark:to-teal-300 bg-clip-text text-transparent leading-[1.6] py-0.5 truncate max-w-[185px] sm:max-w-[260px]">
                  {headerEngineTitle}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 whitespace-nowrap border ${
                    engine === 'local_slm'
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-indigo-500/12 border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      engine === 'local_slm' ? 'bg-emerald-500' : 'bg-indigo-500'
                    }`}
                  />
                  {engine === 'local_slm' ? 'آفلاین پیش‌فرض' : 'آنلاین'}
                </span>
              </div>
              <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-normal mt-0.5 truncate tabular-nums">
                {engineSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeTab === 'chat' && hasConversation && (
              <button
                type="button"
                onClick={handleResetChat}
                title="شروع گفتگوی جدید"
                aria-label="شروع گفتگوی جدید"
                className="bh-glass-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              >
                <Icon name="refresh" className="w-[15px] h-[15px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="کوچک‌کردن پنجره"
              aria-label="کوچک‌کردن پنجره"
              className="hidden md:flex bh-glass-btn w-8 h-8 rounded-full items-center justify-center cursor-pointer"
            >
              <Icon name="expand_more" className="w-[16px] h-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              title={isExpanded ? 'حالت پنجره فشرده' : 'بزرگ‌نمایی پنجره'}
              aria-label={isExpanded ? 'حالت پنجره فشرده' : 'بزرگ‌نمایی پنجره'}
              className="hidden md:flex bh-glass-btn w-8 h-8 rounded-full items-center justify-center cursor-pointer"
            >
              <Icon
                name={isExpanded ? 'close_fullscreen' : 'open_in_full'}
                className="w-[14px] h-[14px]"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="بستن دستیار هوشمند"
              aria-label="بستن دستیار هوشمند"
              className="cursor-pointer shrink-0"
            >
              <Icon name="close" className="w-[18px] h-[18px]" />
            </button>
          </div>
        </header>

        {/* Sleek Horizontal Scrollable Tool Pills */}
        <nav
          aria-label="ابزارهای دستیار هوشمند"
          className="relative z-10 px-3.5 pb-2 border-b border-light-outline-variant/45 dark:border-dark-outline-variant/45 shrink-0"
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {tabs.map((tb) => {
              const active = activeTab === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onPointerEnter={tb.id !== 'chat' ? preloadAiAssistantTools : undefined}
                  onFocus={tb.id !== 'chat' ? preloadAiAssistantTools : undefined}
                  onClick={() => setActiveTab(tb.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 min-h-[33px] rounded-full text-[11.5px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'text-white font-bold'
                      : 'bh-glass-btn font-medium'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={motionAllowed ? 'ai-assistant-tab-pill' : undefined}
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-l from-indigo-600 via-sky-600 to-teal-600 shadow-sm shadow-indigo-950/20"
                    />
                  )}
                  <Icon name={tb.icon} className="relative z-10 w-[14px] h-[14px] shrink-0" />
                  <span className="relative z-10">{tb.label}</span>
                  {typeof tb.badge === 'number' && tb.badge > 0 && (
                    <span
                      className={`relative z-10 px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {toPersianDigits(tb.badge)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <AnimatePresence mode="wait" initial={false}>
        {/* TAB 1: Gemini-Style Conversational Copilot */}
        {activeTab === 'chat' && (
          <motion.div
            key="ai-tab-chat"
            initial={motionAllowed ? { opacity: 0, y: 6 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
            transition={BH_TRANSITION_FAST}
            className="relative z-10 flex-1 min-h-0 flex flex-col"
          >
            {/* Compact Engine & Voice Controls Bar */}
            <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 border-b border-white/25 dark:border-white/10 bg-transparent shrink-0 text-[11px]">
              <div className="inline-flex items-center p-0.5 rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/75 dark:border-dark-outline-variant/75">
                <button
                  type="button"
                  onClick={() => {
                    setEngine('local_slm');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                    engine === 'local_slm'
                      ? 'bg-indigo-600 text-white'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  موتور آفلاین
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEngine('online_gemini');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                    engine === 'online_gemini'
                      ? 'bg-gradient-to-l from-indigo-600 to-sky-500 text-white'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Gemini 4
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {isSpeaking && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-600 text-white cursor-pointer"
                  >
                    <Icon name="stop" className="w-[11px] h-[11px]" />
                    <span>توقف</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleVoiceOutput(!voiceOutputEnabled)}
                  title="پخش صوتی پاسخ دستیار هوشمند"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                    voiceOutputEnabled
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bh-glass-btn'
                  }`}
                >
                  <Icon
                    name={voiceOutputEnabled ? 'volume_up' : 'volume_off'}
                    className="w-[13.5px] h-[13.5px]"
                  />
                  <span>صدا</span>
                </button>
                {hasConversation && (
                  <button
                    type="button"
                    onClick={() => setShowSuggestions((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      showSuggestions
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bh-glass-btn'
                    }`}
                  >
                    <span>پیشنهادها</span>
                  </button>
                )}
              </div>
            </div>

            {engine === 'online_gemini' &&
              (geminiServerState === 'missing_key' || geminiServerState === 'offline') && (
                <div className="mx-3.5 mt-2 px-3 py-2 rounded-2xl bg-amber-500/12 border border-amber-500/35 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <span className="leading-relaxed">
                    {geminiServerState === 'offline'
                      ? 'اتصال اینترنت یا سرور در دسترس نیست؛ برای کار بدون اینترنت به موتور بومی آفلاین برگردید.'
                      : 'کلید GEMINI_API_KEY در تنظیمات سرور (Settings > Secrets) ثبت نشده است؛ برای ادامه می‌توانید از موتور بومی آفلاین استفاده کنید.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('local_slm');
                      setChatError(null);
                    }}
                    className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    موتور آفلاین
                  </button>
                </div>
              )}

            {hasConversation && showSuggestions && (
              <div className="px-3.5 py-2 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 flex flex-wrap gap-1.5 shrink-0">
                {activeStarterPrompts.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => void handleSendChat(sp)}
                    className="bh-glass-btn px-2.5 py-1.5 rounded-xl text-[11px] text-start cursor-pointer"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            )}

            {/* Relative Feed + Docked Frosted Bottom Composer Stack */}
            <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Message Feed OR Authentic Gemini Centered Welcome Hero */}
            <div
              ref={chatScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 pt-3.5 pb-[148px] space-y-4 text-[13px] overscroll-contain"
            >
              {!hasConversation ? (
                <div className="flex flex-col gap-4 py-1.5">
                  <div className="flex flex-col items-center text-center px-3 pt-2">
                    <div className="mb-2.5 flex items-center justify-center">
                      <Avatar
                        size="lg"
                        color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
                        shape="squircle"
                      />
                    </div>
                    <span className="text-[12.5px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-0.5">
                      سلام!
                    </span>
                    <h3 className="text-[18px] sm:text-[20px] font-bold bg-gradient-to-l from-indigo-600 via-sky-500 to-teal-500 dark:from-indigo-300 dark:via-sky-300 dark:to-teal-300 bg-clip-text text-transparent leading-[1.6] py-0.5">
                      چطور می‌توانم کمکتان کنم؟
                    </h3>
                    <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 max-w-md leading-relaxed">
                      تحلیل لحظه‌ای سود و نقدینگی، تغییر تم برنامه، دیکته صوتی فاکتور یا اسکن تصویر قبض و فاکتور
                    </p>
                  </div>

                  {/* Quick Voice & Camera Frosted Cards */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('voice')}
                      onPointerEnter={preloadAiAssistantTools}
                      className="p-3 rounded-2xl bg-light-surface-container-lowest/82 dark:bg-dark-surface-container/82 border border-indigo-500/25 hover:border-indigo-500/60 flex items-center gap-2.5 text-start cursor-pointer transition-all shadow-sm"
                    >
                      <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Icon name="mic" className="w-[17px] h-[17px]" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12px] font-bold truncate text-light-on-surface dark:text-dark-on-surface">دیکته صوتی</div>
                        <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">ثبت فاکتور با صدا</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('vision')}
                      onPointerEnter={preloadAiAssistantTools}
                      className="p-3 rounded-2xl bg-light-surface-container-lowest/82 dark:bg-dark-surface-container/82 border border-sky-500/25 hover:border-sky-500/60 flex items-center gap-2.5 text-start cursor-pointer transition-all shadow-sm"
                    >
                      <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-600 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Icon name="photo_camera" className="w-[17px] h-[17px]" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12px] font-bold truncate text-light-on-surface dark:text-dark-on-surface">دوربین و اسکن</div>
                        <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">خواندن عکس فاکتور</div>
                      </div>
                    </button>
                  </div>

                  {/* Adaptive Learning Memory + Smart Hover Coach Control Card */}
                  <div className="px-3 py-2.5 rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.07] dark:bg-indigo-500/[0.1] flex flex-col gap-2 text-start">
                    <div className="flex items-start gap-2">
                      <span className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <Icon name="psychology" className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between flex-wrap gap-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 leading-snug">
                          <span>یادگیری رفتار کاربر و راهنمای هوشمند</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 text-light-on-surface dark:text-dark-on-surface border border-indigo-500/20 shrink-0 whitespace-nowrap">
                            {behaviorPaused ? 'متوقف' : proficiencySummary.levelLabel}
                          </span>
                        </div>
                        <p className="text-[10.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                          {proficiencySummary.insightText}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-indigo-500/15">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !hoverCoachEnabled;
                            const cur = loadUiLayoutPrefs();
                            saveUiLayoutPrefs({ ...cur, hoverCoachEnabled: next });
                            setHoverCoachEnabled(next);
                            onNotify(
                              next
                                ? 'راهنمای هوشمند (Hover Coach) فعال شد.'
                                : 'راهنمای هوشمند (Hover Coach) خاموش شد.'
                            );
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[10.5px] font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                            hoverCoachEnabled
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                              : 'bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/70 border-light-outline-variant text-light-on-surface-variant'
                          }`}
                        >
                          <Icon name="tips_and_updates" className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>راهنمای هاور: {hoverCoachEnabled ? 'روشن' : 'خاموش'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextPaused = !behaviorPaused;
                            setBehaviorLearningPaused(nextPaused);
                            setBehaviorPaused(nextPaused);
                            onNotify(
                              nextPaused
                                ? 'ثبت الگوی رفتار کاربر موقتاً متوقف شد.'
                                : 'یادگیری هوشمند رفتار کاربر دوباره فعال شد.'
                            );
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                            !behaviorPaused
                              ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-800 dark:text-indigo-200'
                              : 'bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {behaviorPaused ? 'ادامه یادگیری' : 'یادگیری: فعال'}
                        </button>
                      </div>
                      {behaviorProfile.totalEvents > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const fresh = resetBehaviorProfile();
                            setBehaviorProfile(fresh);
                            onNotify('حافظه الگوی رفتار کاربر بازنشانی شد.');
                          }}
                          className="px-2 py-1 rounded-xl text-[10px] font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                        >
                          پاک‌سازی حافظه ({toPersianDigits(behaviorProfile.totalEvents)})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Live Cross-Module Proactive ERP Radar */}
                  {proactiveNudges.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[11px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center gap-1.5">
                          <Icon name="auto_awesome" className="w-3.5 h-3.5 text-indigo-500" />
                          <span>رادار هوشمند کل برنامه ({toPersianDigits(proactiveNudges.length)} هشدار فعال)</span>
                        </span>
                      </div>
                      <div className="flex flex-col gap-2">
                        {proactiveNudges.map((nudge) => (
                          <div
                            key={nudge.id}
                            className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 text-[11.5px] ${
                              nudge.severity === 'critical'
                                ? 'bg-rose-500/8 border-rose-500/30'
                                : nudge.severity === 'warning'
                                ? 'bg-amber-500/8 border-amber-500/30'
                                : 'bg-indigo-500/8 border-indigo-500/25'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {nudge.moduleLabel} · {nudge.detail}
                              </div>
                              <div className="font-bold text-[12px] truncate">{nudge.title}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (nudge.commands && nudge.commands.length > 0 && onExecuteAiCommand) {
                                  const hasSensitive = nudge.commands.some((c) => isSensitiveAiCommand(c));
                                  if (hasSensitive) {
                                    setMessages((prev) => [
                                      ...prev,
                                      {
                                        id: `a-nudge-confirm-${Date.now()}`,
                                        role: 'assistant',
                                        engineLabel: 'پیش‌نمایش اقدام هوشمند رادار ERP',
                                        text: `آیا عملیات «${nudge.title}» اجرا شود؟`,
                                        pendingCommands: nudge.commands,
                                        pendingCommandsStatus: 'pending',
                                      },
                                    ]);
                                    return;
                                  }
                                  void Promise.resolve(onExecuteAiCommand(nudge.commands)).then((labels: string[]) => {
                                    setErpPulseTick((t) => t + 1);
                                    if (labels.length > 0) {
                                      setMessages((prev) => [
                                        ...prev,
                                        {
                                          id: `a-nudge-${Date.now()}`,
                                          role: 'assistant',
                                          engineLabel: 'اقدام هوشمند رادار ERP',
                                          text: `عملیات «${nudge.title}» اجرا شد.`,
                                          appliedLabels: labels,
                                        },
                                      ]);
                                    }
                                  });
                                } else if (nudge.prompt) {
                                  void handleSendChat(nudge.prompt);
                                }
                              }}
                              className="shrink-0 px-2.5 py-1.5 rounded-xl bg-light-primary text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              {nudge.actionLabel}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Gemini Suggestion Prompt Cards */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant px-0.5">
                      پیشنهادهای هوشمند متناسب با کار شما
                    </div>
                    <div className={`grid gap-2 ${isExpanded ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                      {activeStarterPrompts.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => void handleSendChat(sp)}
                          className="group flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-light-surface-container-lowest/84 dark:bg-dark-surface-container/84 border border-light-outline-variant/85 dark:border-dark-outline-variant/75 hover:border-indigo-500/65 hover:bg-light-surface-container-lowest/95 dark:hover:bg-dark-surface-container-high/90 text-start text-[12px] font-semibold text-light-on-surface dark:text-dark-on-surface cursor-pointer transition-all shadow-xs"
                        >
                          <span className="min-w-0 leading-relaxed">{sp}</span>
                          <Icon
                            name="chevron_left"
                            className="w-[15px] h-[15px] text-light-on-surface-variant group-hover:text-indigo-500 shrink-0 transition-transform group-hover:-translate-x-0.5"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex flex-col items-start">
                        <div className="max-w-[88%] sm:max-w-[82%] flex flex-col gap-1.5 px-4 py-2.5 leading-relaxed bg-light-surface-container-high/92 dark:bg-dark-surface-container-high/92 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface rounded-[22px] rounded-es-md shadow-xs">
                          {msg.imagePreviewUrl && (
                            <img
                              src={msg.imagePreviewUrl}
                              alt="تصویر پیوست‌شده"
                              className="max-h-40 rounded-xl object-contain bg-black/10 border border-light-outline-variant/40 mb-1"
                            />
                          )}
                          <div className="whitespace-pre-line tabular-nums font-medium">{msg.text}</div>
                        </div>
                      </div>
                    );
                  }

                  /* Editorial Unboxed Gemini Assistant Reply with Side Sparkle Emblem */
                  return (
                    <div key={msg.id} className="flex items-start gap-2.5 group">
                      <Avatar
                        size="sm"
                        color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
                        shape="circle"
                        interactive={false}
                        decorative
                        className="size-7 mt-0.5"
                      />
                      <div className="min-w-0 flex-1 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span className="font-semibold truncate">{msg.engineLabel || 'دستیار هوشمند آفلاین'}</span>
                        </div>

                        <div className="whitespace-pre-line tabular-nums leading-[1.82] text-light-on-surface dark:text-dark-on-surface">
                          {msg.text}
                        </div>

                        {msg.extractedInvoice && (
                          <button
                            type="button"
                            onClick={() => commitVisionInvoiceRecord(msg.extractedInvoice!)}
                            className="mt-0.5 w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 hover:brightness-110 text-white text-[11.5px] font-semibold cursor-pointer shadow-sm"
                          >
                            ثبت مستقیم پیش‌نویس فاکتور از اسکن
                          </button>
                        )}

                        {msg.pendingVoucher && (
                          <div className="mt-1 p-3 rounded-2xl bg-light-surface-container-low/90 dark:bg-dark-surface-container border border-emerald-500/35 space-y-2 text-[11.5px]">
                            <div className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                              <Icon name="receipt_long" className="w-4 h-4 shrink-0" />
                              <span>{msg.pendingVoucher.title}</span>
                            </div>
                            <ul className="space-y-0.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {msg.pendingVoucher.summaryLines.map((line, idx) => (
                                <li key={idx}>• {line}</li>
                              ))}
                            </ul>
                            {msg.pendingVoucherCommitted ? (
                              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                <Icon name="check_circle" className="w-4 h-4" />
                                <span>سند با موفقیت در دفتر کل ثبت شد</span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  const v = msg.pendingVoucher!;
                                  const fy = normalizeFiscalYearCode(fiscalYear || '1404');
                                  onCreateJournalFromAi({
                                    id: `j-ai-bi-${Date.now()}`,
                                    docNumber: `DOC-${fy}-${String(Date.now()).slice(-4)}`,
                                    date: v.dateShamsi,
                                    description: v.description,
                                    accountCode: v.accountDebitCode,
                                    accountName: v.accountDebitName,
                                    partyName: v.partyName,
                                    voucherType: v.kind === 'receipt' ? 'خزانه‌داری' : 'عمومی',
                                    costCenter: 'دستیار هوشمند',
                                    debit: v.amountIrr,
                                    credit: v.amountIrr,
                                    status: 'پیش‌نویس',
                                    lineItems: [
                                      {
                                        accountCode: v.accountDebitCode,
                                        accountName: v.accountDebitName,
                                        description: v.description,
                                        partyName: v.partyName,
                                        debit: v.amountIrr,
                                        credit: 0,
                                      },
                                      {
                                        accountCode: v.accountCreditCode,
                                        accountName: v.accountCreditName,
                                        description: v.description,
                                        partyName: v.partyName,
                                        debit: 0,
                                        credit: v.amountIrr,
                                      },
                                    ],
                                  });
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, pendingVoucherCommitted: true } : m
                                    )
                                  );
                                  onNotify(`${v.title} با موفقیت به‌صورت پیش‌نویس در دفتر کل ثبت شد.`);
                                }}
                                className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11.5px] cursor-pointer"
                              >
                                تأیید و ثبت پیش‌نویس سند در دفتر کل
                              </button>
                            )}
                          </div>
                        )}

                        {msg.rootCause && msg.rootCause.evidences.length > 0 && (
                          <div className="mt-1 space-y-1.5 text-[11px]">
                            {msg.rootCause.evidences.map((ev) => (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => {
                                  onNavigateTab(ev.navigateTab);
                                  onClose();
                                }}
                                className="w-full p-2.5 rounded-xl bg-light-surface-container-low/90 dark:bg-dark-surface-container border border-light-outline-variant hover:border-[#6760FD]/50 flex items-center justify-between gap-2 text-right cursor-pointer transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold truncate">{ev.label}</div>
                                  <div className="text-[10px] text-[var(--aura-text-muted)] tabular-nums">
                                    {ev.detail} · {toPersianDigits(ev.date)}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0 font-bold text-[#6760FD] dark:text-indigo-300 tabular-nums sensitive-money">
                                  <span>{formatMoney(ev.amountIrr, currencyUnit)}</span>
                                  <Icon name="chevron_left" className="w-3.5 h-3.5" />
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.batchVouchers && msg.batchVouchers.length > 0 && (
                          <div className="mt-1 p-3 rounded-2xl bg-light-surface-container-low/90 dark:bg-dark-surface-container border border-[#6760FD]/35 space-y-2 text-[11px]">
                            <div className="font-bold text-[#6760FD] dark:text-indigo-300 flex items-center gap-1.5">
                              <Icon name="receipt_long" className="w-4 h-4 shrink-0" />
                              <span>پیش‌نمایش ثبت گروهی ({toPersianDigits(msg.batchVouchers.length)} سند)</span>
                            </div>
                            <div className="overflow-x-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                              <table className="w-full text-[10.5px]">
                                <thead>
                                  <tr className="border-b border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container">
                                    <th className="p-1.5 text-right">شرح</th>
                                    <th className="p-1.5 text-center">بدهکار</th>
                                    <th className="p-1.5 text-end">مبلغ</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-light-outline-variant">
                                  {msg.batchVouchers.map((bv) => (
                                    <tr key={bv.id}>
                                      <td className="p-1.5 truncate max-w-[140px]">{bv.description}</td>
                                      <td className="p-1.5 text-center font-mono text-[10px]">{bv.debitAccountCode}</td>
                                      <td className="p-1.5 text-end font-bold tabular-nums sensitive-money">
                                        {formatMoney(bv.amountIrr, currencyUnit, false)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {msg.batchVouchersCommitted ? (
                              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                <Icon name="check_circle" className="w-4 h-4" />
                                <span>همه اسناد به‌صورت پیش‌نویس ثبت شدند</span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  msg.batchVouchers!.forEach((bv) => {
                                    onCreateJournalFromAi(bv.journalEntry);
                                  });
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, batchVouchersCommitted: true } : m
                                    )
                                  );
                                  onNotify(`${toPersianDigits(msg.batchVouchers!.length)} سند پیش‌نویس با موفقیت ثبت شد.`);
                                }}
                                className="w-full min-h-[34px] px-3 py-1.5 rounded-xl bg-[#6760FD] hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                تأیید و ثبت همه به‌عنوان پیش‌نویس
                              </button>
                            )}
                          </div>
                        )}

                        {msg.pendingCommands && msg.pendingCommands.length > 0 && (
                          <div className="mt-1 p-3 rounded-2xl bg-amber-500/[0.08] dark:bg-amber-500/[0.12] border border-amber-500/35 space-y-2 text-[11.5px]">
                            <div className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                              <Icon name="settings_suggest" className="w-4 h-4 shrink-0" />
                              <span>پیش‌نمایش عملیات پیشنهادی ({toPersianDigits(msg.pendingCommands.length)})</span>
                            </div>
                            <ul className="space-y-1 text-[11px] text-light-on-surface dark:text-dark-on-surface">
                              {msg.pendingCommands.map((cmd, idx) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <span className="text-amber-600 dark:text-amber-300 font-bold">•</span>
                                  <span className="min-w-0 leading-relaxed">{cmd.label}</span>
                                </li>
                              ))}
                            </ul>
                            {msg.pendingCommandsStatus === 'executed' ? (
                              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                <Icon name="check" className="w-4 h-4" />
                                <span>تایید و با موفقیت اجرا شد</span>
                              </div>
                            ) : msg.pendingCommandsStatus === 'cancelled' ? (
                              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-on-surface-variant">
                                <Icon name="close" className="w-3.5 h-3.5" />
                                <span>عملیات لغو شد</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!onExecuteAiCommand) return;
                                    void Promise.resolve(onExecuteAiCommand(msg.pendingCommands!)).then((labels) => {
                                      setErpPulseTick((t) => t + 1);
                                      setMessages((prev) =>
                                        prev.map((m) =>
                                          m.id === msg.id
                                            ? {
                                                ...m,
                                                pendingCommandsStatus: 'executed',
                                                appliedLabels: [...(m.appliedLabels ?? []), ...labels],
                                              }
                                            : m
                                        )
                                      );
                                    });
                                  }}
                                  className="flex-1 min-h-[34px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer inline-flex items-center justify-center gap-1"
                                >
                                  <Icon name="check" className="w-3.5 h-3.5" />
                                  <span>تایید و اجرا</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMessages((prev) =>
                                      prev.map((m) =>
                                        m.id === msg.id ? { ...m, pendingCommandsStatus: 'cancelled' } : m
                                      )
                                    );
                                    onNotify('اجرای عملیات پیشنهادی لغو شد.');
                                  }}
                                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                                >
                                  <Icon name="close" className="w-3.5 h-3.5" />
                                  <span>انصراف</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {msg.appliedLabels && msg.appliedLabels.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {msg.appliedLabels.map((lbl, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/14 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold"
                              >
                                <Icon name="task_alt" className="w-[12.5px] h-[12.5px]" />
                                {lbl}
                              </span>
                            ))}
                          </div>
                        )}

                        {msg.actions && msg.actions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {msg.actions.map((act, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleRunChatAction(act)}
                                className="bh-glass-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold hover:border-indigo-500 cursor-pointer"
                              >
                                <span>{act.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Gemini Response Toolbar (Copy + Read Aloud) */}
                        <div className="flex items-center gap-1 pt-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(msg.id, msg.text, 'پاسخ دستیار در حافظه کپی شد.')
                            }
                            title="کپی متن پاسخ"
                            aria-label="کپی متن پاسخ"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full hover:bg-light-surface-container-low/80 dark:hover:bg-dark-surface-container/80 hover:text-light-on-surface dark:hover:text-dark-on-surface text-[10.5px] cursor-pointer transition-colors"
                          >
                            <Icon
                              name={copiedId === msg.id ? 'check' : 'content_copy'}
                              className={`w-[13px] h-[13px] ${
                                copiedId === msg.id ? 'text-indigo-500' : ''
                              }`}
                            />
                            <span>{copiedId === msg.id ? 'کپی شد' : 'کپی'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => speakPersianReply(msg.text)}
                            title="خواندن صوتی"
                            aria-label="خواندن صوتی"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full hover:bg-light-surface-container-low/80 dark:hover:bg-dark-surface-container/80 hover:text-light-on-surface dark:hover:text-dark-on-surface text-[10.5px] cursor-pointer transition-colors"
                          >
                            <Icon name="volume_up" className="w-[13.5px] h-[13.5px]" />
                            <span>شنیدن</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {loadingChat && (
                <div className="flex items-center gap-2.5 px-1">
                  <Avatar
                    size="sm"
                    color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
                    shape="circle"
                    interactive={false}
                    decorative
                    className="size-7 animate-pulse"
                  />
                  <div className="px-3.5 py-2 rounded-2xl bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 border border-indigo-500/25 text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {engine === 'local_slm'
                      ? 'در حال تحلیل با موتور بومی آفلاین...'
                      : 'در حال تحلیل و نگارش پاسخ با Gemini...'}
                  </div>
                </div>
              )}

              {chatError && (
                <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 flex flex-col gap-2 text-[12px]">
                  <span>{chatError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('local_slm');
                      setChatError(null);
                    }}
                    className="self-start px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    ادامه با موتور آفلاین
                  </button>
                </div>
              )}

              {debtorReminders.length > 0 && (
                <div className="p-3 rounded-2xl bg-indigo-500/[0.12] border border-indigo-500/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-indigo-700 dark:text-indigo-300">
                      متن یادآوری بدهکاران
                    </span>
                    <button
                      type="button"
                      onClick={() => setDebtorReminders([])}
                      className="text-[11px] font-semibold text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                    >
                      بستن
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {debtorReminders.map((txt, idx) => {
                      const rId = `rem-${idx}`;
                      return (
                        <div
                          key={rId}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[11.5px] leading-relaxed"
                        >
                          <span className="min-w-0 tabular-nums">{txt}</span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(rId, txt, 'متن یادآوری در حافظه کپی شد.')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                          >
                            <Icon
                              name={copiedId === rId ? 'check' : 'content_copy'}
                              className="w-[12px] h-[12px]"
                            />
                            <span>{copiedId === rId ? 'کپی شد' : 'کپی'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Floating Bottom Composer Overlay (no full-width footer bar) */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 bg-transparent border-0 space-y-1.5">
              {/* Active Speech Recognition Strip */}
              {chatListening && (
                <div className="pointer-events-auto flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-rose-500/14 backdrop-blur-xl border border-rose-500/35 text-[11.5px] shadow-md">
                  <span className="flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300 min-w-0 truncate">
                    <Icon name="mic" className="w-[15px] h-[15px] shrink-0 animate-pulse" />
                    <span className="truncate">
                      {chatInterimText ? `«${chatInterimText}»` : 'در حال شنیدن صدای فارسی شما...'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void toggleChatSpeechConversation()}
                    className="px-2.5 py-1 rounded-xl bg-rose-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    توقف و ارسال
                  </button>
                </div>
              )}

              {/* Inline Photo or File Attachment Preview */}
              {(chatAttachedImageUrl || chatAttachedTextContent) && (
                <div className="pointer-events-auto flex items-center justify-between gap-2 p-2 rounded-2xl bg-indigo-500/[0.12] backdrop-blur-xl border border-indigo-500/30 shadow-md">
                  <div className="flex items-center gap-2 min-w-0">
                    {chatAttachedImageUrl ? (
                      <img
                        src={chatAttachedImageUrl}
                        alt="پیوست تصویر"
                        className="w-10 h-10 rounded-xl object-cover border border-indigo-500/35 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-indigo-500/18 border border-indigo-500/35 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-300">
                        <Icon name="description" className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold truncate">
                        {chatAttachedFileName || (chatAttachedImageUrl ? 'تصویر آماده تحلیل هوشمند' : 'فایل آماده تحلیل')}
                      </div>
                      <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {chatAttachedImageUrl
                          ? 'دستیار تصویر را تحلیل می‌کند و می‌تواند فرمان‌های ظاهری یا مالی اجرا کند'
                          : 'محتوای فایل (CSV/JSON/TXT) همراه پرسش به هوش مصنوعی ارسال می‌شود'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearChatAttachment}
                    aria-label="حذف فایل یا تصویر پیوست"
                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-rose-500/15 text-rose-600 cursor-pointer shrink-0"
                  >
                    <Icon name="close" className="w-[14px] h-[14px]" />
                  </button>
                </div>
              )}

              {/* Google AI Studio-Style Multi-Line Floating Rounded Prompt Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat();
                }}
                className="pointer-events-auto"
              >
                <input
                  ref={chatImageInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleChatImagePick}
                />
                <input
                  ref={chatFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,.csv,.json,.txt,.xml,text/csv,text/plain,application/json"
                  className="hidden"
                  onChange={handleChatFilePick}
                />
                <div
                  {...chatIceProps}
                  className="bh-ice-composer flex flex-col gap-1.5 p-2.5 rounded-[26px] bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-high/88 backdrop-blur-md border-[1.5px] border-indigo-500/28 dark:border-indigo-400/28 focus-within:border-indigo-500/85 focus-within:ring-2 focus-within:ring-indigo-500/20 shadow-[0_14px_38px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_16px_42px_-10px_rgba(2,6,23,0.72)] transition-all"
                >
                  <textarea
                    ref={chatInputRef}
                    rows={2}
                    value={promptInput}
                    onChange={(e) => {
                      setPromptInput(e.target.value);
                      const el = e.currentTarget;
                      el.style.height = 'auto';
                      el.style.height = `${Math.min(132, Math.max(46, el.scrollHeight))}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        if (!loadingChat && (promptInput.trim() || chatAttachedImageUrl || chatAttachedTextContent)) {
                          void handleSendChat();
                          e.currentTarget.style.height = 'auto';
                        }
                      }
                    }}
                    placeholder={`از ${headerEngineTitle} بپرسید، فایل/تصویر بفرستید یا ظاهر را تغییر دهید...`}
                    className="bh-ice-input w-full min-h-[46px] max-h-[132px] resize-none border-0 bg-transparent px-1.5 pt-0.5 text-[13px] leading-relaxed text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/75 dark:placeholder:text-dark-on-surface-variant/75 outline-none"
                  />

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant/45 dark:border-dark-outline-variant/45">
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => chatFileInputRef.current?.click()}
                        aria-label="پیوست فایل یا تصویر"
                        title="پیوست فایل (CSV / JSON / TXT / XML) یا تصویر"
                        className="h-9 px-2.5 rounded-[16px] inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 hover:bg-indigo-500/12 hover:text-indigo-600 dark:hover:text-indigo-300 border border-light-outline-variant/65 dark:border-dark-outline-variant/65 cursor-pointer transition-colors"
                      >
                        <Icon name="attach_file" className="w-[15px] h-[15px]" />
                        <span className="hidden sm:inline">فایل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => chatImageInputRef.current?.click()}
                        aria-label="افزودن عکس فاکتور یا دوربین"
                        title="عکسبرداری یا بارگذاری تصویر فاکتور / ظاهر برنامه"
                        className="h-9 px-2.5 rounded-[16px] inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 hover:bg-indigo-500/12 hover:text-indigo-600 dark:hover:text-indigo-300 border border-light-outline-variant/65 dark:border-dark-outline-variant/65 cursor-pointer transition-colors"
                      >
                        <Icon name="photo_camera" className="w-[15px] h-[15px]" />
                        <span className="hidden sm:inline">تصویر</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void toggleChatSpeechConversation()}
                        aria-label={chatListening ? 'توقف تشخیص گفتار' : 'گفتگوی صوتی فارسی'}
                        title={
                          micPermission === 'denied'
                            ? 'مجوز میکروفون مسدود است — کلیک برای تلاش مجدد'
                            : chatListening
                            ? 'توقف ضبط صدا'
                            : 'صحبت با دستیار هوشمند'
                        }
                        className={`h-9 px-2.5 rounded-[16px] inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold border cursor-pointer transition-colors ${
                          chatListening
                            ? 'bg-rose-600 text-white border-rose-600'
                            : micPermission === 'denied'
                            ? 'text-rose-500 border-rose-500/35 hover:bg-rose-500/10'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border-light-outline-variant/65 dark:border-dark-outline-variant/65 hover:bg-indigo-500/12 hover:text-indigo-600 dark:hover:text-indigo-300'
                        }`}
                      >
                        {chatListening ? (
                          <Icon name="stop" className="w-[13px] h-[13px]" />
                        ) : (
                          <Icon name="mic" className="w-[15px] h-[15px]" />
                        )}
                        <span className="hidden sm:inline">{chatListening ? 'توقف' : 'صدا'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden md:inline text-[10px] text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75 select-none">
                        Enter ارسال · Shift+Enter خط جدید
                      </span>
                      <button
                        type="submit"
                        disabled={loadingChat || (!promptInput.trim() && !chatAttachedImageUrl && !chatAttachedTextContent)}
                        aria-label="ارسال پیام"
                        title="ارسال پیام"
                        className="h-9 px-4 rounded-[16px] bg-gradient-to-tr from-indigo-600 via-sky-500 to-teal-500 hover:brightness-110 text-white border border-white/25 ring-1 ring-indigo-500/25 inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-all active:scale-95 shadow-[0_4px_14px_-3px_rgba(79,70,229,0.5)] text-[11.5px] font-bold"
                      >
                        <span>ارسال</span>
                        <Icon name="arrow_upward" className="w-[15px] h-[15px]" />
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            </div>
            </div>
            </motion.div>
        )}

        {/* SECONDARY TABS: Lazy-Loaded Split Module */}
        {activeTab !== 'chat' && (
          <motion.div
            key={`ai-tab-${activeTab}`}
            initial={motionAllowed ? { opacity: 0, y: 6 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
            transition={BH_TRANSITION_FAST}
            className="relative z-10 flex-1 min-h-0 flex flex-col"
          >
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-8 text-[12px] text-light-on-surface-variant gap-2">
                  <Avatar
                    size="sm"
                    color={engine === 'local_slm' ? 'turquoise' : 'indigo'}
                    shape="circle"
                    interactive={false}
                    decorative
                    className="size-6 animate-pulse"
                  />
                  <span>در حال بارگذاری ابزار هوشمند...</span>
                </div>
              }
            >
              <AiAssistantTools
                activeTab={activeTab}
                isExpanded={isExpanded}
                currencyUnit={currencyUnit}
                micPermission={micPermission}
                cameraPermission={cameraPermission}
                onCameraPermissionChange={setCameraPermission}
                voiceText={voiceText}
                onChangeVoiceText={setVoiceText}
                dictationPayMode={dictationPayMode}
                onChangeDictationPayMode={setDictationPayMode}
                listening={listening}
                onToggleVoiceListening={() => void toggleVoiceListening()}
                parsedVoiceDraft={parsedVoiceDraft}
                onCommitVoiceDraft={handleCommitVoiceDraft}
                visionScanMode={visionScanMode}
                onChangeVisionScanMode={(m) => {
                  setVisionScanMode(m);
                  setVisionExtracted(null);
                  setVisionError(null);
                }}
                visionImageUrl={visionImageUrl}
                visionNote={visionNote}
                visionLoading={visionLoading}
                visionError={visionError}
                visionExtracted={visionExtracted}
                onChangeVisionExtracted={setVisionExtracted}
                onChangeVisionNote={setVisionNote}
                onVisionUpload={handleVisionUpload}
                onVisionCaptureDataUrl={(dataUrl, mime) => {
                  setVisionImageUrl(dataUrl);
                  setVisionMime(mime);
                  setVisionError(null);
                  setVisionExtracted(null);
                }}
                onClearVisionImage={() => {
                  setVisionImageUrl('');
                  setVisionExtracted(null);
                  setVisionError(null);
                }}
                onRunVisionScan={() => void handleRunVisionScan()}
                onCommitVisionExtracted={() => {
                  if (visionExtracted) commitVisionExtractedByMode(visionExtracted);
                }}
                proactiveAlerts={proactiveAlerts}
                onOpenTimeMachine={onOpenTimeMachine}
                onNavigateTab={onNavigateTab}
                onCloseModal={onClose}
                fxShockPct={fxShockPct}
                salesDeltaPct={salesDeltaPct}
                arDelayDays={arDelayDays}
                onChangeFxShockPct={setFxShockPct}
                onChangeSalesDeltaPct={setSalesDeltaPct}
                onChangeArDelayDays={setArDelayDays}
                simulatorResult={simulatorResult}
                models={models}
                selectedModelId={selectedModelId}
                ensembleEnabled={ensembleEnabled}
                onSelectModel={onSelectModel}
                onToggleModel={onToggleModel}
                onUpdateModelWeight={onUpdateModelWeight}
                onInstallModel={onInstallModel}
                onToggleEnsemble={onToggleEnsemble}
                journals={journals}
                invoices={invoices}
                inventory={inventory}
                cheques={cheques}
                parties={parties}
                onCreateInvoiceFromAi={onCreateInvoiceFromAi}
                onCreateJournalFromAi={onCreateJournalFromAi}
                onNotify={onNotify}
              />
            </Suspense>
          </motion.div>
        )}
        </AnimatePresence>
      </motion.aside>
    </ModalPortal>
  );
};
