import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FinancialDashboard } from '@/app/(protected)/dashboard/finanzas/components/financial-dashboard';
import { useFinancialAnalytics } from '@/hooks/use-financial-analytics';

jest.mock('recharts', () => new Proxy({}, { get: (_, key) => key === '__esModule' ? true : () => null }));

const maintenance = { name: 'Mantenimiento preventivo de unidades', value: 84500 };
const fuel = { name: 'Combustible', value: 9250 };

function Fixture({ categories }: { categories: typeof maintenance[] }) {
  const analytics = useFinancialAnalytics([], [], []);
  return <FinancialDashboard analytics={{ ...analytics, expenseCategories: categories }} />;
}

function legend() {
  const chart = screen.getByRole('heading', { name: 'Gastos por categoría' }).closest('section')!;
  return within(chart);
}

test('la leyenda muestra el nombre y el monto completos antes y después de seleccionar', async () => {
  const user = userEvent.setup();
  render(<Fixture categories={[maintenance, fuel]} />);
  const row = legend().getByRole('button', { name: 'Mantenimiento preventivo de unidades $84,500.00' });
  expect(within(row).getByText('$84,500.00')).toBeInTheDocument();
  row.focus();
  await user.keyboard('{Enter}');
  expect(row).toHaveAttribute('aria-pressed', 'true');
  expect(within(row).getByText('$84,500.00')).toBeInTheDocument();
  await user.keyboard(' ');
  expect(row).toHaveAttribute('aria-pressed', 'false');
  expect(within(row).getByText('$84,500.00')).toBeInTheDocument();
});

test('la selección se conserva por categoría si cambia el orden de los montos', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Fixture categories={[maintenance, fuel]} />);
  await user.click(legend().getByRole('button', { name: /Mantenimiento preventivo/ }));
  const updated = { ...maintenance, value: 8000 };
  rerender(<Fixture categories={[fuel, updated]} />);
  expect(legend().getByRole('button', { name: /Mantenimiento preventivo/ })).toHaveAttribute('aria-pressed', 'true');
  expect(legend().getByRole('button', { name: /Combustible/ })).toHaveAttribute('aria-pressed', 'false');
});
