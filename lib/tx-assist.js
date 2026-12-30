const normal = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const linked = t => ['recurrenceId', 'cardInvoiceId', 'cardRefundId', 'subscriptionId', 'debtId'].some(k => t?.[k] !== undefined);
const EXCLUDED_CATEGORIES = new Set(['Fatura de cartão', 'Estorno de cartão']);
const TYPE_DEFAULTS = {
  expense: ['Alimentação', 'Moradia', 'Transporte', 'Lazer', 'Compras'],
  income: ['Salário', 'Freelance', 'Outros'],
  reserve: ['Reserva'],
  withdraw: ['Reserva'],
  transfer: ['Outros']
};

export function frequentCategories(state, type, defaults = [], limit = 5) {
  if (!Number.isInteger(limit) || limit < 1) return [];
  if (!['expense', 'income'].includes(type)) {
    const fallback = TYPE_DEFAULTS[type] || defaults;
    return [...new Set(fallback)].slice(0, limit);
  }
  const stats = new Map();
  for (const t of state?.transactions || []) {
    if (!t || t.type !== type || !t.category || EXCLUDED_CATEGORIES.has(t.category)) continue;
    const date = t.realizedDate || t.date || '';
    const entry = stats.get(t.category) || { name: t.category, count: 0, latest: '' };
    entry.count++;
    if (date > entry.latest) entry.latest = date;
    stats.set(t.category, entry);
  }
  const ranked = [...stats.values()]
    .sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(item => item.name);
  const pool = [...ranked, ...(TYPE_DEFAULTS[type] || []), ...defaults];
  const result = [];
  const seen = new Set();
  for (const name of pool) {
    if (!name || EXCLUDED_CATEGORIES.has(name) || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
    if (result.length >= limit) break;
  }
  return result;
}

export function suggestFromDescription(state, description, type) {
  if (!['expense', 'income'].includes(type)) return null;
  const norm = normal(description);
  if (norm.length < 2) return null;

  for (const rule of state?.categoryRules || []) {
    if (!rule?.enabled || (rule.type !== 'all' && rule.type !== type)) continue;
    const needle = normal(rule.text);
    if (needle && norm.includes(needle)) {
      return { category: rule.category, account: null, source: 'rule' };
    }
  }

  const eligible = (state?.transactions || [])
    .filter(t => t && t.type === type && !linked(t) && t.category && !EXCLUDED_CATEGORIES.has(t.category))
    .sort((a, b) => String(b.realizedDate || b.date || '').localeCompare(String(a.realizedDate || a.date || '')));

  const exact = eligible.find(t => normal(t.description) === norm);
  if (exact) {
    return { category: exact.category, account: exact.account || null, source: 'history' };
  }
  if (norm.length >= 3) {
    const prefix = eligible.find(t => normal(t.description).startsWith(norm));
    if (prefix) {
      return { category: prefix.category, account: prefix.account || null, source: 'history' };
    }
  }
  return null;
}

export function lastUsedAccount(state, preferredId) {
  const accounts = state?.accounts || [];
  if (preferredId && accounts.some(a => a.id === preferredId)) return preferredId;
  return accounts[0]?.id || '';
}
