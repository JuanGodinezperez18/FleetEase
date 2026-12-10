import { render, screen } from '@testing-library/react';
import { VehicleProfitabilityDashboard } from '@/components/dashboard/vehicle-profitability-dashboard';
import type { FinancialRecord, Vehicle } from '@/types';

const vehicle: Vehicle = {
  id: 'vehicle', alias: 'Unidad QA', make: 'Nissan', model: 'Versa', year: 2024,
  plate: 'QA', serialNumber: 'QA', color: 'Blanco', status: 'active', clientId: null, partnerId: null,
  acquisitionDate: '2025-01-01', currentMileage: 0, isDeleted: false, createdAt: '2025-01-01',
};

const movement = (date: string, amount: number, type: FinancialRecord['type']): FinancialRecord => ({
  id: date, date, amount, type, vehicleId: vehicle.id, categoryId: 'qa', category: 'QA',
  description: 'QA', createdAt: date, isDeleted: false,
});

it('incluye ambos extremos y no suma ingresos ni gastos posteriores al rango', () => {
  render(<VehicleProfitabilityDashboard
    vehicles={[vehicle]}
    financialRecords={[
      movement('2026-12-06', 800, 'income'),
      movement('2026-12-07', 600, 'income'),
      movement('2026-12-13', 120, 'expense'),
      movement('2026-12-14', 1000, 'income'),
      movement('2026-12-15', 200, 'expense'),
    ]}
    periodDays={7}
    dateRange={{ from: new Date(2026, 11, 7), to: new Date(2026, 11, 13) }}
  />);
  expect(screen.getByText('Utilidad Neta').parentElement?.parentElement).toHaveTextContent('$480.00');
});
