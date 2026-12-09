import { CHART_WIDGETS, type DashboardWidget, type MetricKPIData } from '@/types/dashboard';

export function withDefaultDashboardCharts(widgets: readonly DashboardWidget[]): DashboardWidget[] {
  const configuredIds = new Set(widgets.map(widget => widget.id));
  return [...widgets, ...CHART_WIDGETS.filter(chart => !configuredIds.has(chart.id))];
}

export function resolveVisibleDashboardWidgets(widgets: readonly DashboardWidget[]): DashboardWidget[] {
  const enabled = withDefaultDashboardCharts(widgets).filter(widget => widget.enabled);
  // Keep the existing notifications baseline; unlike charts this is pinned by the Dashboard.
  const notifications: DashboardWidget[] = enabled.some(widget => widget.id === 'unread-notifications')
    ? []
    : [{
        id: 'unread-notifications', type: 'metric', title: 'Notificaciones sin leer',
        category: 'SISTEMA', dataKey: 'unread-notifications', enabled: true,
        order: -1, size: 'large',
      }];
  return [...notifications, ...enabled].sort((a, b) => a.order - b.order);
}

type ChartCoverage = {
  chartId: string;
  // Some charts suppress zero-valued segments or all legends when empty.
  isShown: (value: number, getValue: (id: string) => number) => boolean;
};

const hasMaintenanceData = (_value: number, getValue: ChartCoverageValue) =>
  ['total-vehicles', 'maintenance-soon', 'maintenance-overdue'].some(id => getValue(id) > 0);
const hasFinesBars = (_value: number, getValue: ChartCoverageValue) =>
  ['multas-pendientes', 'multas-pagadas'].some(id => getValue(id) > 0);
type ChartCoverageValue = (id: string) => number;

// Deliberately not included: rounded money labels, financial trends,
// calculated aggregates/cohorts, and standalones with different drill-downs.
const COVERAGE = new Map<string, ChartCoverage>([
  ['vehicles-rented', { chartId: 'fleet-status-chart', isShown: value => value > 0 }],
  ['vehicles-available', { chartId: 'fleet-status-chart', isShown: value => value > 0 }],
  ['maintenance-soon', { chartId: 'maintenance-chart', isShown: hasMaintenanceData }],
  ['maintenance-overdue', { chartId: 'maintenance-chart', isShown: hasMaintenanceData }],
  ['total-multas', { chartId: 'fines-chart', isShown: () => true }], // Explicit total in the subtitle.
  ['multas-pendientes', { chartId: 'fines-chart', isShown: hasFinesBars }],
  ['multas-pagadas', { chartId: 'fines-chart', isShown: hasFinesBars }],
]);

export function getCoveredDashboardWidgets(
  widgets: readonly DashboardWidget[],
  metrics?: Readonly<Record<string, MetricKPIData>>,
): ReadonlyMap<string, string> {
  const covered = new Map<string, string>();
  if (!metrics) return covered;
  const activeCharts = new Map(
    resolveVisibleDashboardWidgets(widgets)
      .filter(widget => widget.type === 'chart')
      .map(widget => [widget.dataKey, widget.title]),
  );
  const getValue: ChartCoverageValue = id => {
    const metric = metrics[id];
    return metric && !metric.loading && typeof metric.value === 'number' && Number.isFinite(metric.value)
      ? metric.value
      : NaN;
  };
  for (const widget of widgets) {
    if (!widget.enabled || widget.type !== 'metric') continue;
    const rule = COVERAGE.get(widget.id);
    if (!rule) continue;
    const chartTitle = activeCharts.get(rule.chartId);
    const value = getValue(widget.id);
    if (chartTitle && Number.isFinite(value) && rule.isShown(value, getValue)) {
      covered.set(widget.id, chartTitle);
    }
  }
  return covered;
}

export function hideCoveredDashboardWidgets(
  widgets: DashboardWidget[],
  metrics?: Readonly<Record<string, MetricKPIData>>,
): DashboardWidget[] {
  const covered = getCoveredDashboardWidgets(widgets, metrics);
  return covered.size
    ? widgets.map(widget => covered.has(widget.id) ? { ...widget, enabled: false } : widget)
    : widgets;
}
