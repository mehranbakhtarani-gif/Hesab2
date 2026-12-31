import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { formatCompactRial, formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import {
  CATALOG_AI_MODELS,
  type AuditControlCheck,
  type VoiceParsedDraft,
} from '../../core/services/enterpriseEngines';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  NavTab,
  PartyRecord,
} from '../../core/domain/types';
import { AiBusinessInsightsPanel } from './AiBusinessInsightsPanel';
import {
  type MediaPermissionState,
  openLiveCameraStream,
} from './aiMediaHelpers';

export type SecondaryAiTab = 'insights' | 'voice' | 'vision' | 'alerts' | 'simulator' | 'models';
export type DictationPayMode = 'split' | 'cash' | 'bank' | 'cheque' | 'credit';

export type VisionScanMode = 'invoice' | 'cheque' | 'business_card' | 'pos_receipt';

export interface VisionExtracted {
  documentKind: string;
  partyName: string;
  productOrDescription: string;
  dateShamsi?: string;
  quantity?: number;
  unitPriceIrr?: number;
  totalAmountIrr: number;
  summary: string;
  // Optional Sayadi cheque fields
  chequeNumber?: string;
  sayadiId?: string;
  bankName?: string;
  branchName?: string;
  dueDateShamsi?: string;
  chequeType?: string;
  // Optional business card fields
  contactPhone?: string;
  contactEmail?: string;
  nationalId?: string;
  economicCode?: string;
  city?: string;
  address?: string;
  // Optional POS receipt fields
  trackingNumber?: string;
  cardLast4?: string;
  terminalId?: string;
}

const VISION_SCAN_MODES: { id: VisionScanMode; label: string; icon: string }[] = [
  { id: 'invoice', label: 'فاکتور', icon: 'receipt_long' },
  { id: 'cheque', label: 'چک صیادی', icon: 'payments' },
  { id: 'business_card', label: 'کارت ویزیت', icon: 'badge' },
  { id: 'pos_receipt', label: 'رسید کارتخوان', icon: 'credit_score' },
];

const VOICE_EXAMPLES = [
  'فروش 10 کارتن نخ پلی‌استر به مجتمع صنعتی کاوه فی 240 هزار تومان',
  'پیش‌فاکتور 20 عدد پنل آلومینیوم برای فولاد گستر سپاهان فی 350 هزار تومان',
  'پرداخت 28 میلیون ریال هزینه گمرک و ترخیص کانتینر از بانک ملت',
];

const PAYMENT_MODE_OPTIONS: { id: DictationPayMode; label: string }[] = [
  { id: 'credit', label: 'نسیه' },
  { id: 'cash', label: 'نقدی' },
  { id: 'bank', label: 'کارتخوان' },
  { id: 'cheque', label: 'چک صیادی' },
  { id: 'split', label: '۵۰/۵۰' },
];

