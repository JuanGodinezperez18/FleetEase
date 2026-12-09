import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DashboardConfigurator } from '@/components/dashboard/dashboard-configurator';
import { dashboardService } from '@/lib/dashboard-service';
import type { DashboardWidget } from '@/types/dashboard';

jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { uid: 'qa' } }) }));
jest.mock('@/lib/dashboard-service', () => ({ dashboardService: { updateDashboard: jest.fn() } }));

function widget(id: string, type: DashboardWidget['type'], order: number): DashboardWidget {
  return {
    id, type, dataKey: id, category: 'FLOTA',
    title: id === 'fleet-status-chart' ? 'Estado de la Flota' : id,
    enabled: true, order, size: 'small',
  };
}

test('explica la duplicación, permite corregir la selección y solo persiste al guardar', async () => {
  const widgets = [
    widget('vehicles-available', 'metric', 0),
    widget('fleet-status-chart', 'chart', 1),
    widget('cash-flow-month', 'metric', 2),
  ];
  const onSave = jest.fn();
  render(<DashboardConfigurator
    isOpen currentWidgets={widgets}
    allKPIs={{ 'vehicles-available': { value: 1, loading: false } }}
    onClose={jest.fn()} onSave={onSave}
  />);
  const toggle = screen.getByRole('button', { name: /Vehículos Disponibles/ });
  const apply = screen.getByRole('button', { name: 'Ocultar duplicados de gráficas activas' });
  expect(screen.getByText('También en Estado de la Flota')).toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(apply);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Flujo de Efectivo/ })).toHaveAttribute('aria-pressed', 'true');
  expect(apply).toBeDisabled();
  expect(onSave).not.toHaveBeenCalled();
  expect(dashboardService.updateDashboard).not.toHaveBeenCalled();

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(apply).toBeEnabled();
  fireEvent.click(apply);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  expect(onSave.mock.calls[0][0].slice(0, 3)).toEqual([
    { ...widgets[0], enabled: false }, widgets[1], widgets[2],
  ]);
});

test('muestra una gráfica por defecto ausente, sin volver a activar una gráfica deshabilitada', () => {
  const fleet = { ...widget('fleet-status-chart', 'chart', 0), title: 'Estado de la Flota', enabled: false };
  render(<DashboardConfigurator
    isOpen currentWidgets={[fleet]}
    onClose={jest.fn()} onSave={jest.fn()}
  />);
  expect(screen.getByRole('button', { name: /Estado de la Flota/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Salud de Mantenimiento/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: /Notificaciones sin leer/ })).toHaveAttribute('aria-pressed', 'false');
});
