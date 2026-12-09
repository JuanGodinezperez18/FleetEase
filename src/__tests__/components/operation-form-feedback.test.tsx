import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ExpensesForm from '@/app/(protected)/dashboard/finanzas/expenses/components/ExpensesForm';
import MileageLogForm from '@/app/(protected)/dashboard/mileage/components/mileage-log-form';

const mockClients = [{ id: 'client-qa', firstname: 'Prueba', lastname: 'QA', status: 'active', companyId: 'qa' }];
const mockVehicles: unknown[] = [];
const mockData = { vehicles: mockVehicles, clients: mockClients, loadingData: false, selectedCompanyId: 'qa', mileageLogs: [] };
const mockUser = { uid: 'qa-user', role: 'admin', companyId: 'qa' };
jest.mock('@/hooks/use-data', () => ({ useData: () => mockData }));
jest.mock('@/contexts/data-provider', () => ({ useData: () => mockData }));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: mockUser }) }));
jest.mock('@/contexts/providers/vehicles-provider', () => ({ useVehicles: () => ({ vehicles: mockVehicles }) }));
jest.mock('@/contexts/providers/clients-provider', () => ({ useClients: () => ({ clients: mockClients }) }));
jest.mock('@/contexts/providers/finances-provider', () => ({ useFinances: () => ({ addFinancialCategory: jest.fn() }) }));
jest.mock('@/lib/supabase', () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: () => q, order: async () => ({ data: [], error: null }) };
  return q;
} } }));

beforeAll(() => { HTMLElement.prototype.scrollIntoView = jest.fn(); });

test('Gastos enseña cada subtotal, conserva la captura directa y suma las partidas', async () => {
  const submit = jest.fn();
  render(<ExpensesForm onSubmit={submit} companies={[]} expenseCategories={[]} isSubmitting={false} onClose={jest.fn()} />);
  await act(async () => {});
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Cant.' }), { target: { value: '2' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'P. unitario' }), { target: { value: '125' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar línea' }));
  const amounts = screen.getAllByRole('spinbutton', { name: /^Importe$/ });
  expect(amounts[0]).toHaveValue(250);
  expect(amounts[0]).toHaveAttribute('readonly');
  expect(amounts[1]).not.toHaveAttribute('readonly');
  fireEvent.change(amounts[1], { target: { value: '50' } });
  expect(amounts[1]).toHaveValue(50);
  expect(screen.getByText('Total: $300.00')).toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});

test('Kilometraje explica la falta de vehículo y enlaza a una asignación para ese cliente', async () => {
  const submit = jest.fn();
  render(<MileageLogForm onSubmit={submit} companies={[]} isSubmitting={false} onClose={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('combobox', { name: /^Cliente$/ }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Prueba QA' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Este cliente no tiene un vehículo asignado');
  expect(screen.getByRole('combobox', { name: /^Vehículo$/ })).toBeDisabled();
  const action = screen.getByRole('link', { name: 'Ir a asignaciones' });
  expect(action).toHaveAttribute('href', '/dashboard/vehicles/assignments?action=new&clientId=client-qa&from=mileage');
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});
