import { buildMonthlyReportTrends } from '@/lib/reports/monthly-trends';
import type { FinancialRecord } from '@/types';

const item = (id: string, date: string, amount: number, type: FinancialRecord['type'] = 'income', category = 'Renta semanal'): FinancialRecord => ({
  id, date, amount, type, category, categoryId: 'qa', isDeleted: false, createdAt: date, description: 'QA',
});

test('agrupa solo el rango completo, incluida la última fecha, sin contaminar los meses parciales', () => {
  const records = [
    item('before', '2025-12-14', 100),
    item('start', '2025-12-15', 300),
    item('end', '2026-02-10', 500),
    item('expense', '2026-02-10', 600, 'expense', 'Taller'),
    item('after', '2026-02-11', 1000),
    {...item('deleted', '2026-02-01', 1000), isDeleted: true},
    item('deposit', '2026-02-01', 1000, 'income', 'Depósito en Garantía'),
  ];
  expect(buildMonthlyReportTrends(records, {from: new Date(2025,11,15), to: new Date(2026,1,10,23,59,59,999)}))
    .toMatchObject([
      {key:'2025-12', income:300,expenses:0,netProfit:300},
      {key:'2026-01', income:0,expenses:0,netProfit:0},
      {key:'2026-02', income:500,expenses:600,netProfit:-100},
    ]);
});

test('no fabrica tendencias para intervalos sin actividad conciliada', () => {
  expect(buildMonthlyReportTrends([item('deposit', '2026-02-01', 100, 'income','Depósito en Garantía')],
    {from:new Date(2026,1,1),to:new Date(2026,1,28,23,59)})).toEqual([]);
});
