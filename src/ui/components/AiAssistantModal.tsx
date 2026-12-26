import { Icon } from './Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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

type AiTab = 'chat' | 'models' | 'alerts' | 'voice' | 'vision' | 'simulator';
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
  const [promptInput, setPromptInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-ai',
      role: 'assistant',
      engineLabel: 'دستیار یکپارچه آفلاین بیلیون حساب',
      text: 'سلام! من کنترل کامل کل برنامه را در اختیار دارم. با تایپ یا دکمه میکروفون می‌توانید علاوه بر تحلیل اسناد، انبار و مالیات، ظاهر برنامه (تم روشن/شب/اورا، رنگ، فونت، منوی بالا یا کناری، حالت محرمانه، واحد پول)، جابجایی بین صفحات، همگام‌سازی ابری یا ثبت فاکتور و سند را با فرمان فارسی انجام دهید.',
      actions: [
        { type: 'navigate', module: 'audit', label: 'باز کردن مرکز حسابرسی' },
        { type: 'navigate', module: 'reports', label: 'گزارش‌های ۱۴گانه مالی' },
      ],
    },
  ]);
  const [debtorReminders, setDebtorReminders] = useState<string[]>([]);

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
    return {
      baseCash,
      projectedCash,
      salesEffect,
      fxEffect,
      delayPenalty,
      riskLevel,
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
      const cleaned = text.replace(/[*•📊📦🏛️💳🏦✅✦]/g, '').replace(/\n+/g, '، ');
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
      onNotify('مرورگر فعلی از تشخیص گفتار زنده پشتیبانی نمی‌کند؛ لطفاً از Chrome یا Edge استفاده کنید یا متن فرمان را تایپ کنید.');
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

  const handleRunChatAction = (
    action: NonNullable<ChatMessage['actions']>[number]
  ) => {
    if (action.type === 'navigate' && action.module) {
      const mappedTab: NavTab =
        (action.module as string) === 'treasury'
          ? 'assets'
          : (action.module as string) === 'dashboard'
          ? 'overview'
          : action.module;
      onNavigateTab(mappedTab);
      onClose();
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
      onClose();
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
      onClose();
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
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="دستیار هوش مصنوعی بیلیون حساب"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl bh-dialog-shell"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header + Tabs */}
        <div className="bh-dialog-header p-3.5 sm:px-5 sm:pt-4 pb-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 text-white flex items-center justify-center shadow shrink-0">
              <Icon name="auto_awesome" className="w-[22px] h-[22px]" />
            </span>
            <div className="min-w-0">
              <h2 className="font-title text-[15px] sm:text-[16px] font-bold">
                دستیار هوش مصنوعی بیلیون حساب (AI Copilot + Voice + OCR)
              </h2>
              <p className="text-[11px] sm:text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                تحلیل لحظه‌ای دفاتر، ثبت صوتی سند و فاکتور، اسکن تصویری فیش با Gemini و شبیه‌ساز ریسک نقدینگی
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن دستیار هوشمند"
            className="w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-center cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* 6 AI Tabs + Engine / Voice Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="w-full md:w-auto flex items-center gap-1 overflow-x-auto md:flex-wrap p-1 rounded-2xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 no-scrollbar">
            {[
              { id: 'chat' as const, label: 'دستیار گفتگو (Copilot)', icon: 'smart_toy' },
              { id: 'models' as const, label: `مدل‌های بومی (${toPersianDigits(models.length)})`, icon: 'model_training' },
              { id: 'alerts' as const, label: `هشدارهای پیش‌نگر (${toPersianDigits(proactiveAlerts.length)})`, icon: 'warning' },
              { id: 'voice' as const, label: 'ثبت صوتی و دیکته', icon: 'mic' },
              { id: 'vision' as const, label: 'اسکنر فاکتور (OCR)', icon: 'document_scanner' },
              { id: 'simulator' as const, label: 'شبیه‌ساز ریسک (What-If)', icon: 'monitoring' },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setActiveTab(tb.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === tb.id
                    ? 'bg-gradient-to-l from-indigo-600 to-cyan-600 text-white shadow-sm'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name={tb.icon} className="w-[15px] h-[15px]" />
                <span>{tb.label}</span>
              </button>
            ))}
          </div>

          {activeTab === 'chat' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {isSpeaking && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-600 text-white cursor-pointer"
                >
                  <Icon name="stop_circle" className="w-[14px] h-[14px]" />
                  <span>توقف صدا</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleVoiceOutput(!voiceOutputEnabled)}
                title="پخش صوتی پاسخ دستیار هوشمند (TTS)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                  voiceOutputEnabled
                    ? 'bg-cyan-600 text-white border-cyan-600'
                    : 'bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 border-light-outline-variant'
                }`}
              >
                <Icon name={voiceOutputEnabled ? 'volume_up' : 'volume_off'} className="w-[14px] h-[14px]" />
                <span>{voiceOutputEnabled ? 'پاسخ صوتی فعال' : 'خروجی صوتی'}</span>
              </button>
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setEngine('local_slm');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                    engine === 'local_slm'
                      ? 'bg-emerald-600 text-white'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  آفلاین ({ensembleEnabled ? 'Ensemble' : selectedModel?.name.split(' ')[0] ?? 'Local'})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEngine('online_gemini');
                    setChatError(null);
                  }}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                    engine === 'online_gemini'
                      ? 'bg-indigo-600 text-white'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  آنلاین (Gemini 4)
                </button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Independent Scrollable Tab Body */}
        <div className="bh-dialog-body p-4 sm:p-5 flex flex-col gap-3.5">

        {/* TAB 1: Chat Copilot */}
        {activeTab === 'chat' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap gap-1.5">
              {activeStarterPrompts.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => handleSendChat(sp)}
                  className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-indigo-500 text-[11px] font-medium cursor-pointer"
                >
                  ✦ {sp}
                </button>
              ))}
            </div>

            {chatError && (
              <div className="p-3 rounded-xl bg-light-error-container text-light-on-error-container flex flex-wrap items-center justify-between gap-2">
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEngine('local_slm');
                    setChatError(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  تغییر به موتور آفلاین (Local-SLM)
                </button>
              </div>
            )}

            <div className="min-h-[220px] max-h-[300px] overflow-y-auto space-y-2.5 p-3 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 p-3 rounded-xl ${
                    msg.role === 'user'
                      ? 'bg-indigo-600/12 dark:bg-indigo-950/45 border border-indigo-500/25 ms-3 sm:ms-6'
                      : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 border border-light-outline-variant me-3 sm:me-6'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant">
                    <span className="font-bold">
                      {msg.role === 'user' ? 'شما' : msg.engineLabel || 'دستیار هوشمند'}
                    </span>
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => speakPersianReply(msg.text)}
                        title="خواندن صوتی این پاسخ"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 hover:text-light-primary text-[10.5px] cursor-pointer"
                      >
                        <Icon name="volume_up" className="w-[13px] h-[13px]" />
                        <span>بشنو</span>
                      </button>
                    )}
                  </div>
                  <div className="whitespace-pre-line leading-relaxed">{msg.text}</div>
                  {msg.appliedLabels && msg.appliedLabels.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {msg.appliedLabels.map((lbl, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10.5px] font-semibold"
                        >
                          <Icon name="check_circle" className="w-[12px] h-[12px]" />
                          {lbl}
                        </span>
                      ))}
                    </div>
                  )}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.actions.map((act, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleRunChatAction(act)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 cursor-pointer"
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {loadingChat && (
                <div className="p-3 rounded-xl bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 border border-light-outline-variant text-indigo-600 font-semibold">
                  در حال تحلیل داده‌های مالی با Gemini...
                </div>
              )}
            </div>

            {chatListening && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-[11.5px]">
                <span className="inline-flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                  <span>در حال شنیدن صدای فارسی شما (fa-IR)... {chatInterimText ? `«${chatInterimText}»` : 'صحبت کنید'}</span>
                </span>
                <button
                  type="button"
                  onClick={toggleChatSpeechConversation}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  پایان و اجرا
                </button>
              </div>
            )}

            {debtorReminders.length > 0 && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    متن پیامک / واتساپ یادآوری بدهکاران
                  </span>
                  <button
                    type="button"
                    onClick={() => setDebtorReminders([])}
                    className="text-[11px] underline cursor-pointer"
                  >
                    بستن
                  </button>
                </div>
                {debtorReminders.map((txt, idx) => (
                  <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2 rounded-lg bg-white/75 dark:bg-dark-surface-container/75 text-[11px]">
                    <span>{txt}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(txt);
                        onNotify('متن یادآوری در حافظه کپی شد.');
                      }}
                      className="px-2 py-1 rounded bg-emerald-600 text-white shrink-0 cursor-pointer"
                    >
                      کپی
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="flex flex-wrap sm:flex-nowrap gap-2 items-center"
            >
              <button
                type="button"
                onClick={toggleChatSpeechConversation}
                aria-label={chatListening ? 'توقف تشخیص گفتار' : 'گفتگوی صوتی فارسی'}
                title={chatListening ? 'توقف ضبط صدا' : 'صحبت با دستیار هوشمند (تشخیص گفتار fa-IR)'}
                className={`min-h-[44px] min-w-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-1.5 font-semibold text-white cursor-pointer shrink-0 transition-all ${
                  chatListening
                    ? 'bg-rose-600 animate-pulse shadow-lg shadow-rose-600/30'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Icon name={chatListening ? 'stop_circle' : 'mic'} className="w-[18px] h-[18px]" />
                <span className="hidden sm:inline text-[12px]">{chatListening ? 'در حال گوش دادن...' : 'میکروفون'}</span>
              </button>
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="بگویید یا بنویسید: مثلاً «تم تیره کن»، «واحد پول تومان»، «برو به گزارشات» یا سوال مالی..."
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant"
              />
              <button
                type="submit"
                disabled={loadingChat}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50 cursor-pointer shrink-0"
              >
                ارسال
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: Multi-Model AI Manager & Ensemble Hub */}
        {activeTab === 'models' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div>
                <div className="font-bold">حالت ترکیبی چندمدلی (Multi-Model Ensemble Weighting)</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  ترکیب وزن‌دار مدل‌های بومی Ollama / LM Studio / LocalAI برای بالاترین دقت در طبقه‌بندی اسناد
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-600/15 border border-indigo-500/30 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={ensembleEnabled}
                  onChange={(e) => onToggleEnsemble(e.target.checked)}
                />
                <span>{ensembleEnabled ? 'Ensemble فعال' : 'فقط مدل انتخاب‌شده'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {models.map((m) => {
                const isSelected = m.id === selectedModelId;
                return (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border flex flex-col gap-2 ${
                      isSelected
                        ? 'bg-indigo-600/10 border-indigo-500'
                        : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border-light-outline-variant'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-[12.5px]">{m.name}</div>
                        <div className="text-[11px] font-mono text-light-on-surface-variant">
                          {m.provider} · {m.size} · {m.version}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        aria-label={`فعال‌سازی ${m.name}`}
                        checked={m.enabled}
                        onChange={() => onToggleModel(m.id)}
                      />
                    </div>
                    <p className="text-[11px] text-light-on-surface-variant">{m.description}</p>
                    <div className="flex justify-between text-[11px]">
                      <span>دقت: {toPersianDigits(m.accuracyScore)}٪</span>
                      <span>تاخیر: {toPersianDigits(m.latencyMs)}ms</span>
                    </div>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <div className="flex justify-between">
                        <span>وزن در Ensemble:</span>
                        <span className="font-mono font-bold">{toPersianDigits(m.weight)}٪</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={80}
                        value={m.weight}
                        onChange={(e) => onUpdateModelWeight(m.id, Number(e.target.value))}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onSelectModel(m.id)}
                      className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant'
                      }`}
                    >
                      {isSelected ? 'مدل اصلی فعال ✓' : 'انتخاب به عنوان مدل اصلی'}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Catalog for installing extra models */}
            <div className="p-3 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant space-y-2">
              <div className="font-bold">کاتالوگ افزودن مدل‌های تخصصی جدید (Local SLM Catalog)</div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                {CATALOG_AI_MODELS.filter((cm) => !models.some((m) => m.id === cm.id)).map((cm) => (
                  <div
                    key={cm.id}
                    className="p-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold">{cm.name}</div>
                      <div className="text-[11px] font-mono text-light-on-surface-variant">
                        {cm.provider} · {cm.size} · دقت {toPersianDigits(cm.accuracyScore)}٪
                      </div>
                      <p className="text-[11px] text-light-on-surface-variant mt-1">{cm.description}</p>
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
                      className="py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      + نصب و فعال‌سازی مدل
                    </button>
                  </div>
                ))}
                {CATALOG_AI_MODELS.every((cm) => models.some((m) => m.id === cm.id)) && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                    تمامی مدل‌های کاتالوگ روی سیستم نصب شده‌اند.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Proactive Financial Alerts */}
        {activeTab === 'alerts' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div>
                <div className="font-bold">هشدارهای هوشمند پیش‌نگر (Proactive Finance Radar)</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  پایش خودکار ریسک چک‌ها، مانده معوق مشتریان، موجودی زیر نقطه سفارش و اسناد باز
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenTimeMachine();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                باز کردن ماشین زمان مالی (Snapshots)
              </button>
            </div>
            <div className="space-y-2">
              {proactiveAlerts.map((al) => (
                <div
                  key={al.id}
                  className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/65 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          al.status === 'error' ? 'bg-rose-600' : 'bg-amber-500'
                        }`}
                      />
                      <span>{al.title}</span>
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant mt-0.5">{al.details}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab(al.targetTab);
                      onClose();
                    }}
                    className="px-3 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
                  >
                    رسیدگی فوری
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: Voice Accounting with Payment Modes */}
        {activeTab === 'voice' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div>
                <div className="font-bold">تبدیل گفتار و فرمان فارسی به پیش‌نویس سند یا فاکتور</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  مثلاً مقدار کارتن، نام کالا، طرف‌حساب و فی واحد را به صورت طبیعی بیان یا تایپ کنید.
                </div>
              </div>
              <button
                type="button"
                onClick={toggleVoiceListening}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold text-white cursor-pointer ${
                  listening ? 'bg-rose-600 animate-pulse' : 'bg-indigo-600'
                }`}
              >
                <Icon name={listening ? 'stop_circle' : 'mic'} className="w-[18px] h-[18px]" />
                <span>{listening ? 'توقف ضبط صدا' : 'شروع ضبط صوتی (fa-IR)'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-[11px]">نحوه تسویه دیکته صوتی:</span>
              {[
                { id: 'credit' as const, label: 'نسیه / اعتباری' },
                { id: 'cash' as const, label: 'نقدی صندوق' },
                { id: 'bank' as const, label: 'بانک / کارتخوان POS' },
                { id: 'cheque' as const, label: 'چک صیادی' },
                { id: 'split' as const, label: 'ترکیبی (۵۰٪ نقد / ۵۰٪ نسیه)' },
              ].map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setDictationPayMode(pm.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    dictationPayMode === pm.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {VOICE_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setVoiceText(ex)}
                  className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-indigo-500 text-[11px] text-right cursor-pointer"
                >
                  نمونه: {ex}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              placeholder="متن فرمان صوتی یا حسابداری را اینجا بفرمایید یا تایپ کنید..."
              className="w-full p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />

            {parsedVoiceDraft && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    پیش‌نمایش استخراج هوشمند ({parsedVoiceDraft.kind === 'invoice' ? 'فاکتور فروش' : 'سند حسابداری'})
                  </span>
                  <span className="font-bold sensitive-money">
                    {formatMoney(parsedVoiceDraft.totalIrr, currencyUnit)}
                  </span>
                </div>
                <p>{parsedVoiceDraft.summary}</p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCommitVoiceDraft}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    ثبت خودکار پیش‌نویس در سامانه
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Vision Receipt OCR */}
        {activeTab === 'vision' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="p-4 rounded-xl border-2 border-dashed border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold">اسکن تصویری فاکتور کاغذی، قبض پرداخت یا بارنامه با Gemini Vision</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  تصویر را بارگذاری کنید تا اقلام، مبلغ کل و طرف‌حساب با Gemini 4 استخراج شود.
                </div>
              </div>
              <label className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer">
                انتخاب تصویر فاکتور / فیش
                <input type="file" accept="image/*" className="hidden" onChange={handleVisionUpload} />
              </label>
            </div>

            {visionImageUrl && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <img
                  src={visionImageUrl}
                  alt="تصویر بارگذاری‌شده"
                  className="sm:col-span-4 w-full max-h-48 object-contain rounded-xl border border-light-outline-variant bg-slate-950/10"
                />
                <div className="sm:col-span-8 flex flex-col gap-2">
                  <input
                    type="text"
                    value={visionNote}
                    onChange={(e) => setVisionNote(e.target.value)}
                    placeholder="توضیح تکمیلی برای استخراج دقیق‌تر (اختیاری)..."
                    className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  />
                  <button
                    type="button"
                    disabled={visionLoading}
                    onClick={handleRunVisionScan}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {visionLoading ? 'در حال تحلیل تصویر با Gemini Vision...' : 'استخراج هوشمند اطلاعات (OCR)'}
                  </button>
                </div>
              </div>
            )}

            {visionError && (
              <div className="p-3 rounded-xl bg-light-error-container text-light-on-error-container">
                {visionError}
              </div>
            )}

            {visionExtracted && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  نتیجه استخراج OCR: {visionExtracted.partyName}
                </div>
                <div>شرح: {visionExtracted.productOrDescription}</div>
                <div className="font-bold sensitive-money">
                  مبلغ کل: {formatMoney(visionExtracted.totalAmountIrr || 0, currencyUnit)}
                </div>
                <button
                  type="button"
                  onClick={handleCommitVisionExtracted}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  ثبت فاکتور از خروجی اسکن
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: What-If Cashflow Simulator */}
        {activeTab === 'simulator' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col gap-2">
                <div className="flex justify-between font-bold">
                  <span>شوک نرخ ارز (USD)</span>
                  <span dir="ltr">{fxShockPct >= 0 ? `+${fxShockPct}%` : `${fxShockPct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={45}
                  value={fxShockPct}
                  onChange={(e) => setFxShockPct(Number(e.target.value))}
                />
              </label>

              <label className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col gap-2">
                <div className="flex justify-between font-bold">
                  <span>رشد / افت فروش ماهانه</span>
                  <span dir="ltr">{salesDeltaPct >= 0 ? `+${salesDeltaPct}%` : `${salesDeltaPct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={60}
                  value={salesDeltaPct}
                  onChange={(e) => setSalesDeltaPct(Number(e.target.value))}
                />
              </label>

              <label className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col gap-2">
                <div className="flex justify-between font-bold">
                  <span>تاخیر وصول مطالبات</span>
                  <span>{toPersianDigits(arDelayDays)} روز</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={arDelayDays}
                  onChange={(e) => setArDelayDays(Number(e.target.value))}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">نقدینگی فعلی بانک و صندوق</div>
                <div className="text-[16px] font-bold mt-1 sensitive-money">
                  {formatCompactRial(simulatorResult.baseCash, currencyUnit)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-600/10 border border-indigo-500/30">
                <div className="text-[11px] text-light-on-surface-variant">نقدینگی پیش‌بینی‌شده سناریو</div>
                <div className="text-[16px] font-bold mt-1 text-indigo-700 dark:text-indigo-300 sensitive-money">
                  {formatCompactRial(simulatorResult.projectedCash, currencyUnit)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="text-[11px] text-light-on-surface-variant">ارزیابی ریسک خزانه</div>
                <div className="text-[14px] font-bold mt-1">{simulatorResult.riskLevel}</div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
