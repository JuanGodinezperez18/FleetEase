import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickActions } from '@/app/(protected)/dashboard/components/quick-actions';

const mockCapacity = jest.fn();
jest.mock('@/hooks/use-plan-capacity', () => ({
  usePlanCapacity: () => ({ checkingCapacity: false, checkCapacity: mockCapacity }),
}));
jest.mock('@/contexts/auth-provider', () => ({
  useAuth: () => ({ currentUser: { role: 'superAdmin', companyId: 'own-company' } }),
}));
jest.mock('@/hooks/use-data', () => ({ useData: () => ({ selectedCompanyId: 'active-company' }) }));
jest.mock('next/dynamic', () => () => () => null);
jest.mock('@/components/common/form-modal', () => ({ FormModal: () => null }));
jest.mock('@/components/layout/floating-action-button', () => ({
  FloatingActionButton: ({ openModal }: { openModal: (action: string) => void }) => (
    <>
      <button onClick={() => openModal('vehicle')}>Nuevo vehículo</button>
      <button onClick={() => openModal('income')}>Nuevo ingreso</button>
    </>
  ),
}));

function renderActions() {
  const onOpenModal = jest.fn();
  const props = { onOpenModal, quickActionModal: null } as unknown as React.ComponentProps<typeof QuickActions>;
  render(<QuickActions {...props} />);
  return onOpenModal;
}

beforeEach(() => mockCapacity.mockReset());

test('the vehicle shortcut waits for approval of the selected company quota', async () => {
  const onOpenModal = renderActions();
  mockCapacity.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo vehículo' }));
  expect(mockCapacity).toHaveBeenCalledWith('vehicles', 'active-company');
  expect(onOpenModal).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Nuevo vehículo' }));
  await waitFor(() => expect(onOpenModal).toHaveBeenCalledTimes(1));
  expect(onOpenModal).toHaveBeenCalledWith('vehicle');
});

test('unrelated actions do not check the vehicle quota', () => {
  const onOpenModal = renderActions();
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo ingreso' }));
  expect(mockCapacity).not.toHaveBeenCalled();
  expect(onOpenModal).toHaveBeenCalledWith('income');
});
