import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DashboardChartCard } from '@/components/dashboard/dashboard-chart-card';
import type { DashboardWidget, MetricKPIData } from '@/types/dashboard';

jest.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'dark' }) }));
jest.mock('recharts', () => new Proxy({}, { get: (_, key) => key === '__esModule' ? true : () => null }));

test('activa y desactiva un segmento con la leyenda sin abrir toda la tarjeta', async () => {
  const chartClicked = jest.fn();
  const segmentClicked = jest.fn();
  const user = userEvent.setup();
  render(<DashboardChartCard
    widget={{ dataKey: 'fleet-status-chart', title: 'Estado de la flota' } as DashboardWidget}
    allKPIs={{ 'total-vehicles': { value: 5 }, 'vehicles-available': { value: 2 }, 'vehicles-rented': { value: 3 } } as Record<string, MetricKPIData>}
    onClick={chartClicked} onSegmentClick={segmentClicked}
  />);
  const legend = screen.getByRole('button', { name: /^Rentados 3$/ });
  legend.focus();
  await user.keyboard('{Enter}');
  expect(legend).toHaveAttribute('aria-pressed', 'true');
  expect(segmentClicked).toHaveBeenCalledWith('Rentados');
  await user.keyboard(' ');
  expect(legend).toHaveAttribute('aria-pressed', 'false');
  expect(chartClicked).not.toHaveBeenCalled();
});
