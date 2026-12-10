import { render, renderHook, screen, within } from '@testing-library/react';
import { FinancialDashboard } from '@/app/(protected)/dashboard/finanzas/components/financial-dashboard';
import { useFinancialAnalytics } from '@/hooks/use-financial-analytics';
import type { FinancialRecord } from '@/types';

jest.mock('recharts', () => new Proxy({}, { get: (_, key) => key === '__esModule' ? true : () => null }));

const record = (id: string, date: string, amount: number): FinancialRecord => ({
  id, date, amount, type: 'income', categoryId: 'rent', category: 'Renta',
  description: '', isDeleted: false, createdAt: date,
});
const range = { from: new Date(2025, 9, 15), to: new Date(2025, 11, 3) };

test('la tendencia mensual respeta el rango seleccionado, incluso el último día y años anteriores', () => {
  const records = [
    record('before', '2025-10-14', 500),
    record('first', '2025-10-15', 25),
    record('last', '2025-12-03T21:30:00', 35),
    record('after', '2025-12-04', 900),
    { ...record('deleted', '2025-11-10', 200), isDeleted: true },
  ];
  const { result } = renderHook(() => useFinancialAnalytics(records, [], [], range));
  expect(result.current.operationalIncome).toBe(60);
  expect(result.current.cashFlowAnalysis.map(({ period, income }) => [period, income]))
    .toEqual([['oct 25', 25], ['nov 25', 0], ['dic 25', 35]]);
});

test('si el rango no tiene movimientos no se muestra una gráfica con ejes vacíos', () => {
  function Fixture() {
    const analytics = useFinancialAnalytics([record('outside', '2025-12-04', 50)], [], [], range);
    return <FinancialDashboard analytics={analytics} />;
  }
  render(<Fixture />);
  const trend = screen.getByRole('heading', { name: 'Tendencia financiera' }).closest('section')!;
  expect(within(trend).getByText('Sin movimientos para graficar en el período seleccionado.')).toBeInTheDocument();
  expect(within(trend).queryByText(/arrastra/i)).not.toBeInTheDocument();
});
