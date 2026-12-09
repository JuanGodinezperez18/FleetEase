import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { SidebarNav } from '@/components/layout/sidebar-nav';
import { ResponsiveTable } from '@/components/common/ResponsiveTable';
import { CreditForm } from '@/app/(protected)/dashboard/credits/components/credit-form';
import { AssignmentForm } from '@/app/(protected)/dashboard/vehicles/assignments/components/assignment-form';

const mockData = {
  clients: [{ id: 'client-qa', firstname: 'Prueba', lastname: 'QA', status: 'active', companyId: 'qa', createdAt: '2026-01-01' }],
  rawVehicles: [], vehicles: [], vehicleAssignmentLogs: [], credits: [], notifications: [], selectedCompanyId: 'qa',
};
jest.mock('@/hooks/use-data', () => ({ useData: () => mockData }));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { companyId: 'qa', role: 'admin' } }) }));
jest.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
jest.mock("@/hooks/use-notifications-analytics", () => ({ useNotificationsAnalytics: () => ({ analyzedNotifications: [] }) }));

beforeAll(() => { HTMLElement.prototype.scrollIntoView = jest.fn(); });
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

test('Reportes anuncia el estado del submenú y expone un enlace de navegación', () => {
  render(<SidebarProvider><SidebarNav /></SidebarProvider>);
  const trigger = screen.getByRole('button', { name: 'Reportes' });
  const panel = document.getElementById(trigger.getAttribute('aria-controls')!);
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(panel).toHaveAttribute('hidden');
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(panel).not.toHaveAttribute('hidden');
  expect(screen.getByRole('link', { name: 'Generar Reporte' })).toHaveAttribute('href', '/dashboard/reports');
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('link', { name: 'Generar Reporte' })).not.toBeInTheDocument();
});

test('el botón de exportación de la tabla tiene una etiqueta propia', () => {
  render(<ResponsiveTable
    columns={[{ accessorKey: 'name', header: 'Nombre' }]}
    data={[{ name: 'Prueba' }]}
    mobileCardRenderer={row => <span>{row.name}</span>}
    tableExportLabel="Exportar tabla (Excel)"
  />);
  expect(screen.getByRole('button', { name: 'Exportar tabla (Excel)' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: /^Exportar$/ })).not.toBeInTheDocument();
});

test('Créditos enlaza a una nueva asignación para el cliente elegido, sin guardar', async () => {
  const submit = jest.fn();
  render(<CreditForm onSubmit={submit} onClose={jest.fn()} isSubmitting={false} />);
  const select = screen.getByRole('combobox', { name: /^Cliente$/ });
  fireEvent.keyDown(select, { key: 'ArrowDown' });
  const option = await screen.findByRole('option', { name: 'Prueba QA' });
  fireEvent.click(option);
  const action = await screen.findByRole('link', { name: 'Ir a asignaciones' });
  const url = new URL(action.getAttribute('href')!, 'https://www.fleetease.com.mx');
  expect(url.pathname).toBe('/dashboard/vehicles/assignments');
  expect(Object.fromEntries(url.searchParams)).toEqual({ action: 'new', clientId: 'client-qa', from: 'credits' });
  expect(screen.getByRole('button', { name: 'Crear crédito' })).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});

test('Asignaciones conserva el cliente preseleccionado y no envía el formulario', () => {
  const success = jest.fn();
  render(<AssignmentForm preselectedClientId="client-qa" onSuccess={success} onCancel={jest.fn()} />);
  expect(within(screen.getByRole('combobox', { name: /^Cliente$/ })).getByText('Prueba QA')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Registrar Asignación' })).toBeDisabled();
  expect(success).not.toHaveBeenCalled();
});
