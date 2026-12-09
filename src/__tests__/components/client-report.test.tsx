import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ReportsPage from '@/app/(protected)/dashboard/reports/page';
import { useData } from '@/hooks/use-data';

jest.mock('@/hooks/use-data', () => ({ useData: jest.fn() }));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange }: { value: string; onValueChange: (v: string) => void }) => (
    <select aria-label="Tipo de reporte" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="financial">Financiero</option>
      <option value="client">Clientes</option>
    </select>
  ),
}));
jest.mock('recharts', () => {
  const Container = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
  const Empty = () => null;
  return {
    ResponsiveContainer: Container, BarChart: Container, PieChart: Container,
    LineChart: Container, Bar: Empty, Pie: Empty, Cell: Empty, XAxis: Empty, YAxis: Empty,
    CartesianGrid: Empty, Tooltip: Empty, Legend: Empty, Line: Empty,
  };
});

function openClientReport(balance: number) {
  (useData as jest.Mock).mockReturnValue({
    clients: [{ id: 'qa', firstname: 'Cliente', lastname: 'Ficticio', balance, isDeleted: false }],
    clientBalances: [], financialRecords: [], vehicles: [], vehicleAssignmentLogs: [],
    financialCategories: [], partners: [], selectedCompanyId: 'qa',
  });
  render(<ReportsPage />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de reporte' }), { target: { value: 'client' } });
}

it('identifica el gráfico como saldo vigente y muestra los rangos sin depender del cursor', () => {
  openClientReport(6000);
  expect(screen.getByRole('heading', { name: 'Distribución por saldo vigente' })).toBeInTheDocument();
  expect(screen.getByText('Más de $5,000', { exact: true })).toBeInTheDocument();
  expect(screen.getByText('No hay pagos registrados en el periodo.')).toBeInTheDocument();
});

it('explica por separado la falta de saldos pendientes y de pagos en Tendencias', () => {
  openClientReport(0);
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tendencias' }), { button: 0 });
  expect(screen.getByText('No hay clientes con saldo pendiente.')).toBeInTheDocument();
  expect(screen.getByText('No hay pagos registrados en el periodo.')).toBeInTheDocument();
});
