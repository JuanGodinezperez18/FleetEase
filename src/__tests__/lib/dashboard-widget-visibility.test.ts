import { getCoveredDashboardWidgets, hideCoveredDashboardWidgets, resolveVisibleDashboardWidgets } from '@/lib/dashboard-widget-visibility';
import type { DashboardWidget, MetricKPIData } from '@/types/dashboard';

const widget = (id: string, type: DashboardWidget['type'] = 'metric', enabled = true, order = 3): DashboardWidget =>
  ({ id, dataKey: id, title: id, category: 'FLOTA', type, enabled, order, size: 'small' });
const values = (record: Record<string, number>) =>
  Object.fromEntries(Object.entries(record).map(([id, value]) => [id, { value, loading: false } satisfies MetricKPIData]));

test('no reactiva una gráfica que el usuario desactivó, pero conserva los defaults faltantes', () => {
  const fleet = widget('fleet-status-chart', 'chart', false);
  expect(resolveVisibleDashboardWidgets([fleet]).map(x => x.id)).not.toContain(fleet.id);
  expect(resolveVisibleDashboardWidgets([fleet]).map(x => x.id)).toContain('maintenance-chart');
});

test('solo oculta tarjetas con el dato y el acceso equivalentes de una gráfica visible', () => {
  const widgets = [
    widget('vehicles-rented'), widget('vehicles-available'), widget('total-vehicles'),
    widget('maintenance-soon'), widget('maintenance-overdue'), widget('multas-pagadas'),
    widget('total-multas'), widget('multas-pendientes'), widget('critical-clients'),
    widget('income-month'), widget('expenses-month'), widget('net-income'),
    widget('total-pending'), widget('active-credits'), widget('cash-flow-month'),
    widget('fleet-status-chart', 'chart'), widget('maintenance-chart', 'chart'),
    widget('fines-chart', 'chart'), widget('credit-portfolio-chart', 'chart'),
  ];
  const allKPIs = values({
    'total-vehicles': 3, 'vehicles-rented': 2, 'vehicles-available': 1,
    'maintenance-soon': 0, 'maintenance-overdue': 2,
    'total-multas': 2, 'multas-pendientes': 1, 'multas-pagadas': 1,
    'total-pending': 1250.25,
  });
  const covered = getCoveredDashboardWidgets(widgets, allKPIs);
  expect([...covered.keys()]).toEqual([
    'vehicles-rented', 'vehicles-available', 'maintenance-soon', 'maintenance-overdue',
    'multas-pagadas', 'total-multas', 'multas-pendientes',
  ]);
  const next = hideCoveredDashboardWidgets(widgets, allKPIs);
  next.forEach((item, i) => {
    expect(item).toEqual({ ...widgets[i], enabled: !covered.has(item.id) });
    if (!covered.has(item.id)) expect(item).toBe(widgets[i]);
  });
  expect(widgets.every(x => x.enabled)).toBe(true);
  expect(hideCoveredDashboardWidgets(next, allKPIs)).toBe(next);
});

test('conserva ceros omitidos de Estado de la Flota y valores ausentes si las gráficas están vacías o apagadas', () => {
  const input = [
    widget('vehicles-rented'), widget('maintenance-soon'), widget('multas-pagadas'),
    widget('total-multas'), widget('multas-pendientes'),
    widget('fleet-status-chart', 'chart'), widget('maintenance-chart', 'chart'),
    widget('fines-chart', 'chart', false),
  ];
  expect([...getCoveredDashboardWidgets(input, values({ 'vehicles-rented': 0, 'vehicles-available': 1 })).keys()]).toEqual([]);
  expect(getCoveredDashboardWidgets(input, undefined).size).toBe(0);
});
