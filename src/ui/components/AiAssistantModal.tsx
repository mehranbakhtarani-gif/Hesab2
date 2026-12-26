import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { computeLiveTrialBalance } from '../../core/domain/accountingCore';
import {
  formatCompactRial,
  formatMoney,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  AiAppCommand,
  CATALOG_AI_MODELS,
  computePartySummaries,
  parseOfflineAiAppCommands,
  parseVoiceAccountingCommand,
  runEnterpriseAuditChecks,
  runLocalCopilotQuery,
  VoiceParsedDraft,
} from '../../core/services/enterpriseEngines';
import {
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

type AiTab = 'chat' | 'voice' | 'vision' | 'alerts' | 'simulator' | 'models';
type AiEngine = 'local_slm' | 'online_gemini';
type DictationPayMode = 'split' | 'cash' | 'bank' | 'cheque' | 'credit';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engineLabel?: string;
  appliedLabels?: string[];
  actions?: {
    type: 'navigate' | 'finalize_clean_drafts' | 'generate_debtor_reminders' | 'open_vision_scanner';
    label: string;
    module?: NavTab;
  }[];
}

interface VisionExtracted {
  documentKind: string;
  partyName: string;
  productOrDescription: string;
  dateShamsi?: string;
  quantity?: number;
  unitPriceIrr?: number;
  totalAmountIrr: number;
  summary: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-ai',
  role: 'assistant',
  engineLabel: 'دستیار یکپارچه آفلاین بیلیون حساب',
  text: 'سلام! کنترل کامل گزارش‌ها، اسناد و ظاهر برنامه در دسترس شماست. می‌توانید سوال مالی بپرسید، با صدا فرمان دهید یا دستورهایی مثل تغییر تم، واحد پول و جابجایی بین بخش‌ها را تایپ کنید.',
  actions: [
    { type: 'navigate', module: 'audit', label: 'مرکز حسابرسی' },
    { type: 'navigate', module: 'reports', label: 'گزارش‌های مالی' },
  ],
};

const STARTER_PROMPTS = [
  'چک‌آپ جامع ۱۶ بخش بیلیون حساب',
  'وضعیت موجودی انبار و کالاهای زیر نقطه سفارش',
  'تم شیشه‌ای اورا فعال کن',
  'واحد پول را تومان کن',
  'گزارش مالیات ارزش افزوده و مودیان',
  'پایگاه داده را تست و همگام‌سازی کن',
];

const VOICE_EXAMPLES = [
  'فروش 10 کارتن نخ پلی‌استر به مجتمع صنعتی کاوه فی 240 هزار تومان',
  'پیش‌فاکتور 20 عدد پنل آلومینیوم برای فولاد گستر سپاهان فی 350 هزار تومان',
  'پرداخت 28 میلیون ریال هزینه گمرک و ترخیص کانتینر از بانک ملت',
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
    'گزارش مالیات ارزش افزوده و مودیان',
    'جمع سود و زیان و تراز آزمایشی الان چقدر است؟',
    'چک‌های نزدیک سررسید را لیست کن',
    'وضعیت نقدینگی صندوق و بانک را بگو',
  ],
};

