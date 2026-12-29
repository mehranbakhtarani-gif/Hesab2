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
import { authFetch } from '../../lib/firebase';
import { computeLiveTrialBalance } from '../../core/domain/accountingCore';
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
import type {
  ChequeItem,
  CurrencyRate,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  NavTab,
  PartyRecord,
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
} from './AiAssistantTools';

const AiAssistantTools = lazy(() =>
  import('./AiAssistantTools').then((m) => ({ default: m.AiAssistantTools }))
);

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
  onExecuteAiCommand?: (commands: AiAppCommand[]) => string[] | Promise<string[]>;
  onNotify: (msg: string) => void;
}

type AiTab = 'chat' | SecondaryAiTab;
type AiEngine = 'local_slm' | 'online_gemini';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreviewUrl?: string;
  extractedInvoice?: VisionExtracted;
  engineLabel?: string;
  appliedLabels?: string[];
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
  'استودیوی شخصی‌سازی را باز کن',
  'کارت تقویم را بیاور بالای داشبورد',
  'تم شیشه‌ای اورا فعال کن',
  'منوی کناری را فعال کن و انیمیشن‌ها را ملایم کن',
  'چک‌آپ جامع ۱۶ بخش بیلیون حساب',
  'خلاصه فروش، سود و نقدینگی',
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
    'جمع سود و زیان و تراز آزمایشی الان چقدر است؟',
    'چک‌های نزدیک سررسید را لیست کن',
    'وضعیت نقدینگی صندوق و بانک را بگو',
  ],
};

const GeminiSparkleMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="bh-gemini-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4F46E5" />
        <stop offset="52%" stopColor="#0EA5E9" />
        <stop offset="100%" stopColor="#14B8A6" />
      </linearGradient>
    </defs>
    <path
      d="M12 2C12.7 7.1 16.9 11.3 22 12C16.9 12.7 12.7 16.9 12 22C11.3 16.9 7.1 12.7 2 12C7.1 11.3 11.3 7.1 12 2Z"
      fill="url(#bh-gemini-grad)"
    />
  </svg>
);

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
  onExecuteAiCommand,
  onNotify,
}) => {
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
  const motionAllowed = useMotionAllowed();

  const parsedVoiceDraft: VoiceParsedDraft | null = useMemo(
    () => parseVoiceAccountingCommand(voiceText, parties, inventory),
    [voiceText, parties, inventory]
  );

  const simulatorResult = useMemo(() => {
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
  }, [journals, invoices, fxShockPct, salesDeltaPct, arDelayDays]);

  const activeModels = models.filter((m) => m.enabled);
  const selectedModel = models.find((m) => m.id === selectedModelId) ?? activeModels[0] ?? models[0];
  const proactiveAlerts = useMemo(
    () =>
      runEnterpriseAuditChecks({ journals, invoices, inventory, cheques, parties }).filter(
        (c) => c.status !== 'pass'
      ),
    [journals, invoices, inventory, cheques, parties]
  );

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

  const buildFinancialContext = () => {
    const usdRate = currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000;
    const draftCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
    const lowStock = inventory
      .filter((i) => i.qtyOnHand <= i.reorderPoint)
      .map((i) => ({ sku: i.sku, name: i.name, qty: i.qtyOnHand, reorderPoint: i.reorderPoint }));
    const openReceivables = invoices
      .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    const urgentCheques = cheques
      .filter((c) => c.status === 'سررسید نزدیک')
      .map((c) => ({ number: c.chequeNumber, party: c.party, amountIrr: c.amount, due: c.dueDate }));
    return {
      todayShamsi: getTodayShamsi(),
      currencyDisplayUnit: currencyUnit,
      usdToIrr: usdRate,
      journalCount: journals.length,
      draftJournals: draftCount,
      invoiceCount: invoices.length,
      openReceivablesIrr: openReceivables,
      lowStockItems: lowStock,
      urgentCheques,
      partyCount: parties.length,
    };
  };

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
      dueDate: '۱۴۰۴/۱۰/۳۰',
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
        const resp = await authFetch('/api/ai/vision-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: attachedImg,
            mimeType: attachedMime,
            note: rawText,
          }),
        });
        const data = (await resp.json()) as {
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
      } catch {
        setChatError('عدم دسترسی به سرویس آنلاین اسکن تصویر؛ در حالت آفلاین می‌توانید از ثبت سریع استفاده کنید.');
      } finally {
        setLoadingChat(false);
      }
      return;
    }

    if (engine === 'local_slm') {
      const localRes = runLocalCopilotQuery({
        query: q,
        journals,
        invoices,
        inventory,
        cheques,
        parties,
        currencyUnit,
      });
      let appliedLabels: string[] = [];
      if (localRes.commands && localRes.commands.length > 0 && onExecuteAiCommand) {
        appliedLabels = await onExecuteAiCommand(localRes.commands);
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
          actions: localRes.actions,
        },
      ]);
      if (voiceOutputEnabled) {
        speakPersianReply(localRes.reply);
      }
      return;
    }

    // Online Gemini Copilot via server-side /api/ai/copilot (+ local instant UI command execution)
    const inlineCommands = parseOfflineAiAppCommands(q, parties, inventory);
    let inlineApplied: string[] = [];
    if (inlineCommands.length > 0 && onExecuteAiCommand) {
      inlineApplied = await onExecuteAiCommand(inlineCommands);
    }

    setLoadingChat(true);
    try {
      const resp = await authFetch('/api/ai/copilot', {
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
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        model?: string;
        reply?: string;
        suggestedActions?: ChatMessage['actions'];
        uiCommands?: AiAppCommand[];
      };
      if (!resp.ok || !data.ok) {
        setChatError(data.error || 'خطا در ارتباط با هوش مصنوعی Gemini.');
        return;
      }
      let remoteApplied: string[] = [];
      if (
        Array.isArray(data.uiCommands) &&
        data.uiCommands.length > 0 &&
        onExecuteAiCommand
      ) {
        const inlineTypes = new Set(inlineCommands.map((c) => c.type));
        const freshRemote = data.uiCommands.filter(
          (c) => c && typeof c === 'object' && typeof c.type === 'string' && !inlineTypes.has(c.type)
        );
        if (freshRemote.length > 0) {
          remoteApplied = await onExecuteAiCommand(freshRemote);
        }
      }
      const replyText = data.reply || '';
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          engineLabel: `Gemini (${data.model || 'gemini-4-hydrogen'})`,
          text: replyText,
          appliedLabels: [...inlineApplied, ...remoteApplied],
          actions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        },
      ]);
      if (voiceOutputEnabled && replyText) {
        speakPersianReply(replyText);
      }
    } catch {
      setChatError('عدم دسترسی به سرور /api/ai/copilot. اتصال سرور یا شبکه را بررسی کنید.');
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
        dueDate: '۱۴۰۴/۱۰/۳۰',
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
        credit: 0,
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
      const resp = await authFetch('/api/ai/vision-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: visionImageUrl,
          mimeType: visionMime,
          note: visionNote,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        extracted?: VisionExtracted;
      };
      if (!resp.ok || !data.ok || !data.extracted) {
        setVisionError(data.error || 'تحلیل تصویر با Gemini Vision انجام نشد.');
        return;
      }
      setVisionExtracted(data.extracted);
    } catch {
      setVisionError('ارتباط با سرویس اسکن تصویر برقرار نشد.');
    } finally {
      setVisionLoading(false);
    }
  };

  const tabs: { id: AiTab; label: string; icon: string; badge?: number }[] = [
    { id: 'chat', label: 'گفتگو', icon: 'auto_awesome' },
    { id: 'voice', label: 'دیکته صوتی', icon: 'mic' },
    { id: 'vision', label: 'اسکن فاکتور', icon: 'photo_camera' },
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
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 16, scale: 0.94 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 10, scale: 0.94 } : undefined}
        transition={BH_SPRING}
        className="hidden md:flex fixed bottom-5 end-5 z-[90] no-print items-center gap-2.5 ps-3 pe-2 py-2 rounded-full bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border border-indigo-500/25 shadow-xl shadow-indigo-950/15"
        role="region"
        aria-label="دستیار هوشمند کوچک‌شده"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2.5 text-start cursor-pointer group"
        >
          <span className="w-8 h-8 rounded-full bg-indigo-500/12 border border-indigo-500/25 flex items-center justify-center shrink-0">
            <GeminiSparkleMark className="w-4 h-4" />
          </span>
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
    );
  }

  return (
    <>
      {/* Mobile-only subtle dismiss backdrop */}
      <motion.div
        initial={motionAllowed ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        exit={motionAllowed ? { opacity: 0 } : undefined}
        transition={BH_TRANSITION_FAST}
        className="md:hidden fixed inset-0 z-[88] bg-slate-950/35 backdrop-blur-[2px] no-print"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Sleek Gemini-inspired Floating Assistant Panel with Dynamic Aurora Stage */}
      <motion.aside
        role="dialog"
        aria-modal="false"
        aria-label="دستیار هوش مصنوعی بیلیون حساب"
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        className={`bh-gemini-stage fixed z-[90] no-print flex flex-col bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/92 backdrop-blur-2xl border border-indigo-500/25 dark:border-indigo-400/25 shadow-2xl shadow-indigo-950/20 dark:shadow-slate-950/75 transition-[width,height] duration-200 ease-out
          inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] h-[min(86dvh,740px)] rounded-3xl
          md:inset-x-auto md:bottom-5 md:end-5
          ${
            isExpanded
              ? 'md:w-[min(900px,calc(100vw-2.5rem))] md:h-[min(820px,calc(100dvh-2.5rem))]'
              : 'md:w-[460px] md:h-[min(710px,calc(100dvh-2.5rem))]'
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
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-indigo-500/18 via-sky-500/18 to-teal-500/16 border border-indigo-500/30 flex items-center justify-center shrink-0 shadow-sm">
              <GeminiSparkleMark className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-[14.5px] font-bold bg-gradient-to-l from-indigo-600 via-sky-600 to-teal-600 dark:from-indigo-300 dark:via-sky-300 dark:to-teal-300 bg-clip-text text-transparent leading-tight truncate max-w-[175px] sm:max-w-[230px]">
                  {headerEngineTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEngine((prev) => (prev === 'local_slm' ? 'online_gemini' : 'local_slm'));
                    setChatError(null);
                  }}
                  title="تغییر موتور بین آفلاین بومی و Gemini 4"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-low/85 dark:bg-dark-surface-container/85 border border-indigo-500/30 hover:border-indigo-500 text-[10.5px] font-bold text-light-on-surface dark:text-dark-on-surface cursor-pointer transition-colors"
                >
                  <span>{engine === 'local_slm' ? 'آفلاین' : 'Gemini 4'}</span>
                  <Icon name="swap_horiz" className="w-[12px] h-[12px] text-indigo-500" />
                </button>
              </div>
              <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-tight mt-0.5 truncate tabular-nums">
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
            <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 border-b border-light-outline-variant/35 dark:border-dark-outline-variant/35 bg-light-surface-container-low/25 dark:bg-dark-surface-container/25 backdrop-blur-sm shrink-0 text-[11px]">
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

            {hasConversation && showSuggestions && (
              <div className="px-3.5 py-2 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 backdrop-blur-md flex flex-wrap gap-1.5 shrink-0">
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

            {/* Relative Feed + Floating Frosted Bottom Composer Stack */}
            <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Message Feed OR Authentic Gemini Centered Welcome Hero */}
            <div
              ref={chatScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-44 sm:pb-40 space-y-5 text-[13px] overscroll-contain"
            >
              {!hasConversation ? (
                <div className="min-h-full flex flex-col justify-between gap-5 py-2">
                  <div className="flex flex-col items-center text-center px-3 pt-4">
                    <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500/20 via-sky-500/20 to-teal-500/20 border border-indigo-500/30 flex items-center justify-center mb-3 shadow-md shadow-indigo-500/10">
                      <GeminiSparkleMark className="w-8 h-8" />
                    </div>
                    <span className="text-[13px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-0.5">
                      سلام!
                    </span>
                    <h3 className="text-[20px] sm:text-[22px] font-bold bg-gradient-to-l from-indigo-600 via-sky-500 to-teal-500 dark:from-indigo-300 dark:via-sky-300 dark:to-teal-300 bg-clip-text text-transparent leading-snug">
                      چطور می‌توانم کمکتان کنم؟
                    </h3>
                    <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1.5 max-w-md leading-relaxed">
                      تحلیل لحظه‌ای سود و نقدینگی، تغییر تم برنامه، دیکته صوتی فاکتور یا اسکن تصویر قبض و فاکتور
                    </p>
                  </div>

                  {/* Quick Voice & Camera Frosted Cards */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('voice')}
                      className="p-3 rounded-2xl bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/75 backdrop-blur-md border border-indigo-500/25 hover:border-indigo-500/60 flex items-center gap-2.5 text-start cursor-pointer transition-all shadow-sm"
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
                      className="p-3 rounded-2xl bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/75 backdrop-blur-md border border-sky-500/25 hover:border-sky-500/60 flex items-center gap-2.5 text-start cursor-pointer transition-all shadow-sm"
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
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                          <span>یادگیری رفتار کاربر و راهنمای هوشمند</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 text-light-on-surface dark:text-dark-on-surface border border-indigo-500/20">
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
                          className="group flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-light-surface-container-lowest/78 dark:bg-dark-surface-container/78 backdrop-blur-md border border-light-outline-variant/85 dark:border-dark-outline-variant/75 hover:border-indigo-500/65 hover:bg-light-surface-container-lowest/95 dark:hover:bg-dark-surface-container-high/90 text-start text-[12px] font-semibold text-light-on-surface dark:text-dark-on-surface cursor-pointer transition-all shadow-xs"
                        >
                          <span className="min-w-0 truncate">{sp}</span>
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
                        <div className="max-w-[88%] sm:max-w-[82%] flex flex-col gap-1.5 px-4 py-2.5 leading-relaxed bg-light-surface-container-high/90 dark:bg-dark-surface-container-high/90 backdrop-blur-md border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface rounded-[22px] rounded-es-md shadow-xs">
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
                      <span className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500/18 via-sky-500/18 to-teal-500/18 border border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                        <GeminiSparkleMark className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span className="font-semibold truncate">{msg.engineLabel || 'Gemini · دستیار هوشمند'}</span>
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
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500/20 via-sky-500/20 to-teal-500/20 border border-indigo-500/35 flex items-center justify-center shrink-0">
                    <GeminiSparkleMark className="w-4 h-4 animate-spin" />
                  </span>
                  <div className="px-3.5 py-2 rounded-2xl bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/75 backdrop-blur-md border border-indigo-500/25 text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    در حال تحلیل و نگارش پاسخ با Gemini...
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
                <div className="p-3 rounded-2xl bg-indigo-500/[0.1] backdrop-blur-md border border-indigo-500/30 space-y-2">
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

            {/* Floating Bottom Overlay: Speech Strip + Attachment + Ice Composer */}
            <div className="absolute bottom-0 inset-x-0 z-20 px-3.5 pb-3.5 pt-2 pointer-events-none bg-transparent space-y-1.5">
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
                  className="bh-ice-composer flex flex-col gap-1.5 p-2.5 rounded-[26px] bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-high/88 backdrop-blur-2xl border-[1.5px] border-indigo-500/28 dark:border-indigo-400/28 focus-within:border-indigo-500/85 focus-within:ring-2 focus-within:ring-indigo-500/20 shadow-[0_14px_38px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_16px_42px_-10px_rgba(2,6,23,0.72)] transition-all"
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
                  <GeminiSparkleMark className="w-5 h-5 animate-pulse" />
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
                visionImageUrl={visionImageUrl}
                visionNote={visionNote}
                visionLoading={visionLoading}
                visionError={visionError}
                visionExtracted={visionExtracted}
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
                  if (visionExtracted) commitVisionInvoiceRecord(visionExtracted);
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
              />
            </Suspense>
          </motion.div>
        )}
        </AnimatePresence>
      </motion.aside>
    </>
  );
};
