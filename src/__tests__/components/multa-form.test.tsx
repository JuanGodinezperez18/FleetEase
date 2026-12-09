import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MultaForm } from '@/app/(protected)/dashboard/multas/components/multa-form';
import type { Multa } from '@/types';

const mockAddMulta = jest.fn();
const mockUpdateMulta = jest.fn();
const mockVehicles = [{ id: 'qa-car', alias: 'Versa QA', plate: 'QA' }];
const morning = { vehicleId: 'qa-car', clientId: 'one', assignedAt: '2026-12-08T09:00:00-06:00' };
const mockClients = [
  { id: 'one', firstname: 'Ana', lastname: 'QA' },
  { id: 'two', firstname: 'Luis', lastname: 'QA' },
];
let mockLogs: Array<typeof morning & { unassignedAt?: string }> = [];
jest.mock('@/contexts/providers/vehicles-provider', () => ({ useVehicles: () => ({ vehicles: mockVehicles, vehicleAssignmentLogs: mockLogs }) }));
jest.mock('@/contexts/providers/clients-provider', () => ({ useClients: () => ({ clients: mockClients }) }));
jest.mock('@/contexts/providers/finances-provider', () => ({ useFinances: () => ({ addMulta: mockAddMulta, updateMulta: mockUpdateMulta }) }));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { uid: 'qa', companyId: 'qa' } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void }) =>
    <select value={value || ''} onChange={event => onValueChange(event.target.value)}><option value="" />{children}</select>,
  SelectTrigger: () => null, SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

const fill = (date: string) => {
  fireEvent.change(screen.getByRole('option', { name: /QA.*QA/ }).closest('select')!, { target: { value: 'qa-car' } });
  fireEvent.change(screen.getByLabelText(/Fecha de infracción/), { target: { value: date } });
  fireEvent.change(screen.getByLabelText(/Dirección/), { target: { value: 'Calle QA' } });
  fireEvent.change(screen.getByLabelText(/Descripción/), { target: { value: 'Prueba local' } });
  fireEvent.change(screen.getByLabelText(/^Importe/), { target: { value: '100' } });
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-09T04:00:00Z'));
  mockLogs = [morning];
});
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); });

it('usa el día de Monterrey como máximo y detecta una asignación iniciada esa mañana', async () => {
  render(<MultaForm onClose={jest.fn()} />);
  fill('2026-12-08');
  expect(screen.getByLabelText(/Fecha de infracción/)).toHaveAttribute('max', '2026-12-08');
  expect(screen.getByText('Ana QA')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Registrar multa' }));
  await waitFor(() => expect(mockAddMulta).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'one', asignadoAutomaticamente: true })));
});

it('si hubo dos clientes el mismo día, espera una elección y no cambia el responsable a ciegas', async () => {
  mockLogs = [{ ...morning, unassignedAt: '2026-12-08T14:00:00-06:00' }, { ...morning, clientId: 'two', assignedAt: '2026-12-08T14:00:00-06:00' }];
  render(<MultaForm onClose={jest.fn()} />);
  fill('2026-12-08');
  const submit = screen.getByRole('button', { name: 'Registrar multa' });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole('option', { name: 'Luis QA' }).closest('select')!, { target: { value: 'two' } });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(mockAddMulta).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'two', asignadoAutomaticamente: false })));
});

it('conserva el cliente ya registrado al editar una multa sin cambiar vehículo ni fecha', async () => {
  mockLogs = [{ ...morning, clientId: 'two' }];
  const multa = { id: 'existing', vehicleId: 'qa-car', clientId: 'one', fechaInfraccion: '2026-12-08',
    direccion: 'Calle', descripcion: 'Descripción', importe: 100, status: 'pendiente', asignadoAutomaticamente: false } as Multa;
  render(<MultaForm multa={multa} onClose={jest.fn()} />);
  expect(screen.getByText('Ana QA')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar multa' }));
  await waitFor(() => expect(mockUpdateMulta).toHaveBeenCalledWith('existing', expect.objectContaining({ clientId: 'one' })));
});
