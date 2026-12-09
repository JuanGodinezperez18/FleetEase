import { differenceInCalendarMonths, eachMonthOfInterval, format, startOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import { infallibleNormalizeDate } from '@/lib/date-utils';
import {
  calculateFinancialReconciliation,
  categoryIdsByAffects,
  filterRecordsByDateRange,
} from '@/lib/financial-metrics';
import type { FinancialCategory, FinancialRecord } from '@/types';

export function buildMonthlyReportTrends(
  records: FinancialRecord[],
  range: { from: Date; to: Date },
  categories: FinancialCategory[] = [],
) {
  const deposits = categoryIdsByAffects(categories, 'security_deposit');
  const refunds = new Set(categories
    .filter(c => c.type === 'expense' && c.name.trim().toLowerCase() === 'devolución de depósito')
    .map(c => c.id));
  const buckets = new Map<string, { month: Date; records: FinancialRecord[] }>();
  for (const record of filterRecordsByDateRange(records, range)) {
    const date = infallibleNormalizeDate(record.date);
    if (!date) continue;
    const month = startOfMonth(date);
    const key = format(month, 'yyyy-MM');
    const bucket = buckets.get(key) ?? { month, records: [] };
    bucket.records.push(record);
    buckets.set(key, bucket);
  }
  const summaries = new Map([...buckets].map(([key, bucket]) =>
    [key, calculateFinancialReconciliation(bucket.records, deposits, refunds)] as const));
  if (![...summaries.values()].some(summary => summary.includedRecords.length > 0)) return [];

  // Keep normally empty months visible, without allocating a huge series if
  // a user types an extremely wide date range in the browser's date picker.
  const months = differenceInCalendarMonths(range.to, range.from) < 120
    ? eachMonthOfInterval({ start: range.from, end: range.to })
    : [...buckets.values()].map(bucket => bucket.month).sort((a, b) => a.getTime() - b.getTime());
  return months.map(month => {
    const key = format(month, 'yyyy-MM');
    const summary = summaries.get(key);
    return {
      key,
      month: format(month, 'MMM yy', { locale: es }),
      income: summary?.totalIncome ?? 0,
      expenses: summary?.totalExpenses ?? 0,
      netProfit: summary?.netProfit ?? 0,
    };
  });
}
