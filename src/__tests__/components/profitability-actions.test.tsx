import type { ReactNode } from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import ProfitabilityPage from '@/app/(protected)/dashboard/profitability/page';

jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('@/contexts/providers/vehicles-provider', () => ({ useVehicles: () => ({ vehicles: [{ id: 'qa' }] }) }));
jest.mock('@/contexts/providers/finances-provider', () => ({ useFinances: () => ({ financialRecords: [] }) }));
import { DashboardDateProvider, useDashboardDate } from '@/contexts/dashboard-date-context';

jest.mock('@/components/ui/info-tip', () => ({ InfoTip: ({ children }: { children?: ReactNode }) => <div>{children}</div> }));
jest.mock('@/components/dashboard/vehicle-profitability-dashboard', () => ({ VehicleProfitabilityDashboard: () => null }));

it('ofrece accesos directos para ingresos y gastos y no muestra controles sin acción', () => {
  render(<ProfitabilityPage />, { wrapper: DashboardDateProvider });
  expect(screen.getByRole('link', { name: 'Registrar ingreso' })).toHaveAttribute('href', '/dashboard/finanzas/income?new=1');
  expect(screen.getByRole('link', { name: 'Registrar gasto' })).toHaveAttribute('href', '/dashboard/finanzas/expenses?new=1');
  expect(screen.queryByRole('button', { name: 'Personalizar KPIs' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Cambiar periodo/ })).toBeEnabled();
});


it('cuenta siete días incluso con el último día seleccionado hasta medianoche', () => {
  const { result } = renderHook(useDashboardDate, { wrapper: DashboardDateProvider });
  act(() => result.current.setDateRange({
    from: new Date(2026, 10, 9),
    to: new Date(2026, 10, 15, 23, 59, 59, 999),
  }));
  expect(result.current.periodDays).toBe(7);
});

function WeeklyProfitability() {
  const { setDateRange, setDateFilterPreset } = useDashboardDate();
  return (
    <>
      <button onClick={() => {
        setDateFilterPreset('week');
        setDateRange({ from: new Date(2026, 11, 7), to: new Date(2026, 11, 13, 23, 59, 59, 999) });
      }}>Elegir semana de prueba</button>
      <ProfitabilityPage />
    </>
  );
}

it('nombra la semana seleccionada aunque ambas fechas estén en el mes actual', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 10));
  try {
    render(<WeeklyProfitability />, { wrapper: DashboardDateProvider });
    act(() => screen.getByRole('button', { name: 'Elegir semana de prueba' }).click());
    expect(screen.getByText(/período seleccionado \(semana seleccionada · 7 días\)/)).toBeVisible();
  } finally {
    jest.useRealTimers();
  }
});
