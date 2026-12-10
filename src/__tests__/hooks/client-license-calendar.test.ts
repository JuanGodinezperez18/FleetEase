import { renderHook } from '@testing-library/react';
import { useClientAnalytics } from '@/hooks/use-client-analytics';
import type { Client } from '@/types';

it('clasifica por día calendario: vencidas, hoy, 30 días y 31 días', () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 9, 17, 45) });
  try {
    const fixtures = ['2026-12-08', '2026-12-09', '2027-01-08', '2027-01-09'].map((licenseExpiry, ix) => ({
      id: String(ix), status: 'active', licenseExpiry, initialBalance: 0, balance: 0,
    })) as Client[];
    const { result } = renderHook(() => useClientAnalytics(fixtures, []));
    expect(result.current.clientMetrics.map(x => [x.daysUntilLicenseExpiry, x.licenseStatus])).toEqual([
      [-1, 'Vencida'], [0, 'Próxima a Vencer'], [30, 'Próxima a Vencer'], [31, 'Vigente'],
    ]);
  } finally {
    jest.useRealTimers();
  }
});