export interface AiAssistantToolsProps {
  activeTab: SecondaryAiTab;
  isExpanded: boolean;
  currencyUnit: CurrencyUnit;
  micPermission: MediaPermissionState;
  cameraPermission: MediaPermissionState;
  onCameraPermissionChange: (state: MediaPermissionState) => void;
  // Voice dictation
  voiceText: string;
  onChangeVoiceText: (v: string) => void;
  dictationPayMode: DictationPayMode;
  onChangeDictationPayMode: (m: DictationPayMode) => void;
  listening: boolean;
  onToggleVoiceListening: () => void;
  parsedVoiceDraft: VoiceParsedDraft | null;
  onCommitVoiceDraft: () => void;
  // Vision OCR
  visionScanMode: VisionScanMode;
  onChangeVisionScanMode: (mode: VisionScanMode) => void;
  visionImageUrl: string;
  visionNote: string;
  visionLoading: boolean;
  visionError: string | null;
  visionExtracted: VisionExtracted | null;
  onChangeVisionExtracted: (next: VisionExtracted) => void;
  onChangeVisionNote: (v: string) => void;
  onVisionUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onVisionCaptureDataUrl: (dataUrl: string, mime: string) => void;
  onClearVisionImage: () => void;
  onRunVisionScan: () => void;
  onCommitVisionExtracted: () => void;
  // Alerts
  proactiveAlerts: AuditControlCheck[];
  onOpenTimeMachine: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onCloseModal: () => void;
  // Simulator
  fxShockPct: number;
  salesDeltaPct: number;
  arDelayDays: number;
  onChangeFxShockPct: (v: number) => void;
  onChangeSalesDeltaPct: (v: number) => void;
  onChangeArDelayDays: (v: number) => void;
  simulatorResult: {
    baseCash: number;
    projectedCash: number;
    salesEffect: number;
    fxEffect: number;
    delayPenalty: number;
    riskLevel: string;
    riskTone: string;
  };
  // Models
  models: LocalAiModelConfig[];
  selectedModelId: string;
  ensembleEnabled: boolean;
  onSelectModel: (id: string) => void;
  onToggleModel: (id: string) => void;
  onUpdateModelWeight: (id: string, weight: number) => void;
  onInstallModel: (model: LocalAiModelConfig) => void;
  onToggleEnsemble: (enabled: boolean) => void;
  // Business insights data
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  onCreateInvoiceFromAi?: (inv: InvoiceRecord) => void;
  onCreateJournalFromAi?: (entry: JournalEntry) => void;
  onNotify: (msg: string) => void;
}

