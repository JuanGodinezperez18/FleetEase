import { ReportAnalyticsService } from '@/lib/reports/analytics-service';
import type { Client, FinancialRecord } from '@/types';

const client = (id: string, balance: number) => ({ id, balance, isDeleted: false }) as Client;

describe('Reportes de clientes', () => {
  it('clasifica el saldo vigente por importe, sin inferir la puntualidad', () => {
    const metrics = ReportAnalyticsService.calculateClientMetrics(
      [client('sin-historial', 0), client('pago-reciente', 6000)],
      [{ id: 'pago', type: 'payment', amount: 2000, date: '2026-12-09T12:00:00Z', clientId: 'pago-reciente' }] as FinancialRecord[],
    );
    expect(metrics.map(({ client: c, balance, totalPayments, paymentCount, balanceBand }) =>
      [c.id, balance, totalPayments, paymentCount, balanceBand])).toEqual([
      ['pago-reciente', 6000, 2000, 1, 'over5000'],
      ['sin-historial', 0, 0, 0, 'none'],
    ]);
  });

  it.each([
    [-5, 'none'], [0, 'none'], [0.01, 'upTo1000'], [1000, 'upTo1000'],
    [1000.01, 'upTo3000'], [3000, 'upTo3000'], [3000.01, 'upTo5000'],
    [5000, 'upTo5000'], [5000.01, 'over5000'], [NaN, 'unknown'],
  ])('mantiene el límite del rango para un saldo de %s', (balance, band) => {
    expect(ReportAnalyticsService.calculateClientMetrics([client('qa', balance)], [])[0].balanceBand).toBe(band);
  });

  it('no confunde ausencia de pagos del periodo con ausencia de clientes o de saldo', () => {
    const metrics = ReportAnalyticsService.calculateClientMetrics([client('qa', 6000)], [
      { id: 'anterior', type: 'payment', amount: 2000, date: '2026-10-07T12:00:00Z', clientId: 'qa' },
      { id: 'depósito', type: 'payment', category: 'Depósito en Garantía', amount: 500, date: '2026-12-09T12:00:00Z', clientId: 'qa' },
    ] as FinancialRecord[], { from: new Date(2026, 11, 1), to: new Date(2026, 11, 31) });
    expect(metrics[0]).toMatchObject({ balance: 6000, totalPayments: 0, paymentCount: 0 });
  });
});
