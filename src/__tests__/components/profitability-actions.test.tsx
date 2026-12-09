import { render, screen } from '@testing-library/react';
import ProfitabilityPage from '@/app/(protected)/dashboard/profitability/page';

jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('@/contexts/providers/vehicles-provider', () => ({ useVehicles: () => ({ vehicles: [{ id: 'qa' }] }) }));
jest.mock('@/contexts/providers/finances-provider', () => ({ useFinances: () => ({ financialRecords: [] }) }));
jest.mock('@/contexts/dashboard-date-context', () => ({ useDashboardDate: () => ({ periodDays: 30 }) }));
jest.mock('@/components/dashboard/vehicle-profitability-dashboard', () => ({ VehicleProfitabilityDashboard: () => null }));

it('ofrece accesos directos para ingresos y gastos y no muestra controles sin acción', () => {
  render(<ProfitabilityPage />);
  expect(screen.getByRole('link', { name: 'Registrar ingreso' })).toHaveAttribute('href', '/dashboard/finanzas/income?new=1');
  expect(screen.getByRole('link', { name: 'Registrar gasto' })).toHaveAttribute('href', '/dashboard/finanzas/expenses?new=1');
  expect(screen.queryByRole('button', { name: 'Personalizar KPIs' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Cambiar periodo/ })).toBeEnabled();
});
