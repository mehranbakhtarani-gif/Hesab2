import type { AccountingAppState } from '../../hooks/useAccountingApp';
import { normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import {
  generateNextInvoiceNumber,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import type { JournalEntry } from '../../core/domain/types';
import { generateNextDocNumber } from '../../core/services/appHelpers';
import {
  AI_EXPORT_REPORT_LABELS,
  exportErpModuleToXlsx,
} from '../../core/services/aiExcelExporter';
import {
  loadCrmLeads,
  loadProcurementState,
  loadSupportTickets,
  saveCrmLeads,
  saveProcurementState,
  saveSupportTickets,
} from '../../core/services/crmAndProcurementEngine';
import { playAudioCue, type AiAppCommand } from '../../core/services/enterpriseEngines';
import {
  computeInventoryRunoutForecast,
  loadCustomSchemaState,
  sanitizeFieldKey,
  saveCustomSchemaState,
} from '../../core/services/portalSchemaBiEngine';
import { loadStored, saveStored } from '../../core/storage/localStorage';
import {
  loadUiLayoutPrefs,
  moveItemInList,
  resetUiLayoutPrefs,
  saveUiLayoutPrefs,
  type OverviewCardKey,
} from '../../core/storage/uiLayoutPrefs';
import { syncManager } from '../../core/sync/syncManager';

export interface ExecuteAiCommandsParams {
  app: AccountingAppState;
  commands: AiAppCommand[];
  setCustomizeStudioOpen: (open: boolean) => void;
}

export async function executeAiAppCommands({
  app,
  commands,
  setCustomizeStudioOpen,
}: ExecuteAiCommandsParams): Promise<string[]> {
  const {
    appendAudit,
    assertCanMutate,
    audioEnabled,
    cheques,
    company,
    fullWidthMode,
    handleFinalizeAllDrafts,
    handleSelectTab,
    inventory,
    invoiceSettings,
    invoices,
    issueInvoiceWithAccounting,
    journals,
    navLayoutMode,
    parties,
    role,
    setAiAssistantOpen,
    setActiveTab,
    setAuditLogOpen,
    setCalculatorOpen,
    setEditingJournal,
    setFontScale,
    setHighContrast,
    setInvoiceComposerSignal,
    setInvoiceComposerTypeSignal,
    setJournalPrefill,
    setJournals,
    setNewJournalModalOpen,
    setOfflineQueueOpen,
    setQuickSearchOpen,
    setReconcileOpen,
    setSettingsInitialTab,
    setSettingsModalOpen,
    setSystemHealthOpen,
    setThemeMode,
    setTimeMachineOpen,
    setUserPrefs,
    showToast,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    userPrefs,
  } = app;

  const applied: string[] = [];

  for (const cmd of commands) {
    switch (cmd.type) {
      case 'set_theme':
        setThemeMode(cmd.mode);
        applied.push(cmd.label);
        break;
      case 'set_accent_preset':
        setUserPrefs((prev) => ({ ...prev, uiAccentPreset: cmd.presetId }));
        applied.push(cmd.label);
        break;
      case 'set_font_scale':
        setFontScale(cmd.scale);
        applied.push(cmd.label);
        break;
      case 'set_high_contrast':
        setHighContrast(cmd.enabled);
        applied.push(cmd.label);
        break;
      case 'set_nav_layout':
        if (navLayoutMode !== cmd.mode) toggleNavLayoutMode();
        applied.push(cmd.label);
        break;
      case 'set_full_width':
        if (fullWidthMode !== cmd.enabled) toggleFullWidthMode();
        applied.push(cmd.label);
        break;
      case 'set_privacy_blur':
        setUserPrefs((prev) => ({ ...prev, privacyBlur: cmd.enabled }));
        applied.push(cmd.label);
        break;
      case 'set_table_density':
        setUserPrefs((prev) => ({ ...prev, tableDensity: cmd.density }));
        applied.push(cmd.label);
        break;
      case 'set_currency_unit':
        setUserPrefs((prev) => ({ ...prev, currencyUnit: cmd.unit }));
        applied.push(cmd.label);
        break;
      case 'set_audio_feedback':
        setUserPrefs((prev) => ({ ...prev, audioFeedbackEnabled: cmd.enabled }));
        applied.push(cmd.label);
        break;
      case 'set_voice_output':
        setUserPrefs((prev) => ({ ...prev, aiVoiceOutput: cmd.enabled }));
        applied.push(cmd.label);
        break;
      case 'set_motion_level': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({ ...prefs, motionLevel: cmd.level });
        applied.push(cmd.label);
        break;
      }
      case 'set_ambient_atmosphere': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({ ...prefs, ambientAtmosphere: cmd.atmosphere });
        applied.push(cmd.label);
        break;
      }
      case 'set_show_all_modules':
        setUserPrefs((prev) => ({ ...prev, showAllModules: cmd.enabled }));
        applied.push(cmd.label);
        break;
      case 'set_header_style': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({
          ...prefs,
          ...(typeof cmd.heightPx === 'number' ? { headerHeightPx: cmd.heightPx } : {}),
          ...(cmd.headerStyle ? { headerStyle: cmd.headerStyle } : {}),
          ...(typeof cmd.brandIconName === 'string' ? { brandIconName: cmd.brandIconName } : {}),
          ...(cmd.brandShape ? { brandShape: cmd.brandShape } : {}),
        });
        applied.push(cmd.label);
        break;
      }
      case 'set_nav_style': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({
          ...prefs,
          ...(typeof cmd.widthPx === 'number' ? { navWidthPx: cmd.widthPx } : {}),
          ...(cmd.navStyle ? { navStyle: cmd.navStyle } : {}),
          ...(cmd.navSize ? { navSize: cmd.navSize } : {}),
          ...(typeof cmd.dockRadiusPx === 'number' ? { dockRadiusPx: cmd.dockRadiusPx } : {}),
          ...(typeof cmd.dockHeightPx === 'number' ? { dockHeightPx: cmd.dockHeightPx } : {}),
        });
        applied.push(cmd.label);
        break;
      }
      case 'set_card_style': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({
          ...prefs,
          ...(typeof cmd.radiusPx === 'number' ? { cardRadiusPx: cmd.radiusPx } : {}),
          ...(cmd.cardDensity ? { cardDensity: cmd.cardDensity } : {}),
          ...(cmd.cardStyle ? { cardStyle: cmd.cardStyle } : {}),
        });
        applied.push(cmd.label);
        break;
      }
      case 'toggle_topbar_widget':
        setUserPrefs((prev) => ({
          ...prev,
          topBarPrefs: {
            ...(prev.topBarPrefs ?? {
              showClock: true,
              showAudioToggle: true,
              showCurrencyToggle: true,
              showQuickSearch: true,
            }),
            [cmd.widget]: cmd.visible,
          },
        }));
        applied.push(cmd.label);
        break;
      case 'toggle_nav_tab': {
        const prefs = loadUiLayoutPrefs();
        const nextHidden = cmd.visible
          ? prefs.hiddenNavTabs.filter((t) => t !== cmd.tab)
          : Array.from(new Set([...prefs.hiddenNavTabs, cmd.tab]));
        saveUiLayoutPrefs({ ...prefs, hiddenNavTabs: nextHidden });
        applied.push(cmd.label);
        break;
      }
      case 'move_nav_tab': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({
          ...prefs,
          navOrder: moveItemInList(prefs.navOrder, cmd.tab, cmd.direction),
        });
        applied.push(cmd.label);
        break;
      }
      case 'toggle_overview_card': {
        const prevCards = loadStored<Partial<Record<OverviewCardKey, boolean>>>(
          'bh_overview_cards',
          {}
        );
        saveStored('bh_overview_cards', { ...prevCards, [cmd.card]: cmd.visible });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
        }
        applied.push(cmd.label);
        break;
      }
      case 'move_overview_card': {
        const prefs = loadUiLayoutPrefs();
        saveUiLayoutPrefs({
          ...prefs,
          overviewCardOrder: moveItemInList(prefs.overviewCardOrder, cmd.card, cmd.direction),
        });
        applied.push(cmd.label);
        break;
      }
      case 'reset_ui_layout':
        resetUiLayoutPrefs();
        applied.push(cmd.label);
        break;
      case 'navigate':
        handleSelectTab(cmd.tab);
        setAiAssistantOpen(false);
        applied.push(cmd.label);
        break;
      case 'open_tool':
        setAiAssistantOpen(false);
        if (cmd.tool === 'customize_studio') {
          setCustomizeStudioOpen(true);
        } else if (cmd.tool === 'settings') {
          setSettingsInitialTab('company');
          setSettingsModalOpen(true);
        } else if (cmd.tool === 'sync_settings') {
          setSettingsInitialTab('p2p');
          setSettingsModalOpen(true);
        } else if (cmd.tool === 'backup_settings') {
          setSettingsInitialTab('backup');
          setSettingsModalOpen(true);
        } else if (cmd.tool === 'theme_settings') {
          setSettingsInitialTab('profile');
          setSettingsModalOpen(true);
        } else if (cmd.tool === 'audit_log') {
          setAuditLogOpen(true);
        } else if (cmd.tool === 'calculator') {
          setCalculatorOpen(true);
        } else if (cmd.tool === 'time_machine') {
          setTimeMachineOpen(true);
        } else if (cmd.tool === 'system_health') {
          setSystemHealthOpen(true);
        } else if (cmd.tool === 'reconcile') {
          setReconcileOpen(true);
        } else if (cmd.tool === 'quick_search') {
          setQuickSearchOpen(true);
        } else if (cmd.tool === 'offline_queue') {
          setOfflineQueueOpen(true);
        } else if (cmd.tool === 'new_journal') {
          if (!assertCanMutate('create_voucher')) break;
          setEditingJournal(null);
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
        } else if (cmd.tool === 'new_invoice') {
          if (!assertCanMutate('issue_invoice')) break;
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
        }
        applied.push(cmd.label);
        break;
      case 'run_sync': {
        await syncManager.runHealthCheckAndSync({ syncIfConfigured: true });
        applied.push('همگام‌سازی و تست زنده انجام شد');
        break;
      }
      case 'finalize_drafts': {
        const finalizedCount = handleFinalizeAllDrafts();
        applied.push(`${toPersianDigits(finalizedCount)} سند پیش‌نویس قطعی شد`);
        break;
      }
      case 'create_voice_draft': {
        const { draft } = cmd;
        if (draft.kind === 'invoice') {
          if (!assertCanMutate('issue_invoice')) break;
          const subtotal = Math.round(draft.quantity * draft.unitPriceIrr);
          const vatAmount = Math.round(subtotal * 0.1);
          const grandTotal = subtotal + vatAmount;
          const fyCode = normalizeFiscalYearCode(company.fiscalYear);
          const activePrefix = invoiceSettings.invoicePrefix || `INV-${fyCode}-`;
          const invNum = generateNextInvoiceNumber(activePrefix, invoices.length + 1);
          issueInvoiceWithAccounting(
            {
              id: `inv-ai-${Date.now()}`,
              invoiceNumber: invNum,
              moadianTaxId: `A${fyCode}0928${Math.floor(1000 + Math.random() * 8999)}`,
              moadianType: 'type1',
              moadianPattern: '1_sale',
              invoiceType: 'sale',
              partyName: draft.partyName,
              warehouse: 'انبار مرکزی FIFO',
              date: getTodayShamsi(),
              dueDate: `${toPersianDigits(fyCode)}/12/29`,
              subtotal,
              discountAmount: 0,
              vatAmount,
              amount: grandTotal,
              paidAmount: 0,
              creditAmount: grandTotal,
              currencyCode: 'IRR',
              exchangeRate: 1,
              daysOverdue: 0,
              status: 'پیش‌نویس',
              paymentTerms: 'ثبت خودکار با فرمان هوشمند AI',
              items: [
                {
                  id: `it-ai-${Date.now()}`,
                  sku: 'AI-CHAT',
                  productName: draft.productOrDescription,
                  cartonCount: draft.cartons,
                  quantity: draft.quantity,
                  unit: 'کیلوگرم',
                  unitPrice: draft.unitPriceIrr,
                  discountPct: 0,
                  vatPct: 10,
                  lineTotal: grandTotal,
                },
              ],
            },
            `فاکتور ${invNum} به صورت خودکار توسط دستیار هوشمند صادر شد.`
          );
        } else {
          if (!assertCanMutate('create_voucher')) break;
          const docNum = generateNextDocNumber(journals);
          const entry: JournalEntry = {
            id: `j-ai-${Date.now()}`,
            docNumber: docNum,
            date: getTodayShamsi(),
            description: draft.productOrDescription,
            accountCode: draft.accountCode || '70204',
            accountName:
              draft.accountCode === '10201'
                ? 'بانک ملت — جاری ۲۴۸۹'
                : 'هزینه‌های عمومی و بازرگانی',
            partyName: draft.partyName,
            voucherType: 'عمومی',
            debit: draft.totalIrr,
            credit: 0,
            status: 'پیش‌نویس',
            lineItems: [
              {
                accountCode: draft.accountCode || '70204',
                accountName: 'سرفصل ثبت‌شده توسط دستیار هوشمند',
                description: draft.productOrDescription,
                debit: draft.totalIrr,
                credit: 0,
              },
              {
                accountCode: '10201',
                accountName: 'بانک ملت — جاری ۲۴۸۹',
                description: draft.productOrDescription,
                debit: 0,
                credit: draft.totalIrr,
              },
            ],
          };
          setJournals((prev) => [entry, ...prev]);
        }
        applied.push(cmd.label);
        break;
      }
      case 'create_crm_lead': {
        const prevLeads = loadCrmLeads();
        const newLead = {
          id: `lead-ai-${Date.now()}`,
          code: `LD-${101 + prevLeads.length}`,
          name: cmd.leadName.trim(),
          company: cmd.leadCompany?.trim() || '',
          phone: cmd.leadPhone?.trim() || '',
          email: '',
          city: cmd.leadCity?.trim() || 'تهران',
          source: 'سایر' as const,
          stage: 'new' as const,
          estimatedValueIrr: Math.max(0, Math.round(cmd.estimatedValueIrr || 0)),
          probabilityPct: 25,
          owner: userPrefs.displayName || 'دستیار هوشمند',
          nextFollowupDate: getTodayShamsi(),
          notes: 'ثبت‌شده مستقیم از طریق دستیار هوشمند',
          createdAt: getTodayShamsi(),
        };
        saveCrmLeads([newLead, ...prevLeads]);
        appendAudit(
          'ثبت سرنخ CRM با دستیار هوشمند',
          'CRM و اشخاص',
          `${newLead.code} - ${newLead.name}`
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
        }
        applied.push(cmd.label);
        break;
      }
      case 'create_support_ticket': {
        const prevTickets = loadSupportTickets();
        const newTicket = {
          id: `tkt-ai-${Date.now()}`,
          ticketNumber: `TK-${1001 + prevTickets.length}`,
          partyName: cmd.ticketPartyName.trim() || 'مشتری عمومی',
          warrantyCovered: cmd.ticketType === 'گارانتی',
          type: cmd.ticketType ?? ('فنی' as const),
          priority: cmd.ticketPriority ?? ('عادی' as const),
          status: 'باز' as const,
          subject: cmd.ticketSubject.trim(),
          description: 'ثبت‌شده مستقیم از طریق دستیار هوشمند',
          owner: userPrefs.displayName || 'پشتیبانی',
          notes: [],
          createdAt: getTodayShamsi(),
        };
        saveSupportTickets([newTicket, ...prevTickets]);
        appendAudit(
          'ثبت تیکت پشتیبانی با دستیار هوشمند',
          'خدمات پس از فروش',
          `${newTicket.ticketNumber} - ${newTicket.subject}`
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
        }
        applied.push(cmd.label);
        break;
      }
      case 'create_reorder_pr': {
        const state = loadProcurementState();
        const runout = computeInventoryRunoutForecast(inventory, invoices).filter(
          (r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار'
        );
        if (runout.length === 0) {
          showToast('همه کالاها در سطح موجودی ایمن هستند و نیازی به درخواست خرید نیست.');
          break;
        }
        const prNumber = `PR-AI-${toPersianDigits(100 + state.requisitions.length + 1)}`;
        const newPr = {
          id: `pr-ai-${Date.now()}`,
          prNumber,
          date: getTodayShamsi(),
          neededDate: getTodayShamsi(),
          department: 'دستیار هوشمند و BI',
          notes: 'ایجادشده خودکار از روی تحلیل سرعت مصرف و نقطه سفارش',
          status: 'باز' as const,
          items: runout.map((r) => ({
            sku: r.sku,
            productName: r.name,
            qty: Math.max(1, r.suggestedReorderQty),
            unit: r.unit,
          })),
        };
        saveProcurementState({ ...state, requisitions: [newPr, ...state.requisitions] });
        appendAudit(
          'ایجاد درخواست خرید PR با دستیار هوشمند',
          'خرید و تدارکات',
          `${prNumber} (${newPr.items.length} قلم)`
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
        }
        applied.push(`${prNumber} با ${toPersianDigits(newPr.items.length)} کالا ثبت شد`);
        break;
      }
      case 'add_custom_field': {
        const schema = loadCustomSchemaState();
        const key = sanitizeFieldKey(cmd.fieldLabel);
        if (schema.fields.some((f) => f.entity === cmd.fieldEntity && f.key === key)) {
          showToast(`فیلد «${cmd.fieldLabel}» قبلاً در این بخش تعریف شده است.`);
          break;
        }
        const field = {
          id: `cf-ai-${Date.now()}`,
          entity: cmd.fieldEntity,
          key,
          label: cmd.fieldLabel.trim(),
          type: cmd.fieldType ?? ('text' as const),
          required: false,
        };
        saveCustomSchemaState({ ...schema, fields: [field, ...schema.fields] });
        appendAudit(
          'افزودن فیلد سفارشی با دستیار هوشمند',
          'تنظیمات No-Code',
          `${cmd.fieldEntity}: ${field.label}`
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
        }
        applied.push(cmd.label);
        break;
      }
      case 'open_settings_tab': {
        setAiAssistantOpen(false);
        setSettingsInitialTab(cmd.settingsTab);
        setSettingsModalOpen(true);
        applied.push(cmd.label);
        break;
      }
      case 'export_report': {
        const res = await exportErpModuleToXlsx(cmd.reportKind, {
          company,
          parties,
          invoices,
          inventory,
          cheques,
          currentRole: role,
        });
        appendAudit(
          'خروجی اکسل با دستیار هوشمند',
          'گزارش‌ها',
          `${AI_EXPORT_REPORT_LABELS[cmd.reportKind]} (${res.filename})`
        );
        applied.push(cmd.label || `دانلود اکسل: ${AI_EXPORT_REPORT_LABELS[cmd.reportKind]}`);
        break;
      }
    }
  }

  if (applied.length > 0) {
    playAudioCue('success', audioEnabled);
    showToast(`فرمان دستیار هوشمند اعمال شد: ${applied[0]}`);
  }
  return applied;
}
