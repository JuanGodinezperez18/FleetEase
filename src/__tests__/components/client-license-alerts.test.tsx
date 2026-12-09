import { fireEvent, render, screen, within } from '@testing-library/react';
import { ClientDashboard } from '@/app/(protected)/dashboard/clients/components/client-dashboard';
import type { ClientMetric } from '@/hooks/use-client-analytics';
import type { Client } from '@/types';

jest.mock('recharts', () => {
  const Empty = () => null;
  return { BarChart: Empty, Bar: Empty, XAxis: Empty, YAxis: Empty, Tooltip: Empty, ResponsiveContainer: Empty, Cell: Empty };
});

it('muestra el total real, separa vencidas y ordena hoy antes que el resto', () => {
  const ids = ['vencida', 'cinco', 'cuatro', 'tres', 'dos', 'uno', 'hoy', 'inactivo'];
  const clients = ids.map(id => ({
    id, firstname: id, lastname: 'QA', isDeleted: false,
    status: id === 'inactivo' ? 'inactive' : 'active', licenseExpiry: '2026-12-09',
  })) as Client[];
  const metrics = ids.map((id, ix) => ({
    clientId: id, currentBalance: 0, paymentBehavior: 'Bueno',
    licenseStatus: id === 'vencida' ? 'Vencida' : 'Próxima a Vencer',
    daysUntilLicenseExpiry: id === 'vencida' ? -1 : (id === 'inactivo' ? 0 : 6 - ix),
  })) as ClientMetric[];
  render(<ClientDashboard clients={clients} clientMetrics={metrics} onCardClick={jest.fn()} />);
  const upcoming = within(screen.getByRole('region', { name: 'Licencias próximas a vencer' }));
  const expired = within(screen.getByRole('region', { name: 'Licencias vencidas' }));
  expect(upcoming.getByText('Mostrando 5 de 6')).toBeInTheDocument();
  expect(upcoming.getAllByRole('link').map(a => a.textContent)).toEqual(['hoy QA', 'uno QA', 'dos QA', 'tres QA', 'cuatro QA']);
  expect(expired.getAllByRole('link').map(a => a.textContent)).toEqual(['vencida QA']);
  expect(screen.getByText('Licencias por vencer').closest('article')).toHaveTextContent('6');
  fireEvent.click(upcoming.getByRole('button', { name: 'Ver las 6 licencias' }));
  expect(upcoming.getAllByRole('link')).toHaveLength(6);
  fireEvent.click(upcoming.getByRole('button', { name: 'Mostrar solo 5' }));
  expect(upcoming.getAllByRole('link')).toHaveLength(5);
});