const PAYMENT_MODE_OPTIONS: { id: DictationPayMode; label: string }[] = [
  { id: 'credit', label: 'نسیه' },
  { id: 'cash', label: 'نقدی' },
  { id: 'bank', label: 'کارتخوان' },
  { id: 'cheque', label: 'چک صیادی' },
  { id: 'split', label: '۵۰/۵۰' },
];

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

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  // Conversational speech recognition + TTS state
  const [chatListening, setChatListening] = useState(false);
  const [chatInterimText, setChatInterimText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const chatRecognitionRef = useRef<{ stop: () => void } | null>(null);

  // Voice accounting state
  const [voiceText, setVoiceText] = useState('');
  const [dictationPayMode, setDictationPayMode] = useState<DictationPayMode>('credit');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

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

  // Auto-scroll chat feed to the newest message
  useEffect(() => {
    if (!open || isMinimized || activeTab !== 'chat') return;
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loadingChat, debtorReminders, open, isMinimized, activeTab]);

  // Reset minimized state when reopened
  useEffect(() => {
    if (open) {
      setIsMinimized(false);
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
          if (!listening) toggleVoiceListening();
        } else {
          if (!chatListening) toggleChatSpeechConversation();
        }
      }, 160);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, launchContext]);

  const activeStarterPrompts =
    CONTEXT_STARTER_PROMPTS[launchContext?.context ?? 'overview'] ?? STARTER_PROMPTS;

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

  const handleSendChat = async (customText?: string) => {
    const q = (customText ?? promptInput).trim();
    if (!q || loadingChat) return;
    setChatError(null);
    setShowSuggestions(false);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setPromptInput('');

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
      const resp = await fetch('/api/ai/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: q,
          financialContext: buildFinancialContext(),
          history: messages.slice(-6).map((m) => ({
            role: m.role === 'user' ? 'user' : 'model',
            text: m.text,
          })),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        model?: string;
        reply?: string;
        suggestedActions?: ChatMessage['actions'];
      };
      if (!resp.ok || !data.ok) {
        setChatError(data.error || 'خطا در ارتباط با هوش مصنوعی Gemini.');
        return;
      }
      const replyText = data.reply || '';
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          engineLabel: `Gemini (${data.model || 'gemini-4-hydrogen'})`,
          text: replyText,
          appliedLabels: inlineApplied,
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

  const toggleChatSpeechConversation = () => {
    if (chatListening && chatRecognitionRef.current) {
      chatRecognitionRef.current.stop();
      setChatListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: {
          results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
        }) => void;
        onerror: (ev?: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: {
          results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
        }) => void;
        onerror: (ev?: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onNotify(
        'مرورگر فعلی از تشخیص گفتار زنده پشتیبانی نمی‌کند؛ لطفاً از Chrome یا Edge استفاده کنید یا متن فرمان را تایپ کنید.'
      );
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

  const toggleVoiceListening = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onNotify('مرورگر فعلی از میکروفون Web Speech پشتیبانی نمی‌کند؛ متن فرمان را مستقیم بنویسید.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'fa-IR';
    rec.interimResults = true;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        parts.push(ev.results[i][0].transcript);
      }
      setVoiceText(parts.join(' '));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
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
        moadianTaxId: `A14040928${Math.floor(1000 + Math.random() * 8999)}`,
        moadianType: 'type1',
        moadianPattern: '1_sale',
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
  };

  const handleRunVisionScan = async () => {
    if (!visionImageUrl || visionLoading) return;
    setVisionLoading(true);
    setVisionError(null);
    try {
      const resp = await fetch('/api/ai/vision-scan', {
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

  const handleCommitVisionExtracted = () => {
    if (!visionExtracted) return;
    const total = Math.max(1000, Number(visionExtracted.totalAmountIrr) || 0);
    const num = `INV-OCR-${Math.floor(1000 + Math.random() * 8999)}`;
    onCreateInvoiceFromAi({
      id: `inv-ocr-${Date.now()}`,
      invoiceNumber: num,
      invoiceType: 'purchase',
      partyName: visionExtracted.partyName || 'تامین‌کننده (اسکن OCR)',
      warehouse: 'انبار مرکزی FIFO',
      date: visionExtracted.dateShamsi || getTodayShamsi(),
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
          productName: visionExtracted.productOrDescription || 'اقلام استخراج‌شده از تصویر',
          quantity: Math.max(1, Number(visionExtracted.quantity) || 1),
          unit: 'عدد',
          unitPrice: Math.max(1, Number(visionExtracted.unitPriceIrr) || total),
          discountPct: 0,
          vatPct: 0,
          lineTotal: total,
        },
      ],
    });
    onNavigateTab('invoices');
    if (window.innerWidth < 768) onClose();
  };

  const tabs: { id: AiTab; label: string; icon: string; badge?: number }[] = [
    { id: 'chat', label: 'گفتگو', icon: 'smart_toy' },
    { id: 'voice', label: 'صوت', icon: 'mic' },
    { id: 'vision', label: 'اسکن', icon: 'document_scanner' },
    { id: 'alerts', label: 'هشدار', icon: 'warning', badge: proactiveAlerts.length },
    { id: 'simulator', label: 'ریسک', icon: 'monitoring' },
    { id: 'models', label: 'مدل‌ها', icon: 'tune' },
  ];

  const hasConversation = messages.length > 1;
  const engineSubtitle =
    engine === 'local_slm'
      ? ensembleEnabled
        ? `آفلاین · ترکیب ${toPersianDigits(activeModels.length)} مدل`
        : `آفلاین · ${selectedModel?.name.split(' ')[0] ?? 'بومی'}`
      : 'آنلاین · Gemini 4';

  const cashDelta = simulatorResult.projectedCash - simulatorResult.baseCash;

  // Minimized sleek bar on desktop (lets user inspect numbers behind without closing chat)
  if (isMinimized) {
    return (
      <div
        className="hidden md:flex fixed bottom-5 end-5 z-[70] no-print items-center gap-2.5 ps-3 pe-2 py-2 rounded-2xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border border-light-outline-variant dark:border-dark-outline-variant shadow-xl shadow-slate-950/15"
        role="region"
        aria-label="دستیار هوشمند کوچک‌شده"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2.5 text-start cursor-pointer group"
        >
          <span className="w-8 h-8 rounded-xl bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 border border-emerald-600/20 flex items-center justify-center shrink-0">
            <Icon name="auto_awesome" className="w-[17px] h-[17px]" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight">
              دستیار هوشمند
            </div>
            <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {engineSubtitle}
            </div>
          </div>
          <span className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant group-hover:bg-light-surface-container-low dark:group-hover:bg-dark-surface-container ms-1">
            <Icon name="expand_less" className="w-[16px] h-[16px]" />
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن دستیار هوشمند"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface cursor-pointer"
        >
          <Icon name="close" className="w-[15px] h-[15px]" />
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Mobile-only subtle dismiss backdrop (desktop stays 100% interactive & unblocked) */}
      <div
        className="md:hidden fixed inset-0 z-[69] bg-slate-950/35 backdrop-blur-[2px] no-print"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Floating Docked Panel (Desktop) / Elevated Floating Sheet (Mobile) */}
      <aside
        role="dialog"
        aria-modal="false"
        aria-label="دستیار هوش مصنوعی بیلیون حساب"
        className={`justify-end fixed z-[70] no-print flex flex-col overflow-hidden bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl shadow-slate-950/20 dark:shadow-slate-950/60 transition-[width,height,transform,opacity] duration-200 ease-out
          inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] h-[min(84dvh,700px)] rounded-2xl
          md:inset-x-auto md:bottom-5 md:end-5
          ${
            isExpanded
              ? 'md:w-[min(860px,calc(100vw-2.5rem))] md:h-[min(780px,calc(100dvh-2.5rem))]'
              : 'md:w-[430px] md:h-[min(670px,calc(100dvh-2.5rem))]'
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab affordance */}
        <div className="md:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant" />
        </div>

        {/* Clean Single-Row Header */}
        <header className="px-3.5 pt-2.5 md:pt-3 pb-2.5 flex items-center justify-between gap-2 border-b border-light-outline-variant/70 dark:border-dark-outline-variant/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 border border-emerald-600/20 flex items-center justify-center shrink-0">
              <Icon name="auto_awesome" className="w-[18px] h-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight truncate">
                دستیار هوشمند
              </h2>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-tight mt-0.5 truncate tabular-nums">
                {engineSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {activeTab === 'chat' && hasConversation && (
              <button
                type="button"
                onClick={handleResetChat}
                title="شروع گفتگوی جدید"
                aria-label="شروع گفتگوی جدید"
                className="w-9 h-9 md:w-8 md:h-8 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer transition-colors"
              >
                <Icon name="refresh" className="w-[16px] h-[16px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="کوچک‌کردن پنجره"
              aria-label="کوچک‌کردن پنجره"
              className="hidden md:flex w-8 h-8 rounded-lg items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer transition-colors"
            >
              <Icon name="expand_more" className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              title={isExpanded ? 'حالت پنجره فشرده' : 'بزرگ‌نمایی پنجره'}
              aria-label={isExpanded ? 'حالت پنجره فشرده' : 'بزرگ‌نمایی پنجره'}
              className="hidden md:flex w-8 h-8 rounded-lg items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer transition-colors"
            >
              <Icon
                name={isExpanded ? 'close_fullscreen' : 'open_in_full'}
                className="w-[15px] h-[15px]"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="بستن دستیار هوشمند"
              aria-label="بستن دستیار هوشمند"
              className="w-9 h-9 md:w-8 md:h-8 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer transition-colors"
            >
              <Icon name="close" className="w-[17px] h-[17px]" />
            </button>
          </div>
        </header>

        {/* Compact 6-Tab Segmented Navigation (Zero wrapping or clipping) */}
        <nav
          aria-label="ابزارهای دستیار هوشمند"
          className="px-2.5 py-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 shrink-0"
        >
          <div className="grid grid-cols-6 gap-1 p-1 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            {tabs.map((tb) => {
              const active = activeTab === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  className={`relative flex items-center justify-center rounded-lg px-1 py-1.5 min-h-[42px] md:min-h-[38px] cursor-pointer transition-all ${
                    isExpanded ? 'flex-row gap-1.5 text-[12px]' : 'flex-col gap-0.5 text-[10.5px]'
                  } ${
                    active
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-emerald-700 dark:text-emerald-400 font-bold shadow-sm border border-light-outline-variant/80 dark:border-dark-outline-variant/80'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface font-medium border border-transparent'
                  }`}
                >
                  <Icon name={tb.icon} className="w-[15px] h-[15px] shrink-0" />
                  <span className="leading-none truncate">{tb.label}</span>
                  {typeof tb.badge === 'number' && tb.badge > 0 && (
                    <span
                      className={`tabular-nums leading-none font-bold ${
                        isExpanded
                          ? 'px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]'
                          : 'absolute top-1 end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-white text-[9.5px] flex items-center justify-center'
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

        {/* TAB 1: Chat Copilot (Full-Height Flex Layout with Sticky Composer) */}
        {activeTab === 'chat' && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Slim Utility Strip: Engine Switch + TTS + Quick Suggestions */}
            <div className="px-3.5 py-2 flex items-center justify-between gap-2 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 bg-light-surface-container-low/35 dark:bg-dark-surface-container/35 shrink-0 text-[11.5px]">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/80">
                <button
                  type="button"
                  onClick={() => {
                    setEngine('local_slm');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    engine === 'local_slm'
                      ? 'bg-emerald-600 text-white'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  آفلاین
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEngine('online_gemini');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    engine === 'online_gemini'
                      ? 'bg-emerald-600 text-white'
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 text-white cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-[2px] bg-white" aria-hidden="true" />
                    <span>توقف</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleVoiceOutput(!voiceOutputEnabled)}
                  title="پخش صوتی پاسخ دستیار هوشمند"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                    voiceOutputEnabled
                      ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border-emerald-600/30'
                      : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <Icon
                    name={voiceOutputEnabled ? 'volume_up' : 'volume_off'}
                    className="w-[14px] h-[14px]"
                  />
                  <span>صدا</span>
                </button>
                {hasConversation && (
                  <button
                    type="button"
                    onClick={() => setShowSuggestions((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                      showSuggestions
                        ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border-emerald-600/30'
                        : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    <span>پیشنهادها</span>
                  </button>
                )}
              </div>
            </div>

            {/* Optional Collapsible Starter Prompts after chat starts */}
            {hasConversation && showSuggestions && (
              <div className="px-3.5 py-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 flex flex-wrap gap-1.5 shrink-0">
                {activeStarterPrompts.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => void handleSendChat(sp)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-emerald-600 text-[11px] font-medium text-start cursor-pointer transition-colors"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            )}

            {/* Scrollable Message Stream */}
            <div
              ref={chatScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3 text-[12.5px] overscroll-contain"
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[88%] flex flex-col gap-1.5 px-3.5 py-2.5 leading-relaxed ${
                        isUser
                          ? 'bg-emerald-600 text-white rounded-2xl rounded-es-md shadow-xs'
                          : 'bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/75 dark:border-dark-outline-variant/75 text-light-on-surface dark:text-dark-on-surface rounded-2xl rounded-ee-md'
                      }`}
                    >
                      {!isUser && (
                        <div className="flex items-center justify-between gap-3 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span className="font-semibold truncate">
                            {msg.engineLabel || 'دستیار هوشمند'}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                copyText(msg.id, msg.text, 'پاسخ دستیار در حافظه کپی شد.')
                              }
                              title="کپی متن پاسخ"
                              aria-label="کپی متن پاسخ"
                              className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-light-surface-container-lowest dark:hover:bg-dark-surface-container-low hover:text-light-on-surface cursor-pointer transition-colors"
                            >
                              <Icon
                                name={copiedId === msg.id ? 'check' : 'content_copy'}
                                className={`w-[12.5px] h-[12.5px] ${
                                  copiedId === msg.id ? 'text-emerald-600' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => speakPersianReply(msg.text)}
                              title="خواندن صوتی"
                              aria-label="خواندن صوتی"
                              className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-light-surface-container-lowest dark:hover:bg-dark-surface-container-low hover:text-light-on-surface cursor-pointer transition-colors"
                            >
                              <Icon name="volume_up" className="w-[13px] h-[13px]" />
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="whitespace-pre-line tabular-nums">{msg.text}</div>

                      {msg.appliedLabels && msg.appliedLabels.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {msg.appliedLabels.map((lbl, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 border border-emerald-600/25 text-[11px] font-semibold"
                            >
                              <Icon name="task_alt" className="w-[12.5px] h-[12.5px]" />
                              {lbl}
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.actions && msg.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5">
                          {msg.actions.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleRunChatAction(act)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-emerald-600/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-600 hover:text-white hover:border-emerald-600 cursor-pointer transition-colors"
                            >
                              <span>{act.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Clean Starter Prompts shown right inside the empty canvas */}
              {!hasConversation && (
                <div className="pt-1 space-y-2">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    پیشنهادهای سریع
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      isExpanded ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {activeStarterPrompts.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => void handleSendChat(sp)}
                        className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 hover:border-emerald-600/60 hover:bg-emerald-600/5 text-start text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface cursor-pointer transition-colors"
                      >
                        <span className="min-w-0 truncate">{sp}</span>
                        <Icon
                          name="chevron_left"
                          className="w-[15px] h-[15px] text-light-on-surface-variant group-hover:text-emerald-600 shrink-0"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {loadingChat && (
                <div className="flex items-end">
                  <div className="px-3.5 py-2.5 rounded-2xl rounded-ee-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px] text-light-on-surface-variant flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                    <span>در حال تحلیل داده‌های مالی با Gemini...</span>
                  </div>
                </div>
              )}

              {chatError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex flex-col gap-2 text-[12px]">
                  <span>{chatError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('local_slm');
                      setChatError(null);
                    }}
                    className="self-start px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    ادامه با موتور آفلاین
                  </button>
                </div>
              )}

              {debtorReminders.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-600/8 border border-emerald-600/25 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300">
                      متن یادآوری بدهکاران
                    </span>
                    <button
                      type="button"
                      onClick={() => setDebtorReminders([])}
                      className="text-[11px] text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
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
                          className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[11.5px] leading-relaxed"
                        >
                          <span className="min-w-0 tabular-nums">{txt}</span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(rId, txt, 'متن یادآوری در حافظه کپی شد.')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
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

            {/* Active Speech Recognition Strip */}
            {chatListening && (
              <div className="mx-3.5 mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11.5px] shrink-0">
                <span className="flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300 min-w-0 truncate">
                  <Icon name="mic" className="w-[15px] h-[15px] shrink-0" />
                  <span className="truncate">
                    {chatInterimText ? `«${chatInterimText}»` : 'در حال شنیدن صدای فارسی شما...'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={toggleChatSpeechConversation}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  ارسال
                </button>
              </div>
            )}

            {/* Sticky Unified Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="px-3 pb-3 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 shrink-0"
            >
              <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20 transition-shadow">
                <button
                  type="button"
                  onClick={toggleChatSpeechConversation}
                  aria-label={chatListening ? 'توقف تشخیص گفتار' : 'گفتگوی صوتی فارسی'}
                  title={chatListening ? 'توقف ضبط صدا' : 'صحبت با دستیار هوشمند'}
                  className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    chatListening
                      ? 'bg-rose-600 text-white'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-lowest dark:hover:bg-dark-surface-container-low hover:text-emerald-600'
                  }`}
                >
                  {chatListening ? (
                    <span className="w-3 h-3 rounded-[2px] bg-white" aria-hidden="true" />
                  ) : (
                    <Icon name="mic" className="w-[18px] h-[18px]" />
                  )}
                </button>

                <input
                  ref={chatInputRef}
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="سوال مالی یا فرمان (مثلاً تم تیره، گزارش مودیان)..."
                  className="flex-1 min-w-0 bg-transparent px-1.5 py-2 text-[13px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/75 dark:placeholder:text-dark-on-surface-variant/75 outline-none"
                />

                <button
                  type="submit"
                  disabled={loadingChat || !promptInput.trim()}
                  aria-label="ارسال پیام"
                  title="ارسال پیام"
                  className="w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors active:scale-95"
                >
                  <Icon name="send" className="w-[17px] h-[17px] rtl:rotate-180" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* OTHER TABS: Scrollable Body */}
        {activeTab !== 'chat' && (
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3 text-[12px] overscroll-contain">
            {/* TAB 2: Voice Accounting */}
            {activeTab === 'voice' && (
              <>
                <div className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-3">
                  <div>
                    <h3 className="text-[13.5px] font-bold">دیکته صوتی فاکتور و سند</h3>
                    <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 leading-relaxed">
                      مقدار، نام کالا، طرف‌حساب و فی واحد را به زبان طبیعی بیان یا تایپ کنید.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleVoiceListening}
                    className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-white cursor-pointer transition-colors active:scale-[0.98] ${
                      listening ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {listening ? (
                      <span className="w-3 h-3 rounded-[2px] bg-white" aria-hidden="true" />
                    ) : (
                      <Icon name="mic" className="w-[18px] h-[18px]" />
                    )}
                    <span>{listening ? 'توقف ضبط صدا' : 'شروع ضبط صوتی فارسی'}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    نحوه تسویه
                  </div>
                  <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70">
                    {PAYMENT_MODE_OPTIONS.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setDictationPayMode(pm.id)}
                        className={`min-h-[36px] px-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                          dictationPayMode === pm.id
                            ? 'bg-emerald-600 text-white'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={voiceText}
                  onChange={(e) => setVoiceText(e.target.value)}
                  placeholder="متن فرمان حسابداری را اینجا بنویسید یا ضبط کنید..."
                  className="w-full p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant dark:border-dark-outline-variant focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none text-[13px] leading-relaxed"
                />

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    نمونه‌های آماده
                  </div>
                  <div className="space-y-1.5">
                    {VOICE_EXAMPLES.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => setVoiceText(ex)}
                        className="w-full text-start px-3 py-2 rounded-xl bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 hover:border-emerald-600/60 text-[11.5px] leading-relaxed cursor-pointer transition-colors"
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                {parsedVoiceDraft && (
                  <div className="p-3.5 rounded-xl bg-emerald-600/8 border border-emerald-600/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {parsedVoiceDraft.kind === 'invoice' ? 'پیش‌نویس فاکتور فروش' : 'پیش‌نویس سند حسابداری'}
                      </span>
                      <span className="font-bold tabular-nums sensitive-money">
                        {formatMoney(parsedVoiceDraft.totalIrr, currencyUnit)}
                      </span>
                    </div>
                    <p className="text-[12px] leading-relaxed">{parsedVoiceDraft.summary}</p>
                    <button
                      type="button"
                      onClick={handleCommitVoiceDraft}
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer active:scale-[0.98]"
                    >
                      ثبت پیش‌نویس در سامانه
                    </button>
                  </div>
                )}
              </>
            )}

            {/* TAB 3: Vision Receipt OCR */}
            {activeTab === 'vision' && (
              <>
                <label className="block p-5 rounded-xl border-2 border-dashed border-light-outline-variant dark:border-dark-outline-variant hover:border-emerald-600/70 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 text-center cursor-pointer transition-colors">
                  <div className="w-11 h-11 rounded-xl bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 border border-emerald-600/20 flex items-center justify-center mx-auto mb-2.5">
                    <Icon name="upload_file" className="w-[22px] h-[22px]" />
                  </div>
                  <div className="text-[13px] font-bold">بارگذاری تصویر فاکتور یا قبض</div>
                  <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    استخراج خودکار طرف‌حساب، اقلام و مبلغ کل با Gemini Vision
                  </p>
                  <input type="file" accept="image/*" className="hidden" onChange={handleVisionUpload} />
                </label>

                {visionImageUrl && (
                  <div className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 space-y-2.5">
                    <div className="relative">
                      <img
                        src={visionImageUrl}
                        alt="تصویر بارگذاری‌شده"
                        className="w-full max-h-48 object-contain rounded-lg bg-slate-950/10"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setVisionImageUrl('');
                          setVisionExtracted(null);
                          setVisionError(null);
                        }}
                        aria-label="حذف تصویر"
                        className="absolute top-2 end-2 w-8 h-8 rounded-lg bg-slate-950/70 text-white flex items-center justify-center cursor-pointer hover:bg-slate-950"
                      >
                        <Icon name="close" className="w-[15px] h-[15px]" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={visionNote}
                      onChange={(e) => setVisionNote(e.target.value)}
                      placeholder="توضیح تکمیلی برای دقت بیشتر (اختیاری)..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant focus:border-emerald-600 outline-none text-[12.5px]"
                    />
                    <button
                      type="button"
                      disabled={visionLoading}
                      onClick={handleRunVisionScan}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                    >
                      {visionLoading ? 'در حال تحلیل تصویر...' : 'استخراج اطلاعات فاکتور'}
                    </button>
                  </div>
                )}

                {visionError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
                    {visionError}
                  </div>
                )}

                {visionExtracted && (
                  <div className="p-3.5 rounded-xl bg-emerald-600/8 border border-emerald-600/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300 truncate">
                        {visionExtracted.partyName}
                      </span>
                      <span className="font-bold tabular-nums sensitive-money shrink-0">
                        {formatMoney(visionExtracted.totalAmountIrr || 0, currencyUnit)}
                      </span>
                    </div>
                    <p className="text-[12px] leading-relaxed">
                      {visionExtracted.productOrDescription}
                    </p>
                    <button
                      type="button"
                      onClick={handleCommitVisionExtracted}
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer active:scale-[0.98]"
                    >
                      ثبت فاکتور از خروجی اسکن
                    </button>
                  </div>
                )}
              </>
            )}

            {/* TAB 4: Proactive Financial Alerts */}
            {activeTab === 'alerts' && (
              <>
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80">
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold">پایش ریسک و هشدارها</div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {toPersianDigits(proactiveAlerts.length)} مورد نیازمند بررسی
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenTimeMachine();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-emerald-600 text-[11.5px] font-semibold shrink-0 cursor-pointer"
                  >
                    <Icon name="history" className="w-[15px] h-[15px]" />
                    <span>ماشین زمان</span>
                  </button>
                </div>

                {proactiveAlerts.length === 0 ? (
                  <div className="p-6 rounded-xl border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-center space-y-1.5">
                    <Icon name="task_alt" className="w-[26px] h-[26px] text-emerald-600 mx-auto" />
                    <div className="font-bold text-[13px]">همه بخش‌ها سالم هستند</div>
                    <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      در حال حاضر هشدار فعالی برای چک، موجودی یا اسناد باز ثبت نشده است.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {proactiveAlerts.map((al) => {
                      const isError = al.status === 'error';
                      return (
                        <div
                          key={al.id}
                          className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                    isError
                                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {isError ? 'بحرانی' : 'هشدار'}
                                </span>
                                <span className="font-bold text-[12.5px] truncate">{al.title}</span>
                              </div>
                              <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 leading-relaxed">
                                {al.details}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onNavigateTab(al.targetTab);
                              if (window.innerWidth < 768) onClose();
                            }}
                            className="self-end min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            رسیدگی فوری
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* TAB 5: What-If Cashflow Simulator */}
            {activeTab === 'simulator' && (
              <>
                <div className="p-3.5 rounded-xl bg-emerald-600/8 border border-emerald-600/25 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      نقدینگی پیش‌بینی‌شده
                    </span>
                    <span
                      className={`text-[11px] font-bold tabular-nums ${
                        cashDelta >= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {cashDelta >= 0 ? 'افزایش ' : 'کاهش '}
                      {formatCompactRial(Math.abs(cashDelta), currencyUnit)}
                    </span>
                  </div>
                  <div className="text-[22px] font-bold tabular-nums sensitive-money text-light-on-surface dark:text-dark-on-surface">
                    {formatCompactRial(simulatorResult.projectedCash, currencyUnit)}
                  </div>
                  <div className="pt-2 border-t border-emerald-600/20 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      فعلی: {formatCompactRial(simulatorResult.baseCash, currencyUnit)}
                    </span>
                    <span
                      className={`font-bold ${
                        simulatorResult.riskTone === 'error'
                          ? 'text-rose-600 dark:text-rose-400'
                          : simulatorResult.riskTone === 'warning'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {simulatorResult.riskLevel}
                    </span>
                  </div>
                </div>

                <div className={`grid gap-2.5 ${isExpanded ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1'}`}>
                  <label className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
                    <div className="flex justify-between font-semibold">
                      <span>شوک نرخ ارز</span>
                      <span dir="ltr" className="tabular-nums font-bold">
                        {fxShockPct >= 0 ? `+${fxShockPct}%` : `${fxShockPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={45}
                      value={fxShockPct}
                      onChange={(e) => setFxShockPct(Number(e.target.value))}
                      className="accent-emerald-600"
                    />
                    <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                      اثر: {formatCompactRial(simulatorResult.fxEffect, currencyUnit)}
                    </span>
                  </label>

                  <label className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
                    <div className="flex justify-between font-semibold">
                      <span>رشد / افت فروش</span>
                      <span dir="ltr" className="tabular-nums font-bold">
                        {salesDeltaPct >= 0 ? `+${salesDeltaPct}%` : `${salesDeltaPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={60}
                      value={salesDeltaPct}
                      onChange={(e) => setSalesDeltaPct(Number(e.target.value))}
                      className="accent-emerald-600"
                    />
                    <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                      اثر: {formatCompactRial(simulatorResult.salesEffect, currencyUnit)}
                    </span>
                  </label>

                  <label className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
                    <div className="flex justify-between font-semibold">
                      <span>تاخیر وصول مطالبات</span>
                      <span className="tabular-nums font-bold">{toPersianDigits(arDelayDays)} روز</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={arDelayDays}
                      onChange={(e) => setArDelayDays(Number(e.target.value))}
                      className="accent-emerald-600"
                    />
                    <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                      فشار نقدینگی: {formatCompactRial(simulatorResult.delayPenalty, currencyUnit)}
                    </span>
                  </label>
                </div>
              </>
            )}

            {/* TAB 6: Multi-Model AI Manager */}
            {activeTab === 'models' && (
              <>
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold">ترکیب چندمدلی (Ensemble)</div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                      وزن‌دهی همزمان مدل‌های بومی برای دقت بالاتر
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={ensembleEnabled}
                    onChange={(e) => onToggleEnsemble(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 shrink-0 cursor-pointer"
                  />
                </label>

                <div className={`grid gap-2.5 ${isExpanded ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                  {models.map((m) => {
                    const isSelected = m.id === selectedModelId;
                    return (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border flex flex-col gap-2.5 ${
                          isSelected
                            ? 'bg-emerald-600/8 border-emerald-600/50'
                            : 'bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border-light-outline-variant/80 dark:border-dark-outline-variant/80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[13px] truncate">{m.name}</div>
                            <div className="text-[11px] font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {m.provider} · {m.size} · {m.version}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            aria-label={`فعال‌سازی ${m.name}`}
                            checked={m.enabled}
                            onChange={() => onToggleModel(m.id)}
                            className="w-4 h-4 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
                          />
                        </div>

                        <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                          {m.description}
                        </p>

                        <div className="flex items-center justify-between text-[11px] tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span>دقت: {toPersianDigits(m.accuracyScore)}٪</span>
                          <span>تاخیر: {toPersianDigits(m.latencyMs)}ms</span>
                        </div>

                        <label className="flex flex-col gap-1 text-[11px]">
                          <div className="flex justify-between">
                            <span>وزن در Ensemble</span>
                            <span className="font-mono font-bold tabular-nums">
                              {toPersianDigits(m.weight)}٪
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={80}
                            value={m.weight}
                            onChange={(e) => onUpdateModelWeight(m.id, Number(e.target.value))}
                            className="accent-emerald-600"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => onSelectModel(m.id)}
                          className={`min-h-[36px] py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-emerald-600'
                          }`}
                        >
                          {isSelected ? 'مدل اصلی فعال' : 'انتخاب به عنوان مدل اصلی'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 space-y-2">
                  <div className="text-[12px] font-bold">افزودن از کاتالوگ مدل‌های بومی</div>
                  {CATALOG_AI_MODELS.every((cm) => models.some((m) => m.id === cm.id)) ? (
                    <div className="text-[11.5px] text-emerald-700 dark:text-emerald-300 font-medium">
                      تمامی مدل‌های کاتالوگ نصب شده‌اند.
                    </div>
                  ) : (
                    <div className={`grid gap-2 ${isExpanded ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                      {CATALOG_AI_MODELS.filter((cm) => !models.some((m) => m.id === cm.id)).map(
                        (cm) => (
                          <div
                            key={cm.id}
                            className="p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="font-bold text-[12.5px]">{cm.name}</div>
                              <div className="text-[11px] font-mono text-light-on-surface-variant tabular-nums">
                                {cm.provider} · {cm.size} · دقت {toPersianDigits(cm.accuracyScore)}٪
                              </div>
                              <p className="text-[11px] text-light-on-surface-variant mt-1 leading-relaxed">
                                {cm.description}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onInstallModel({
                                  ...cm,
                                  enabled: true,
                                  weight: 25,
                                })
                              }
                              className="min-h-[36px] py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              نصب و فعال‌سازی
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </aside>
    </>
  );
};