export const AiAssistantTools: React.FC<AiAssistantToolsProps> = ({
  activeTab,
  isExpanded,
  currencyUnit,
  micPermission,
  cameraPermission,
  onCameraPermissionChange,
  voiceText,
  onChangeVoiceText,
  dictationPayMode,
  onChangeDictationPayMode,
  listening,
  onToggleVoiceListening,
  parsedVoiceDraft,
  onCommitVoiceDraft,
  visionScanMode,
  onChangeVisionScanMode,
  visionImageUrl,
  visionNote,
  visionLoading,
  visionError,
  visionExtracted,
  onChangeVisionExtracted,
  onChangeVisionNote,
  onVisionUpload,
  onVisionCaptureDataUrl,
  onClearVisionImage,
  onRunVisionScan,
  onCommitVisionExtracted,
  proactiveAlerts,
  onOpenTimeMachine,
  onNavigateTab,
  onCloseModal,
  fxShockPct,
  salesDeltaPct,
  arDelayDays,
  onChangeFxShockPct,
  onChangeSalesDeltaPct,
  onChangeArDelayDays,
  simulatorResult,
  models,
  selectedModelId,
  ensembleEnabled,
  onSelectModel,
  onToggleModel,
  onUpdateModelWeight,
  onInstallModel,
  onToggleEnsemble,
  journals,
  invoices,
  inventory,
  cheques,
  parties,
  onCreateInvoiceFromAi,
  onCreateJournalFromAi,
  onNotify,
}) => {
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const [cameraStatusMsg, setCameraStatusMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setLiveCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'vision') {
      stopLiveCamera();
    }
  }, [activeTab]);

  useEffect(() => {
    if (liveCameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [liveCameraOpen]);

  const handleStartLiveCamera = async () => {
    setCameraStatusMsg(null);
    const res = await openLiveCameraStream();
    onCameraPermissionChange(res.state);
    if (!res.stream) {
      setCameraStatusMsg(res.errorMessage || 'امکان باز کردن دوربین وجود ندارد.');
      return;
    }
    streamRef.current = res.stream;
    setLiveCameraOpen(true);
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopLiveCamera();
    onVisionCaptureDataUrl(dataUrl, 'image/jpeg');
  };

  const cashDelta = simulatorResult.projectedCash - simulatorResult.baseCash;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3 text-[12px] overscroll-contain">
      {/* TAB: Offline Business Intelligence */}
      {activeTab === 'insights' && (
        <AiBusinessInsightsPanel
          journals={journals}
          invoices={invoices}
          inventory={inventory}
          cheques={cheques}
          parties={parties}
          currencyUnit={currencyUnit}
          onNavigateTab={onNavigateTab}
          onCloseModal={onCloseModal}
          onNotify={onNotify}
          onCreateInvoiceFromAi={onCreateInvoiceFromAi}
          onCreateJournalFromAi={onCreateJournalFromAi}
        />
      )}

      {/* TAB 2: Voice Accounting */}
      {activeTab === 'voice' && (
        <>
          <div className="p-3.5 rounded-2xl bg-indigo-500/[0.06] dark:bg-indigo-500/[0.1] border border-indigo-500/20 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[13.5px] font-bold">دیکته صوتی فاکتور و سند</h3>
                <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 leading-relaxed">
                  مقدار، نام کالا، طرف‌حساب و فی واحد را به زبان طبیعی بیان یا تایپ کنید.
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                  micPermission === 'granted'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : micPermission === 'denied'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                }`}
              >
                {micPermission === 'granted'
                  ? 'میکروفون مجاز'
                  : micPermission === 'denied'
                  ? 'میکروفون مسدود'
                  : 'نیازمند مجوز صدا'}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleVoiceListening}
              className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-white cursor-pointer transition-all active:scale-[0.98] ${
                listening
                  ? 'bg-rose-600 hover:bg-rose-700 shadow-lg shadow-rose-950/20'
                  : 'bg-gradient-to-l from-indigo-600 via-sky-500 to-teal-500 hover:brightness-110 shadow-md shadow-indigo-950/20'
              }`}
            >
              {listening ? (
                <Icon name="stop" className="w-[16px] h-[16px]" />
              ) : (
                <Icon name="mic" className="w-[18px] h-[18px]" />
              )}
              <span>{listening ? 'توقف ضبط صدا' : 'شروع ضبط صوتی فارسی'}</span>
            </button>
            {micPermission === 'denied' && (
              <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-2.5 py-2 leading-relaxed">
                مجوز میکروفون در مرورگر مسدود است. از آیکون قفل کنار نوار آدرس دسترسی میکروفون را مجاز کنید یا متن فرمان را در کادر زیر تایپ کنید.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نحوه تسویه
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70">
              {PAYMENT_MODE_OPTIONS.map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => onChangeDictationPayMode(pm.id)}
                  className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    dictationPayMode === pm.id
                      ? 'bg-indigo-600 text-white'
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
            onChange={(e) => onChangeVoiceText(e.target.value)}
            placeholder="متن فرمان حسابداری را اینجا بنویسید یا ضبط کنید..."
            className="w-full p-3 rounded-2xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant dark:border-dark-outline-variant focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none text-[13px] leading-relaxed"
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
                  onClick={() => onChangeVoiceText(ex)}
                  className="w-full text-start px-3 py-2 rounded-xl bg-light-surface-container-low/55 dark:bg-dark-surface-container/55 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 hover:border-indigo-500/60 text-[11.5px] leading-relaxed cursor-pointer transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {parsedVoiceDraft && (
            <div className="p-3.5 rounded-2xl bg-indigo-500/[0.07] border border-indigo-500/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  {parsedVoiceDraft.kind === 'invoice' ? 'پیش‌نویس فاکتور فروش' : 'پیش‌نویس سند حسابداری'}
                </span>
                <span className="font-bold tabular-nums sensitive-money">
                  {formatMoney(parsedVoiceDraft.totalIrr, currencyUnit)}
                </span>
              </div>
              <p className="text-[12px] leading-relaxed">{parsedVoiceDraft.summary}</p>
              <button
                type="button"
                onClick={onCommitVoiceDraft}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 hover:brightness-110 text-white font-semibold cursor-pointer active:scale-[0.98]"
              >
                ثبت پیش‌نویس در سامانه
              </button>
            </div>
          )}
        </>
      )}

      {/* TAB 3: Vision Receipt / Cheque / Business Card / POS OCR & Live Camera */}
      {activeTab === 'vision' && (
        <>
          <div className="p-3.5 rounded-2xl bg-indigo-500/[0.05] dark:bg-indigo-500/[0.09] border border-indigo-500/20 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold">اسکنر هوشمند اسناد و مدارک</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                  cameraPermission === 'granted'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : cameraPermission === 'denied'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                }`}
              >
                {cameraPermission === 'granted'
                  ? 'دوربین مجاز'
                  : cameraPermission === 'denied'
                  ? 'دوربین مسدود'
                  : 'آماده تصویربرداری'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {VISION_SCAN_MODES.map((m) => {
                const active = visionScanMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeVisionScanMode(m.id)}
                    className={`min-h-[34px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-transparent'
                        : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-indigo-500/50'
                    }`}
                  >
                    <Icon name={m.icon} className="w-[14px] h-[14px] shrink-0" />
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void (liveCameraOpen ? stopLiveCamera() : handleStartLiveCamera())}
                className={`min-h-[44px] px-3 py-2 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  liveCameraOpen
                    ? 'bg-rose-600 text-white'
                    : 'bg-gradient-to-l from-indigo-600 via-sky-500 to-teal-500 text-white hover:brightness-110'
                }`}
              >
                <Icon name={liveCameraOpen ? 'close' : 'photo_camera'} className="w-[18px] h-[18px]" />
                <span>{liveCameraOpen ? 'بستن دوربین' : 'دوربین زنده درون‌برنامه'}</span>
              </button>

              <label className="min-h-[44px] px-3 py-2 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-indigo-500 font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Icon name="upload_file" className="w-[18px] h-[18px] text-indigo-600 dark:text-indigo-400" />
                <span>انتخاب عکس / گالری</span>
                <input type="file" accept="image/*" className="hidden" onChange={onVisionUpload} />
              </label>
            </div>
          </div>

          {cameraStatusMsg && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11.5px] leading-relaxed">
              {cameraStatusMsg}
            </div>
          )}

          {liveCameraOpen && (
            <div className="p-3 rounded-2xl bg-slate-950/90 border border-indigo-500/40 space-y-2.5">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-56 rounded-xl object-cover bg-black"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCaptureCameraFrame}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-l from-indigo-600 to-teal-500 text-white font-semibold cursor-pointer"
                >
                  ثبت عکس فاکتور
                </button>
                <button
                  type="button"
                  onClick={stopLiveCamera}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 text-white font-semibold cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}

          {visionImageUrl && (
            <div className="p-3 rounded-2xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 space-y-2.5">
              <div className="relative">
                <img
                  src={visionImageUrl}
                  alt="تصویر بارگذاری‌شده"
                  className="w-full max-h-48 object-contain rounded-xl bg-slate-950/10"
                />
                <button
                  type="button"
                  onClick={onClearVisionImage}
                  aria-label="حذف تصویر"
                  className="absolute top-2 end-2 w-8 h-8 rounded-lg bg-slate-950/70 text-white flex items-center justify-center cursor-pointer hover:bg-slate-950"
                >
                  <Icon name="close" className="w-[15px] h-[15px]" />
                </button>
              </div>
              <input
                type="text"
                value={visionNote}
                onChange={(e) => onChangeVisionNote(e.target.value)}
                placeholder="توضیح تکمیلی برای دقت بیشتر (اختیاری)..."
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant focus:border-indigo-500 outline-none text-[12.5px]"
              />
              <button
                type="button"
                disabled={visionLoading}
                onClick={onRunVisionScan}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-l from-indigo-600 via-sky-500 to-teal-500 hover:brightness-110 text-white font-semibold disabled:opacity-50 cursor-pointer active:scale-[0.98]"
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
            <div className="p-3.5 rounded-2xl bg-indigo-500/[0.08] border border-indigo-500/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-indigo-700 dark:text-indigo-300 truncate">
                  {visionScanMode === 'cheque'
                    ? 'نتیجه اسکن چک صیادی'
                    : visionScanMode === 'business_card'
                      ? 'نتیجه اسکن کارت ویزیت'
                      : visionScanMode === 'pos_receipt'
                        ? 'نتیجه اسکن رسید کارتخوان'
                        : 'نتیجه اسکن فاکتور'}
                </span>
                {visionScanMode !== 'business_card' && (
                  <span className="font-bold tabular-nums sensitive-money shrink-0">
                    {formatMoney(visionExtracted.totalAmountIrr || 0, currencyUnit)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {visionScanMode === 'business_card' ? 'نام شخص / شرکت' : 'نام طرف‌حساب'}
                  </span>
                  <input
                    type="text"
                    value={visionExtracted.partyName}
                    onChange={(e) =>
                      onChangeVisionExtracted({ ...visionExtracted, partyName: e.target.value })
                    }
                    className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500"
                  />
                </label>

                {visionScanMode !== 'business_card' && (
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      مبلغ (ریال)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={visionExtracted.totalAmountIrr || ''}
                      onChange={(e) =>
                        onChangeVisionExtracted({
                          ...visionExtracted,
                          totalAmountIrr: Number(e.target.value) || 0,
                        })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                    />
                  </label>
                )}

                {visionScanMode === 'cheque' && (
                  <>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        شناسه صیادی (۱۶ رقم)
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={16}
                        value={visionExtracted.sayadiId || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({ ...visionExtracted, sayadiId: e.target.value })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        تاریخ سررسید (شمسی)
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="1404/12/20"
                        value={visionExtracted.dueDateShamsi || visionExtracted.dateShamsi || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({
                            ...visionExtracted,
                            dueDateShamsi: e.target.value,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        بانک
                      </span>
                      <input
                        type="text"
                        value={visionExtracted.bankName || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({ ...visionExtracted, bankName: e.target.value })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        شماره چک
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={visionExtracted.chequeNumber || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({
                            ...visionExtracted,
                            chequeNumber: e.target.value,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                      />
                    </label>
                  </>
                )}

                {visionScanMode === 'business_card' && (
                  <>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        تلفن / موبایل
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={visionExtracted.contactPhone || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({
                            ...visionExtracted,
                            contactPhone: e.target.value,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        ایمیل
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={visionExtracted.contactEmail || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({
                            ...visionExtracted,
                            contactEmail: e.target.value,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        شهر
                      </span>
                      <input
                        type="text"
                        value={visionExtracted.city || ''}
                        onChange={(e) =>
                          onChangeVisionExtracted({ ...visionExtracted, city: e.target.value })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500"
                      />
                    </label>
                  </>
                )}

                {visionScanMode === 'pos_receipt' && (
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      شماره پیگیری
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={visionExtracted.trackingNumber || ''}
                      onChange={(e) =>
                        onChangeVisionExtracted({
                          ...visionExtracted,
                          trackingNumber: e.target.value,
                        })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant outline-none focus:border-indigo-500 tabular-nums"
                    />
                  </label>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {visionExtracted.productOrDescription || visionExtracted.summary}
              </p>
              <button
                type="button"
                onClick={onCommitVisionExtracted}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 hover:brightness-110 text-white font-semibold cursor-pointer active:scale-[0.98]"
              >
                {visionScanMode === 'cheque'
                  ? 'ثبت در خزانه و چک‌ها'
                  : visionScanMode === 'business_card'
                    ? 'افزودن به طرف‌حساب‌ها'
                    : visionScanMode === 'pos_receipt'
                      ? 'ثبت سند پیش‌نویس بانکی'
                      : 'ثبت فاکتور از خروجی اسکن'}
              </button>
            </div>
          )}
        </>
      )}

      {/* TAB 4: Proactive Financial Alerts */}
      {activeTab === 'alerts' && (
        <>
          <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80">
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
                onCloseModal();
              }}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-indigo-500 text-[11.5px] font-semibold shrink-0 cursor-pointer"
            >
              <Icon name="history" className="w-[15px] h-[15px]" />
              <span>ماشین زمان</span>
            </button>
          </div>

          {proactiveAlerts.length === 0 ? (
            <div className="p-6 rounded-2xl border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-center space-y-1.5">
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
                    className="p-3 rounded-2xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-start flex-wrap gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                              isError
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isError ? 'بحرانی' : 'هشدار'}
                          </span>
                          <span className="font-bold text-[12.5px] leading-snug">{al.title}</span>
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
                        if (window.innerWidth < 768) onCloseModal();
                      }}
                      className="self-end min-h-[34px] px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11.5px] font-semibold cursor-pointer"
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
          <div className="p-3.5 rounded-2xl bg-indigo-500/[0.08] border border-indigo-500/25 space-y-2.5">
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
            <div className="pt-2 border-t border-indigo-500/20 flex items-center justify-between gap-2 text-[11.5px]">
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
            <label className="p-3 rounded-2xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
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
                onChange={(e) => onChangeFxShockPct(Number(e.target.value))}
                className="accent-indigo-600"
              />
              <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                اثر: {formatCompactRial(simulatorResult.fxEffect, currencyUnit)}
              </span>
            </label>

            <label className="p-3 rounded-2xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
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
                onChange={(e) => onChangeSalesDeltaPct(Number(e.target.value))}
                className="accent-indigo-600"
              />
              <span className="text-[11px] text-light-on-surface-variant tabular-nums">
                اثر: {formatCompactRial(simulatorResult.salesEffect, currencyUnit)}
              </span>
            </label>

            <label className="p-3 rounded-2xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col gap-2">
              <div className="flex justify-between font-semibold">
                <span>تاخیر وصول مطالبات</span>
                <span className="tabular-nums font-bold">{toPersianDigits(arDelayDays)} روز</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={arDelayDays}
                onChange={(e) => onChangeArDelayDays(Number(e.target.value))}
                className="accent-indigo-600"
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
          <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 cursor-pointer">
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
              className="w-4 h-4 accent-indigo-600 shrink-0 cursor-pointer"
            />
          </label>

          <div className={`grid gap-2.5 ${isExpanded ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
            {models.map((m) => {
              const isSelected = m.id === selectedModelId;
              return (
                <div
                  key={m.id}
                  className={`p-3 rounded-2xl border flex flex-col gap-2.5 ${
                    isSelected
                      ? 'bg-indigo-500/[0.08] border-indigo-500/50'
                      : 'bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border-light-outline-variant/80 dark:border-dark-outline-variant/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] leading-snug">{m.name}</div>
                      <div className="text-[11px] font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums leading-relaxed break-words">
                        {m.provider} · {m.size} · {m.version}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      aria-label={`فعال‌سازی ${m.name}`}
                      checked={m.enabled}
                      onChange={() => onToggleModel(m.id)}
                      className="w-4 h-4 accent-indigo-600 mt-0.5 cursor-pointer shrink-0"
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
                      <span className="font-mono font-bold tabular-nums">{toPersianDigits(m.weight)}٪</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      value={m.weight}
                      onChange={(e) => onUpdateModelWeight(m.id, Number(e.target.value))}
                      className="accent-indigo-600"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => onSelectModel(m.id)}
                    className={`min-h-[36px] py-1.5 rounded-xl text-[11.5px] font-semibold cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-indigo-500'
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
              <div className="text-[11.5px] text-indigo-700 dark:text-indigo-300 font-medium">
                تمامی مدل‌های کاتالوگ نصب شده‌اند.
              </div>
            ) : (
              <div className={`grid gap-2 ${isExpanded ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                {CATALOG_AI_MODELS.filter((cm) => !models.some((m) => m.id === cm.id)).map((cm) => (
                  <div
                    key={cm.id}
                    className="p-3 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex flex-col justify-between gap-2"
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
                      className="min-h-[36px] py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      نصب و فعال‌سازی
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
