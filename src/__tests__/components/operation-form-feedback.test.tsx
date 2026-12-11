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

describe('Kilometraje de un gasto existente', () => {
  const vehicleId = '12345678-1234-4234-8234-123456789012';
  const props = { onSubmit: jest.fn(), companies: [], expenseCategories: [], isSubmitting: false, onClose: jest.fn() };

  beforeEach(() => {
    mockVehicles.push({ id: vehicleId, companyId: 'qa', status: 'active', createdAt: '2025-01-01', currentMileage: 42000 });
  });
  afterEach(() => { mockVehicles.length = 0; });

  it('muestra la lectura histórica sin permitir editarla', async () => {
    render(<ExpensesForm {...props} initialData={{ id: 'gasto-qa', vehicleId, mileageAtExpense: 38000 }} />);
    await act(async () => {});
    const field = screen.getByRole('spinbutton', { name: 'Kilometraje al momento del gasto' });
    expect(field).toHaveValue(38000);
    expect(field).toBeDisabled();
    expect(field).toHaveAccessibleDescription(/no se puede cambiar al editar el gasto/i);
  });

  it('no sustituye una lectura histórica ausente por el kilometraje actual', async () => {
    render(<ExpensesForm {...props} initialData={{ id: 'gasto-qa', vehicleId }} />);
    await act(async () => {});
    expect(screen.getByRole('spinbutton', { name: 'Kilometraje al momento del gasto' })).toHaveValue(null);
  });

  it('permite capturar kilometraje al registrar un gasto nuevo con vehículo', async () => {
    render(<ExpensesForm {...props} initialData={{ vehicleId }} />);
    await act(async () => {});
    const field = screen.getByRole('spinbutton', { name: 'Kilometraje al momento del gasto' });
    expect(field).toBeEnabled();
    expect(field).toHaveValue(42000);
    fireEvent.change(field, { target: { value: '42125' } });
    expect(field).toHaveValue(42125);
  });
});

test.each([18000, undefined])('Gastos sustituye la lectura anterior al cambiar de vehículo (nueva lectura: %s)', async (newMileage) => {
  const firstId = '12345678-1234-4234-8234-123456789012';
  const otherId = '87654321-1234-4234-8234-123456789012';
  const common = { companyId: 'qa', status: 'active', createdAt: '2025-01-01', make: 'Nissan', model: 'Versa' };
  mockVehicles.push(
    { ...common, id: firstId, plate: 'QA-UNO', currentMileage: 42000 },
    { ...common, id: otherId, plate: 'QA-DOS', currentMileage: newMileage },
  );
  try {
    const submit = jest.fn();
    render(<ExpensesForm initialData={{ vehicleId: firstId }} onSubmit={submit} companies={[]} expenseCategories={[]} isSubmitting={false} onClose={jest.fn()} />);
    await act(async () => {});
    const field = screen.getByRole('spinbutton', { name: 'Kilometraje al momento del gasto' });
    expect(field).toHaveValue(42000);
    fireEvent.change(field, { target: { value: '42500' } });
    const vehicle = screen.getByRole('combobox', { name: 'Vehículo (opcional)' });
    fireEvent.keyDown(vehicle, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: /QA-DOS/ }));
    expect(field).toHaveValue(newMileage ?? null);
    expect(submit).not.toHaveBeenCalled();
  } finally {
    mockVehicles.length = 0;
  }
});
