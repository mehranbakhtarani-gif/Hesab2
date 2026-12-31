import React, { useMemo } from 'react';
import { Icon } from '../Icon';
import {
  computeCashflowProjection,
  computeInventoryRunoutForecast,
  computeSalesForecast,
} from '../../../core/services/portalSchemaBiEngine';
import {
  loadProcurementState,
  saveProcurementState,
} from '../../../core/services/crmAndProcurementEngine';
import { formatCompactRial, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  PartyRecord,
} from '../../../core/domain/types';

interface PredictiveBiDashboardPanelProps {
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
}

export const PredictiveBiDashboardPanel: React.FC<PredictiveBiDashboardPanelProps> = ({
  invoices,
  inventory,
  cheques,
  parties,
  currencyUnit,
  onNotify,
}) => {
  const today = getTodayShamsi();

  const salesForecast = useMemo(() => computeSalesForecast(invoices, 3), [invoices]);
  const inventoryForecast = useMemo(
    () => computeInventoryRunoutForecast(inventory, invoices),
    [inventory, invoices]
  );
  const cashflowBuckets = useMemo(
    () => computeCashflowProjection({ invoices, cheques, parties, todayShamsi: today }),
    [invoices, cheques, parties, today]
  );

  const atRiskSkus = inventoryForecast.filter((r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار');

  const handleCreateReorderPr = () => {
    if (atRiskSkus.length === 0) return;
    const state = loadProcurementState();
    const prNumber = `PR-BI-${toPersianDigits(100 + state.requisitions.length + 1)}`;
    const items = atRiskSkus.map((r) => ({
      sku: r.sku,
      productName: r.name,
      qty: Math.max(1, r.suggestedReorderQty),
      unit: r.unit,
    }));
    saveProcurementState({
      ...state,
      requisitions: [
        {
          id: `pr-bi-${Date.now()}`,
          prNumber,
          date: today,
          neededDate: today,
          department: 'پیش‌بینی هوشمند BI',
          notes: 'ایجادشده خودکار از روی تحلیل سرعت مصرف کالاها',
          status: 'باز',
          items,
        },
        ...state.requisitions,
      ],
    });
    onNotify(`درخواست خرید ${prNumber} با ${toPersianDigits(items.length)} کالای پرریسک در بخش بازرگانی و خرید ثبت شد.`);
  };

  // SVG Chart Geometry
  const chartW = 680;
  const chartH = 220;
  const padL = 16;
  const padR = 16;
  const padT = 20;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const maxVal = Math.max(
    1,
    ...salesForecast.points.map((p) => (p.isForecast ? p.optimisticIrr : p.actualIrr))
  );
  const count = salesForecast.points.length || 1;
  const barW = Math.min(44, Math.max(16, innerW / count - 12));

  return (
    <div className="flex flex-col gap-3">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">پیش‌بینی فروش ۳ ماه آینده</div>
          <div className="mt-1 text-[16px] font-bold tabular-nums sensitive-money">
            {formatCompactRial(salesForecast.projectedQuarterTotalIrr, currencyUnit)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            دقت مدل: {salesForecast.confidenceLabel} (R² = {salesForecast.rSquared.toLocaleString('fa-IR')})
          </div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">روند رشد ماهانه فروش</div>
          <div
            className={`mt-1 text-[20px] font-bold tabular-nums ${
              salesForecast.growthRatePct >= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {salesForecast.growthRatePct > 0 ? '+' : ''}
            {salesForecast.growthRatePct.toLocaleString('fa-IR')}٪
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            بر اساس {toPersianDigits(salesForecast.sampleCount)} ماه داده واقعی
          </div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">کالاهای در معرض اتمام موجودی</div>
          <div
            className={`mt-1 text-[20px] font-bold tabular-nums ${
              atRiskSkus.length > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {toPersianDigits(atRiskSkus.length)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">کالای بحرانی یا هشدار (≤۳۰ روز)</div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">خالص نقدینگی تعدیل‌شده ۳۰ روزه</div>
          <div
            className={`mt-1 text-[16px] font-bold tabular-nums sensitive-money ${
              (cashflowBuckets[0]?.expectedNetIrr ?? 0) >= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {formatCompactRial(cashflowBuckets[0]?.expectedNetIrr ?? 0, currencyUnit)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">با اعمال ریسک اعتباری مشتریان</div>
        </div>
      </div>

      {/* Sales Trend & Linear Regression Forecast Chart */}
      <article className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
          <div>
            <h2 className="font-title text-[14px] font-bold">روند واقعی و پیش‌بینی فروش ۳ ماه آینده (رگرسیون خطی OLS)</h2>
            <p className="text-[11.5px] text-light-on-surface-variant">
              ستون‌های پررنگ فروش واقعی ماهانه و ستون‌های کم‌رنگ بازه پیش‌بینی محافظه‌کارانه تا خوش‌بینانه را نشان می‌دهند.
            </p>
          </div>
        </div>

        {salesForecast.points.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-light-on-surface-variant">
            برای محاسبه روند و پیش‌بینی فروش، حداقل یک فاکتور فروش ثبت‌شده لازم است.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[520px] h-[220px]" role="img" aria-label="نمودار روند و پیش‌بینی فروش">
              <line x1={padL} y1={padT + innerH} x2={chartW - padR} y2={padT + innerH} stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeWidth="1" />
              {salesForecast.points.map((p, idx) => {
                const slotW = innerW / count;
                const cx = padL + slotW * idx + slotW / 2;
                const val = p.isForecast ? p.baseIrr : p.actualIrr;
                const h = Math.max(4, (val / maxVal) * innerH);
                const y = padT + innerH - h;
                const optY = padT + innerH - (p.optimisticIrr / maxVal) * innerH;
                const conY = padT + innerH - (p.conservativeIrr / maxVal) * innerH;
                return (
                  <g key={p.period}>
                    {p.isForecast && (
                      <line
                        x1={cx}
                        y1={Math.max(padT, optY)}
                        x2={cx}
                        y2={Math.min(padT + innerH, conY)}
                        stroke="currentColor"
                        className="text-amber-500/70"
                        strokeWidth="2"
                      />
                    )}
                    <rect
                      x={cx - barW / 2}
                      y={y}
                      width={barW}
                      height={h}
                      rx={6}
                      className={
                        p.isForecast
                          ? 'fill-amber-500/45 stroke-amber-600/70'
                          : 'fill-light-primary/85 dark:fill-dark-primary/85'
                      }
                      strokeWidth={p.isForecast ? 1 : 0}
                      strokeDasharray={p.isForecast ? '3 2' : undefined}
                    />
                    <text
                      x={cx}
                      y={chartH - 12}
                      textAnchor="middle"
                      fontSize="10"
                      className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant"
                    >
                      {p.period}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </article>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* Inventory Run-Out Velocity */}
        <article className="xl:col-span-7 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
            <div>
              <h2 className="font-title text-[14px] font-bold">پیش‌بینی اتمام موجودی کالاها (سرعت مصرف)</h2>
              <p className="text-[11.5px] text-light-on-surface-variant">
                محاسبه‌شده از روی خروجی واقعی فاکتورهای فروش برای ۴۵ روز پوشش موجودی.
              </p>
            </div>
            {atRiskSkus.length > 0 && (
              <button
                type="button"
                onClick={handleCreateReorderPr}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
              >
                <Icon name="add" className="w-3.5 h-3.5" />
                ارسال به درخواست خرید (PR)
              </button>
            )}
          </div>
          {inventoryForecast.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-light-on-surface-variant">کالایی در انبار ثبت نشده است.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2 font-bold">کالا</th>
                    <th className="py-2 px-2 text-center font-bold">موجودی</th>
                    <th className="py-2 px-2 text-center font-bold">مصرف روزانه</th>
                    <th className="py-2 px-2 text-center font-bold">زمان اتمام</th>
                    <th className="py-2 px-2 text-end font-bold">سفارش پیشنهادی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/60">
                  {inventoryForecast.slice(0, 10).map((row) => (
                    <tr key={row.sku}>
                      <td className="py-2 px-2">
                        <div className="font-bold">{row.name}</div>
                        <div
                          className={`text-[10.5px] font-semibold ${
                            row.riskLevel === 'بحرانی'
                              ? 'text-rose-700 dark:text-rose-300'
                              : row.riskLevel === 'هشدار'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {row.sku} · {row.riskLevel}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums">{toPersianDigits(row.qtyOnHand)} {row.unit}</td>
                      <td className="py-2 px-2 text-center tabular-nums">{row.dailyDemand.toLocaleString('fa-IR')}</td>
                      <td className="py-2 px-2 text-center tabular-nums">
                        {row.daysUntilStockout !== null ? `${toPersianDigits(row.daysUntilStockout)} روز` : '—'}
                      </td>
                      <td className="py-2 px-2 text-end tabular-nums font-bold">
                        {row.suggestedReorderQty > 0 ? `${toPersianDigits(row.suggestedReorderQty)} ${row.unit}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {/* Risk-Adjusted Cashflow Projection */}
        <article className="xl:col-span-5 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
          <div className="pb-2 border-b border-light-outline-variant">
            <h2 className="font-title text-[14px] font-bold">پیش‌بینی جریان نقدی ۳۰ / ۶۰ / ۹۰ روزه</h2>
            <p className="text-[11.5px] text-light-on-surface-variant">
              ورودی مطالبات بر اساس امتیاز اعتباری مشتریان تعدیل ریسک شده است.
            </p>
          </div>
          <div className="flex flex-col gap-3 text-[12px]">
            {cashflowBuckets.map((b) => (
              <div key={b.key} className="rounded-xl border border-light-outline-variant/70 p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between font-bold">
                  <span>{b.label}</span>
                  <span
                    className={`tabular-nums sensitive-money ${
                      b.expectedNetIrr >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    خالص: {formatCompactRial(b.expectedNetIrr, currencyUnit)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] text-light-on-surface-variant tabular-nums">
                  <div>
                    <div>اسمی ورودی</div>
                    <div className="font-semibold text-light-on-surface dark:text-dark-on-surface sensitive-money">
                      {formatCompactRial(b.nominalInflowIrr, currencyUnit)}
                    </div>
                  </div>
                  <div>
                    <div>تعدیل‌شده ورودی</div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300 sensitive-money">
                      {formatCompactRial(b.riskAdjustedInflowIrr, currencyUnit)}
                    </div>
                  </div>
                  <div>
                    <div>خروجی تعهدات</div>
                    <div className="font-semibold text-rose-700 dark:text-rose-300 sensitive-money">
                      {formatCompactRial(b.outflowIrr, currencyUnit)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
};
