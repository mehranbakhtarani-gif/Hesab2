# PRESENTATION — Hesab2 UI Design & Interaction Specification

**Document type:** Canonical design-tool handoff (Design Brief + UI Specification)  
**Repository:** mehranbakhtarani-gif/Hesab2  
**Baseline reviewed:** main branch, 2027-01-01  
**Audience:** product designers, Google Stitch, Figma, Canva, UI-generation tools, frontend engineers  
**Language and locale:** Persian-first, right-to-left (RTL), Iranian accounting conventions

## 1. Purpose and authority

This document describes the existing Hesab2 accounting/ERP product as the source of truth for its user-facing capabilities. Use it to redesign or generate a complete, coherent interface for the same product. It is not permission to simplify the accounting system, remove modules, invent workflows, or replace business rules with visual assumptions.

The current application is a React + TypeScript + Vite web/PWA application. The UI uses modular workspaces, a shared authenticated shell, lazy-loaded workspaces, persistent navigation preferences, local storage/IndexedDB-backed data and synchronization facilities. The source code, domain types, existing forms, handlers and tests remain authoritative whenever this document does not enumerate a detail.

**Evidence inspected:** src/App.tsx; src/ui/AuthenticatedAppShell.tsx; src/ui/shell/lazyWorkspaces.ts; src/ui/pages/*Workspace.tsx; src/ui/components/DesktopSidebar.tsx; src/ui/components/HeaderBar.tsx; src/ui/components/WorkspaceTabsBar.tsx; src/core/domain/types.ts; src/core/domain/accountingData.ts; src/core/domain/accountingCore.ts; src/core/services/enterpriseEngines.ts; src/core/storage/*; src/core/sync/*; src/ui/theme/tokens.css; src/core/__tests__/*.

When a requested field, column, calculation, action, status, or permission is not explicitly described here, inspect the matching source type and implementation before drawing it. Do not fill gaps with invented business semantics.

## 2. Product definition and design goals

Hesab2 is a comprehensive company accounting and operations application, not a generic finance dashboard. It combines accounting records, sales and purchase documents, inventory and warehouse operations, treasury, parties/CRM, reports, enterprise operations, controls, and system configuration.

The interface must optimize for:
- accurate, fast, auditable accounting work;
- dense information presentation without visual clutter;
- rapid data entry with keyboard, barcode-scanner and touch support where implemented;
- traceability from summary figures to source documents;
- clear separation of draft, posted, pending, failed, and conflicting states;
- role-aware access without hiding the existence of important controls from authorized users;
- robust desktop workflows and usable mobile/tablet adaptations;
- Persian-first RTL presentation and Jalali date entry/display;
- offline operation and understandable synchronization status;
- configurable appearance without changing accounting behavior.

Do not turn the product into a marketing site, social app, or decorative dashboard. Motion must explain state changes or improve navigation; decorative animations that delay accounting work are prohibited.

## 3. Global application shell

### 3.1 Authentication and locked state

The unauthenticated/locked surface is a dedicated login gate, not the main workspace with disabled controls. It displays the configured company title, a secure access flow and the current theme choice. The app supports a device-scoped encrypted vault/session model. Design states for initial device enrollment, returning device unlock, invalid credential, processing, successful unlock, and recoverable vault hydration failure. Do not expose secrets, recovery material, raw keys, or sensitive local storage values.

After successful authentication, show a short restrained transition into the workspace. Locking the session must return to the protected gate and conceal sensitive workspace content.

### 3.2 Authenticated shell

Use a persistent shell containing:
- company identity and active fiscal year;
- current operator identity and role;
- connection state and synchronization state;
- pending offline operation count and conflict indicator;
- global search / quick search;
- command/action palette;
- notification center;
- theme and display preferences;
- quick accounting actions;
- main navigation and workspace tabs;
- page content region;
- global modal/drawer/feedback layer.

The desktop shell supports a vertical sidebar/rail and a top-navigation layout mode. The user can pin/unpin the sidebar, pin/reorder modules, search modules, show all modules, revisit recent modules, and keep a limited set of workspace tabs open. Do not design these as static decoration; preserve their functional states.

### 3.3 Primary navigation groups

Keep these groups and module identifiers recognizable:

| Group | Modules |
|---|---|
| Financial core and books | overview, ledger, accounts, currencies, finance-ops |
| Sales, commerce and warehouse | invoices, parties, inventory, commercial, warehouse-crm |
| Assets, enterprise and reports | assets, corporate, enterprise-suite, reports |
| Controls and system | audit, studio, settings |

The current NavTab model also includes all 17 identifiers: overview, ledger, invoices, inventory, assets, parties, reports, accounts, currencies, audit, commercial, corporate, finance-ops, warehouse-crm, studio, enterprise-suite, settings. Preserve these IDs when mapping UI actions to the existing application.

Module access is role-dependent. Existing roles include chief accountant, CFO, warehouse operator, and auditor. The source permission map is authoritative. Never infer authorization from a hidden button or client-side presentation alone.

### 3.4 Header and global controls

The header may expose:
- active company and company switching/creation;
- fiscal year;
- operator/profile and role switching protected by PIN confirmation;
- currency unit switch (IRR / IRT);
- compact/comfortable table density;
- privacy blur;
- notifications and mark-all-read;
- quick search and action palette;
- offline guide and offline queue;
- audit log;
- calculator;
- time-machine/history view;
- system health;
- keyboard shortcut help and onboarding;
- mobile quick entry;
- AI assistant and page-aware analysis;
- encrypted backup;
- sync settings and conflict resolution;
- theme, contrast, font scale, navigation layout and full-width content;
- customization studio.

Only render controls supported by the actual source capability. Disabled states must explain the reason where safe.

## 4. Page and module catalogue

Treat each module as a full workspace with its own page title, primary task, filters, data region, actions, and empty/loading/error states. Preserve existing secondary tabs and modals from the corresponding source file.

### 4.1 Overview — overview

Purpose: company-wide operational and financial overview.

Design sections for current-period financial indicators, cash-flow and bank summaries, sales/purchase activity, receivable/payable risk, inventory alerts, pending documents, operational exceptions and smart risk alerts where returned by the existing overview calculations. Each metric must show its period, currency/unit, comparison basis if present, and a path to the relevant source workspace. Never fabricate a KPI or compute it in the presentation layer.

Support date/fiscal-year context, compact charts, alert lists, recent activity, and responsive cards. A chart must have a textual/table equivalent for accessibility and auditability.

### 4.2 General ledger and journals — ledger

Purpose: journal entry management, review, and ledger inspection.

Include the journal list and the existing journal creation/edit/review surfaces. The journal-entry form must be generated from the actual JournalEntry and journal-line types and current form implementation. At minimum, the design must make the following accounting concepts explicit where present in the model: document number, Jalali date, description/memo, status, line items, account selection, line description, debit, credit, party dimension, cost center and project dimension.

The line-entry grid must support multiple rows, keyboard navigation, exact monetary input, running debit/credit totals, imbalance indication, validation messages, and a clear balanced/unbalanced state. Do not allow visual controls to silently alter a posted journal. Reverse/renumber/undo and approval workflows must retain the confirmation and permission behavior of the source.

Show journal lifecycle and source references. Drafts, posted entries, closing entries, reversed entries, and any other statuses must use the exact source semantics.

### 4.3 Sales and purchase invoices — invoices

Purpose: create, inspect, filter, settle, print, import and analyze invoices.

Preserve the existing invoice composer, saved draft recovery, invoice inspector, invoice summary, aging strip, sales pipeline, compare, consolidated statement, mixed settlement, and customer-send/print flows where implemented.

The invoice form and table must use the exact InvoiceRecord, company settings, invoice settings and related types. The source includes invoice numbering, invoice type, party/customer or supplier association, item lines, quantity and unit conversions, pricing tiers, discounts/tax fields when present, totals, currency, payment/settlement information, due dates, references and status. Inspect the exact model and form before choosing each field; this list is a semantic guide, not permission to invent fields.

Provide list filters, sorting, column customization, totals, aging buckets, outstanding balances, saved filters, bulk Excel/CSV import/export, barcode-assisted item selection, invoice print preview, customer sharing and action menus. Distinguish sales and purchase document flows according to source behavior. Never calculate invoice totals in UI code.

### 4.4 Inventory and warehouse — inventory

Purpose: item catalogue, stock visibility and warehouse movement.

Use exact InventoryItem, WarehouseMovement, FIFO layer, category, serial/lot and permissions contracts. The interface should support item search, category and warehouse filters, stock-by-warehouse visibility, stock movement history, stock intake/issue/transfer, stocktake/adjustment, price updates, import/export, product images, barcode scanning, unit conversion, serial/lot traceability, and custom fields where enabled.

Movement entry must preserve the implemented movement types and source/target warehouse requirements. Quantity, cartons, bobbins, unit cost and reference document are shown only where applicable to the selected item and operation. Show negative/low stock and locked-period warnings only when returned by domain rules.

### 4.5 Treasury, cheques, currencies and fixed assets — assets

Purpose: cash and bank accounts, cheque lifecycle, foreign currency rates/revaluation, and fixed assets.

Preserve the existing sub-tabs for cheques, currencies and fixed assets. Include cash-account registry, bank transactions, bank reconciliation, cheque maturity calendar/timeline, due alerts, endorsement, cheque print, average maturity, reminders, foreign exchange revaluation, and fixed-asset register/details where implemented.

Cheque forms and tables must follow ChequeItem and Sayadi ID validation. Do not invent cheque lifecycle statuses. Display issue/due dates, party, bank/account, amount, identifier, status, related invoice/document and reminders only where the actual type provides them. Bank reconciliation must show matched/unmatched items and reconciliation difference without recomputing accounting rules in the UI.

Fixed assets must follow FixedAsset exactly; show acquisition, useful-life/depreciation, disposal and accounting fields only if present in the source model.

### 4.6 Parties, customers, suppliers and CRM — parties

Purpose: maintain counterparties and follow up balances and relationships.

Support customer, vendor, both, and broker party types as defined in the source. Use exact PartyRecord fields. The source workspace includes party summaries, statements, receivables follow-up, broker commission settlement, credit-risk profile, CRM pipeline, support tickets, customer/supplier portal, price tiers, custom fields and role-aware field visibility.

The party form should be model-driven. Common concepts include party identity/name, type, contact information, addresses, tax/registration identifiers, opening balance, linked accounts, credit settings, price tier and notes only where supported by PartyRecord. Do not infer requiredness or validation from labels; read the source type and validation logic.

### 4.7 Reports and financial analysis — reports

Purpose: review accounting, financial statements and operational performance.

Preserve report families present in the source: trial balance, balance sheet, profit and loss, cash flow, party ledger, aging, consolidated reporting, ABC analysis, commissions, account review, financial ratios, 12-month analytics, tax/seasonal reports and dynamic report builder. Include date range, fiscal year, currency/unit, draft/closing inclusion options and other filters only where supported.

Every report must display its as-of date/range, selected filters, currency, totals, and source/definition. Export/print/share actions must follow the existing PDF, XLSX, CSV, image and auditor-pack paths. Reports are read-only unless the source explicitly provides an action.

### 4.8 Chart of accounts — accounts

Purpose: create and maintain the hierarchical chart of accounts.

Use exact AccountNode fields and existing hierarchy/validation. Show code, title, parent/level, account grouping and attributes only when defined. Provide tree/table views, search, add/edit, import, and safe deletion/deactivation behavior according to source permissions and references. Account hierarchy must be visually legible in RTL; do not infer account type from code prefixes or title text.

### 4.9 Foreign currencies and rates — currencies

Purpose: manage currency rates and currency-related views.

Use the source ForeignCurrencyCode/CurrencyRate definitions and current exchange-rate service behavior. The existing currency set includes IRR, USD, EUR, AED, CNY, TRY and USDT. Display quote direction, effective date/time, source and rate precision exactly as returned. Do not create rates or imply live quotes when unavailable.

### 4.10 Audit and integrity — audit

Purpose: provide audit trail, integrity review and traceable control findings.

Use existing audit log and integrity-audit outputs. Show event time, actor, action, target/reference, result and details only where available. Support filters, detail inspection, export/auditor pack and integrity findings. Preserve read-only/auditor permissions and avoid exposing secret material.

### 4.11 Commercial — commercial

Purpose: purchasing and supplier/commercial workflows.

The source includes procurement RFQ and purchase-order/supplier panels. Preserve RFQ, supplier comparison, purchase order and supplier context only to the extent implemented in the repository. Use existing procurement state/contracts; do not invent approval stages, vendor scoring formulas or purchasing fields.

### 4.12 Corporate operations — corporate

Purpose: corporate and enterprise operations exposed through the corporate module and related panels. The source includes Holoo-compatible corporate functionality and specialized enterprise panels. Discover exact sub-tabs from the current mode implementation before generating detailed screens. Do not turn the module into a generic HR/CRM template.

### 4.13 Finance operations — finance-ops

Purpose: financial operations beyond journal entry.

The source OperationsWorkspaces component includes petty cash, recurring vouchers, bank loans/installments and fiscal-year closing. Design each as a distinct task panel with exact forms and state transitions. Petty cash supports fund creation/update, replenish/spend with reason; recurring vouchers support create/update/delete, active toggle and execution; loans support installment payment; fiscal closing selects the next fiscal year and must clearly warn about irreversible/period-lock effects according to actual behavior.

### 4.14 Warehouse CRM and production operations — warehouse-crm

Purpose: specialized warehouse and production workflow.

The source OperationsWorkspaces includes dye lots, warehouse slips, BOM formulas and production execution; other modules may appear in the warehouse CRM mode. Preserve the exact fields and actions from DyeLotRecord, WarehouseSlipRecord and BomFormulaRecord. Dye lot status changes and rework cost, slip status toggles, BOM batch count and target warehouse must be represented where the source uses them. Do not invent manufacturing steps or quality states.

### 4.15 Customization studio — studio

Purpose: configure the interface and selected application presentation settings.

Preserve theme presets, accent, layout, density, navigation preferences, icons, motion level, atmosphere, font scale, high contrast, column visibility/order, full-width mode and device-scoped preferences where implemented. The studio must change presentation preferences only; it must never change accounting calculations or stored business facts.

### 4.16 Enterprise suite — enterprise-suite

Purpose: access enterprise-level workflows and specialized modules. The source includes a dedicated EnterpriseSuiteWorkspace and enterprise-plus engines. Inspect its actual panels and contracts before rendering detailed sub-pages. Do not fabricate screens from the module name alone.

### 4.17 Settings — settings

Purpose: profile, company, fiscal, security, synchronization, backup, permissions and UI preferences.

Preserve existing settings tabs and modal behavior. Include profile/operator, company registry, fiscal year, currency unit, invoice print configuration, roles/permissions, local vault/device settings, synchronization modes, encrypted backup/restore, P2P settings, custom schema/RBAC, notifications and appearance only where implemented. Sensitive security operations require explicit confirmation and clear recovery messaging.

## 5. Global component and interaction inventory

Use a consistent component system for:
- primary, secondary, destructive, quiet and icon-only buttons;
- text, search, numeric, percentage, currency, date, date-range, select, multiselect and textarea inputs;
- exact monetary input component;
- data tables with sort, filter, column visibility/order, pagination/windowing, row selection, totals and responsive treatment;
- hierarchical account trees;
- status badges with text labels (never color alone);
- tabs, workspace tabs, breadcrumbs and page headers;
- cards, KPI tiles, charts and compact sparklines;
- confirmation dialogs, modal sheets, drawers, popovers and context menus;
- toast stack, inline validation, banners and action receipts;
- empty, loading, skeleton, offline, permission-denied, stale, error and conflict states;
- print preview and document sheets;
- bulk import mapping/preview/error report;
- audit-detail and source-document drilldown.

Every visible action needs a real action contract. Preserve exact source handler semantics. Destructive, posting, reversing, fiscal closing, restoring backups, bulk price changes and other high-impact actions require the confirmation behavior already present in source. Avoid fake buttons and non-functional decorative controls.

## 6. Field, table and form contract

1. Treat TypeScript domain interfaces and the current form handlers as the canonical field registry.
2. Never add a field because it is common in another accounting package.
3. Never omit a field simply because a design tool finds it visually inconvenient.
4. For every form field, document: source property, Persian label, data type, requiredness, allowed values, formatting, validation source, editable/read-only rule, default source, dependent visibility and error message.
5. For every table, document: source property, column label, value formatting, sortability, filterability, alignment, totals behavior, visibility by role and mobile priority.
6. Preserve all secondary dimensions and references. Do not collapse party, cost center, project, warehouse, currency, serial/lot, or source-document references into a generic notes field.
7. Preserve exact amount precision and date validation from domain functions.
8. Distinguish stored value, formatted display value and user-entered localized value.
9. A form generated from a partial type excerpt is not complete. Inspect the full interface and source component before finalizing the field list.

## 7. Accounting and localization rules

- Default interface language: Persian. Set document direction to RTL at the application root; isolate LTR content such as codes, identifiers, emails, URLs and numeric tokens with directional isolation.
- Use Persian labels and locally bundled fonts. The current theme bundles Vazirmatn font files locally; do not rely on an external font CDN.
- Use Jalali dates for user-facing accounting dates. Preserve source date validation and normalized canonical representation. Date pickers must support keyboard input, invalid-date feedback, range selection and fiscal-year context.
- Support Persian and Latin digit input where the source normalizes both. Display Persian digits consistently in Persian labels, but preserve exact machine identifiers.
- IRR and IRT are distinct display units in the current UI. Never silently multiply/divide stored values or change accounting currency by switching the display unit.
- Monetary values must use exact domain calculations, not JavaScript floating-point arithmetic in the presentation. Show currency/unit and scale. Negative values, debit/credit balances, zero and missing values must remain distinguishable.
- Debit and credit are separate accounting sides. Do not use a generic signed amount if the source provides debit and credit separately.
- Keep account codes, invoice numbers, cheque IDs and other identifiers copyable and unmodified.
- Format percentages, quantities, exchange rates and dates using the source formatter functions where available.

## 8. Visual design system

The existing token file defines a light/dark Material-inspired surface system with an Aura theme. Preserve the role-based color semantics rather than hardcoding color per component.

Current token anchors include:
- primary light: #3525CD;
- primary dark: #6760FD;
- tertiary/cyan accent: #4CB8DA;
- Aura mint: #6EE7B7;
- dark ink: #0B1C30;
- light surface: #F3F6FF;
- dark surface: #0E1322;
- success, warning and error semantic roles already defined in tokens.css.

The app currently supports light, dark and aura theme modes. Use the actual CSS token names and values from src/ui/theme/tokens.css as the implementation source. The values above are anchors, not a replacement for the full token file.

Visual direction:
- professional, precise, calm and information-dense;
- restrained surfaces, clear hierarchy and strong numeric legibility;
- rounded cards and controls consistent with existing radius tokens;
- avoid excessive glass effects, gradients, glowing outlines or large empty hero areas;
- use semantic status colors only for status;
- use a consistent icon family and stable icon metaphors;
- tabular numerals for monetary values, quantities and codes;
- maintain consistent row height and alignment across accounting tables.

Typography: Vazirmatn is the current bundled family. Use a disciplined type scale with clear title, section, body, label, helper and numeric styles. Never shrink critical financial values below comfortable reading size.

Spacing: define a coherent 4-point base scale. Use compact density for large ledgers and comfortable density for data-entry forms; preserve the user preference.

## 9. Motion and feedback

Motion exists through Motion primitives and user preferences. Respect motion levels full, subtle and off, and the platform reduced-motion preference. Use motion only for:
- workspace transitions;
- opening/closing drawers and dialogs;
- focus/selection feedback;
- successful save/post/restore confirmation;
- list reordering and pinned-tab changes;
- short contextual hints.

Never animate balances as if values were changing in real time unless the data actually updates. Never delay keyboard workflows, form submission or confirmation. Do not use playful or unrelated animations.

## 10. Responsive behavior

Desktop: optimize for multi-column work areas, persistent sidebar, high-density tables, keyboard workflows and wide journal/invoice forms.

Tablet: collapse navigation into a rail or drawer, preserve key table columns, allow horizontal table scrolling with visible row identity, and keep primary actions reachable.

Mobile: use a compact header/dock, bottom sheets for focused entry, stacked summary cards, sticky totals/action bars where already supported, touch-safe controls, swipe-back only when it does not conflict with table gestures, and no hover-only actions. Do not hide essential accounting columns without an alternate detail view.

Support safe areas, portrait/landscape changes, virtual keyboard resizing, and long Persian labels. Avoid horizontal page overflow.

## 11. Offline, synchronization and data-state UX

The current product has local storage/IndexedDB vault facilities, offline queue, synchronization modes, device information, encrypted backup, cloud conflicts and P2P-related settings. Make connectivity and data freshness visible without obstructing work.

Design distinct states for:
- online and synchronized;
- offline with locally available data;
- queued changes awaiting sync;
- sync in progress;
- sync retryable failure;
- version conflict requiring resolution;
- encrypted backup available/stale/missing;
- local vault locked or hydration failed.

Conflict resolution must show the conflicting record/context and the actual supported resolution choices. Do not imply that every offline action is centrally accepted. Do not claim an operation has reached the server until the sync result confirms it.

Offline screens must not depend on network-loaded fonts, icons or essential assets. Preserve the current locally bundled font strategy.

## 12. Accessibility, security and privacy

- Keyboard access for navigation, forms, grids, dialogs and menus.
- Visible focus indicators and logical RTL focus order.
- Semantic labels, accessible names, table headers and status announcements.
- WCAG AA contrast as a minimum target.
- Reduced-motion support and no color-only status communication.
- Touch targets sized for mobile use.
- Privacy blur must not replace authorization.
- Never expose passwords, PINs, cryptographic keys, tokens, backup secrets or sensitive raw payloads.
- Do not put secrets into tool-generated mockups, sample records or screenshots.
- Avoid production-looking fabricated financial data. Use clearly marked synthetic placeholders only in isolated design mockups, never in production seed data.

## 13. Design-tool output requirements

Generate a complete, consistent design system and the full module/page set described above. Include:
1. application shell and navigation states;
2. login/lock/unlock states;
3. desktop, tablet and mobile variants;
4. overview and every module workspace;
5. forms, tables, filters, drawers, dialogs and menus;
6. loading, empty, validation, error, offline, conflict and permission states;
7. theme variants and accessibility/reduced-motion variants;
8. reusable components with named variants and auto-layout/constraints;
9. realistic Persian labels and RTL content, with clearly synthetic non-production data only where a visual sample is essential.

Do not implement backend logic, accounting calculations, persistence or authorization in the design file. Do not rename domain identifiers or invent routes, fields, states, reports or business rules. If an element cannot be tied to a source implementation or domain type, mark it as “requires product/engineering confirmation” rather than presenting it as implemented.

## 14. Acceptance checklist

- [ ] All 17 NavTab modules are represented or explicitly marked as source-confirmation-required.
- [ ] Role-aware navigation and permission states are included.
- [ ] Existing global shell, tabs, sidebar and quick actions are represented.
- [ ] Journal, invoice, inventory, party, treasury, report and operational workflows preserve source semantics.
- [ ] All form fields and table columns are verified against source types and handlers.
- [ ] Persian RTL, Jalali dates, Persian/Latin digit handling, IRR/IRT and debit/credit presentation are correct.
- [ ] Offline, queue, synchronization, conflict and encrypted backup states are included.
- [ ] Theme, density, navigation, contrast, privacy and motion preferences are represented.
- [ ] Responsive and keyboard-accessible behavior is specified.
- [ ] No accounting logic, data field, permission or workflow has been invented or removed.
