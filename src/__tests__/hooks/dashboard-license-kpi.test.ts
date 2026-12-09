import { renderHook } from '@testing-library/react';
import { useDashboardKPIs } from '@/hooks/use-dashboard-kpis';
import { useData } from '@/hooks/use-data';

jest.mock('@/hooks/use-data', () => ({ useData: jest.fn() }));
jest.mock("@/hooks/use-mileage-analytics", () => ({useMileageAnalytics: () => ({vehicleMetrics: []})}));

it('muestra en Licencias por Vencer solo licencias próximas de clientes activos', () => {
  (useData as jest.Mock).mockReturnValue({
    clients: [
      { id: 'today', status: 'active' },
      { id: 'expired', status: 'active' },
      { id: 'inactive', status: 'inactive' },
      { id: 'deleted', status: 'active', isDeleted: true },
    ],
    clientMetrics: [
      { clientId: 'today', licenseStatus: 'Próxima a Vencer' },
      { clientId: 'expired', licenseStatus: 'Vencida' },
      { clientId: 'inactive', licenseStatus: 'Próxima a Vencer' },
      { clientId: 'deleted', licenseStatus: 'Próxima a Vencer' },
    ],
  });
  const { result } = renderHook(() => useDashboardKPIs());
  expect(result.current['licenses-expiring']).toMatchObject({
    value: 1,
    details: [{ id: 'today' }],
  });
});
