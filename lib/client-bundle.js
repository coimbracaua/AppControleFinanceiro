import * as FinanceDomain from './finance-domain.js';
import * as SpreadsheetImport from './spreadsheet-browser.js';
import * as PlanningView from './planning-view.js';
import * as Recurrence from './finance-recurrence.js';
import * as Cards from './finance-cards.js';
import * as CardsView from './cards-view.js';
import * as Subscriptions from './finance-subscriptions.js';
import * as SubscriptionsView from './subscriptions-view.js';
import * as Debts from './finance-debts.js';
import * as DebtsView from './debts-view.js';
import * as Phase4 from './finance-phase4.js';
import * as Phase4View from './phase4-view.js';
import * as Insights from './finance-insights.js';
import * as InsightsView from './insights-view.js';
import * as OFX from './ofx.js';
import * as TxAssist from './tx-assist.js';

Object.assign(globalThis, {
  FinanceDomain,
  SpreadsheetImport,
  PlanningView,
  Recurrence,
  Cards,
  CardsView,
  Subscriptions,
  SubscriptionsView,
  Debts,
  DebtsView,
  Phase4,
  Phase4View,
  Insights,
  InsightsView,
  OFX,
  TxAssist
});
