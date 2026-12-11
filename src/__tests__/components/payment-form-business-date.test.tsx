import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PaymentForm } from '@/app/(protected)/dashboard/finanzas/payments/components/payment-form';
import PaymentsPage from "@/app/(protected)/dashboard/finanzas/payments/page";
import { toast } from 'sonner';

const mockRpc = jest.fn();
const mockSupplierData: Record<string, unknown[]> = {};
const mockSupplierErrors: Record<string, Error> = {};
const mockData = { financialRecords: [] as Array<Record<string, unknown>>, financialCategories: [] as Array<Record<string, unknown>>, clients: [] as Array<Record<string, unknown>>, partners: [], credits: [] as Array<Record<string, unknown>>, creditPaymentSchedules: [], selectedCompanyId: 'qa', refreshData: jest.fn() };
jest.mock('@/contexts/data-provider', () => ({ useData: () => mockData, calculatePartnerBalance: () => 0 }));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { uid: 'qa-user', companyId: 'qa' } }) }));
jest.mock('@/app/(protected)/dashboard/finanzas/payments/history/components/payment-history-view', () => ({ PaymentHistoryView: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args), from: (table: string) => {
  const result = Promise.resolve({ data: mockSupplierData[table] || [], error: mockSupplierErrors[table] || null });
  const query = { select: () => query, eq: () => query, in: () => query, order: () => query, then: result.then.bind(result) };
  return query;
} } }));

jest.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: { children: React.ReactNode; value: string; onValueChange: (value: string) => void }) =>
    <select value={value} onChange={event => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-11-07T05:00:00Z')); jest.clearAllMocks(); });
afterEach(() => {
  jest.useRealTimers();
  mockData.credits = [];
  mockData.clients = [];
  mockData.financialRecords = [];
  mockData.financialCategories = [];
  mockRpc.mockReset();
  Object.keys(mockSupplierData).forEach(key => delete mockSupplierData[key]);
  Object.keys(mockSupplierErrors).forEach(key => delete mockSupplierErrors[key]);
  sessionStorage.clear();
});

it('inicia y limita la fecha al día de Monterrey aunque UTC ya sea mañana', () => {
  render(<PaymentForm embedded />);
  const date = screen.getByTitle('Formato día/mes/año');
  expect(date).toHaveValue('2026-11-06');
  expect(date).toHaveAttribute('max', '2026-11-06');
});

it('rechaza una fecha futura antes de intentar registrar el pago', () => {
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByTitle('Formato día/mes/año'), { target: { value: '2026-11-07' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  expect(toast.error).toHaveBeenCalledWith('La fecha no puede ser futura.');
});

it.each([false, true])('reutiliza la clave tras perder la respuesta de una liquidación (reabre: %s)', async (reopen) => {
  const credit = { id: 'credit', clientId: 'client', companyId: 'qa', status: 'active', startDate: '2026-11-05', remainingBalance: 4 };
  mockData.credits = [credit];
  mockData.financialCategories = [{ type: 'payment', name: 'Pago de Crédito' }];
  mockRpc.mockResolvedValueOnce({ error: { message: 'Sin respuesta' } })
    .mockResolvedValueOnce({ data: { success: true, paymentId: 'payment', idempotentReplay: true } });

  const original = render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Pago de Crédito' }).closest('select')!, { target: { value: 'credit_payment' } });
  fireEvent.change(screen.getByRole('option', { name: /Saldo/ }).closest('select')!, { target: { value: 'credit' } });
  fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  await waitFor(() => expect(toast.error).toHaveBeenCalled());

  mockData.credits = [{ ...credit, status: 'completed', remainingBalance: 0 }];
  if (reopen) {
    original.unmount();
    jest.setSystemTime(new Date('2026-11-08T05:00:00Z'));
  } else {
    original.rerender(<PaymentForm embedded />);
  }
  const current = reopen ? render(<PaymentForm embedded />) : original;
  expect(mockRpc).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole('button', { name: reopen ? 'Reintentar pago' : 'Registrar pago' }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Pago registrado'));
  expect(mockRpc).toHaveBeenCalledTimes(2);
  expect(mockRpc.mock.calls[0][0]).toBe('process_credit_payment_once');
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_request_id: expect.any(String), p_amount: 4 });
  expect(mockRpc.mock.calls[1]).toEqual(mockRpc.mock.calls[0]);
  current.unmount();
  render(<PaymentForm embedded />);
  expect(screen.queryByRole('button', { name: 'Reintentar pago' })).not.toBeInTheDocument();
});

it('explica y bloquea aplicar un depósito sin saldo sin bloquear el pago directo', () => {
  mockData.clients = [{ id: 'client', companyId: 'qa', firstname: 'Prueba', lastname: 'QA', status: 'active', createdAt: '2026-01-01' }];
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Prueba QA' }).closest('select')!, { target: { value: 'client' } });
  const source = screen.getByRole('option', { name: 'Aplicar depósito en garantía' }).closest('select')!;
  fireEvent.change(source, { target: { value: 'security_deposit' } });
  expect(screen.getByText(/Este cliente no tiene depósito en garantía disponible/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
  expect(mockRpc).not.toHaveBeenCalled();
  fireEvent.change(source, { target: { value: 'direct' } });
  expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeEnabled();
});

it('bloquea el pago a proveedor antes de que se seleccione una compra pendiente', () => {
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Pago a Proveedor' }).closest('select')!, { target: { value: 'supplier_payment' } });
  expect(screen.getByText(/Selecciona un proveedor para ver sus compras pendientes/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
  expect(screen.getByPlaceholderText('0.00')).toBeDisabled();
  expect(mockRpc).not.toHaveBeenCalled();
});


it('solo habilita un abono a proveedor cuando se elige una compra pendiente disponible', async () => {
  mockSupplierData.suppliers = [{ id: 'supplier', name: 'Proveedor QA' }];
  mockSupplierData.accounts_payable = [{ id: 'invoice', source_financial_record_id: 'source', original_amount: 100,
    status: 'partially_paid', supplier_purchases: { purchase_date: '2026-11-06', reference: 'QA-2026', total: 100 },
  }];
  // The payment exists in the ledger, but has not appeared in the shared cache.
  mockSupplierData.financial_record_links = [{ target_financial_record_id: 'source',
    source_financial_record_id: 'posted-payment', amount_applied: 60 }];
  mockSupplierData.financial_records = [{ id: 'posted-payment' }];
  mockData.financialCategories = [{ type: 'payment', name: 'Pago a Proveedor' }];
  mockRpc.mockResolvedValue({ data: { success: true }, error: null });
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Pago a Proveedor' }).closest('select')!, { target: { value: 'supplier_payment' } });
  const supplier = await screen.findByRole('option', { name: 'Proveedor QA' });
  fireEvent.change(supplier.closest('select')!, { target: { value: 'supplier' } });
  const invoice = await screen.findByRole('option', { name: /QA-2026/ });
  const submit = screen.getByRole('button', { name: 'Registrar pago' });
  expect(submit).toBeDisabled();
  fireEvent.change(invoice.closest('select')!, { target: { value: 'invoice' } });
  const amount = screen.getByPlaceholderText('0.00');
  expect(amount).toHaveValue(40);
  fireEvent.change(amount, { target: { value: '40' } });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_financial_payment', expect.objectContaining({
    p_payment_kind: 'supplier_payment', p_supplier_id: 'supplier', p_target_financial_record_id: 'source', p_amount: 40,
  })));
});

it('bloquea registrar un abono cuando no se puede verificar el saldo en el registro de pagos', async () => {
  mockSupplierData.suppliers = [{ id: 'supplier', name: 'Proveedor QA' }];
  mockSupplierData.accounts_payable = [{ id: 'invoice', source_financial_record_id: 'source',
    original_amount: 100, status: 'partially_paid',
    supplier_purchases: { purchase_date: '2026-11-06', reference: 'QA-2026', total: 100 } }];
  mockSupplierData.financial_record_links = [{ target_financial_record_id: 'source',
    source_financial_record_id: 'posted-payment', amount_applied: 60 }];
  mockSupplierErrors.financial_records = new Error('No disponible');
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<PaymentForm embedded />);
    fireEvent.change(screen.getByRole('option', { name: 'Pago a Proveedor' }).closest('select')!,
      { target: { value: 'supplier_payment' } });
    const supplier = await screen.findByRole('option', { name: 'Proveedor QA' });
    fireEvent.change(supplier.closest('select')!, { target: { value: 'supplier' } });
    expect(await screen.findByText(/No se pudieron consultar las compras pendientes/)).toBeVisible();
    expect(screen.queryByRole('option', { name: /QA-2026/ })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('0.00')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
    expect(mockRpc).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

it('no deja capturar importe ni registrar un pago de multa sin elegir un cargo pendiente', () => {
  mockData.clients = [{ id: 'qa-client', companyId: 'qa', firstname: 'Cliente', lastname: 'QA', status: 'active', createdAt: '2026-11-01' }];
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Pago de Multa' }).closest('select')!, { target: { value: 'multa_payment' } });
  fireEvent.change(screen.getByRole('option', { name: 'Cliente QA' }).closest('select')!, { target: { value: 'qa-client' } });
  expect(screen.getByPlaceholderText('0.00')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
  expect(mockRpc).not.toHaveBeenCalled();
});

it('únicamente habilita el pago de multa al elegir un cargo válido y aplica el importe esperado', async () => {
  mockData.clients = [{ id: 'qa-client', companyId: 'qa', firstname: 'Cliente', lastname: 'QA', status: 'active', createdAt: '2026-11-01' }];
  mockData.financialRecords = [{ id: 'qa-fine', companyId: 'qa', type: 'income', clientId: 'qa-client',
    category: 'Multa', sourceRecordType: 'multa', amount: 575, date: '2026-11-05', referenceCode: 'QA-123' }];
  mockData.financialCategories = [{ type: 'payment', name: 'Pago de Multa' }];
  mockRpc.mockResolvedValue({ data: { success: true }, error: null });
  render(<PaymentForm embedded />);
  fireEvent.change(screen.getByRole('option', { name: 'Pago de Multa' }).closest('select')!, { target: { value: 'multa_payment' } });
  fireEvent.change(screen.getByRole('option', { name: 'Cliente QA' }).closest('select')!, { target: { value: 'qa-client' } });
  const submit = screen.getByRole('button', { name: 'Registrar pago' });
  expect(submit).toBeDisabled();
  const charge = await screen.findByRole('option', { name: /QA-123/ });
  fireEvent.change(charge.closest('select')!, { target: { value: 'qa-fine' } });
  expect(screen.getByPlaceholderText('0.00')).toHaveValue(575);
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_financial_payment', expect.objectContaining({
    p_payment_kind: 'multa_payment', p_client_id: 'qa-client', p_target_financial_record_id: 'qa-fine', p_amount: 575,
  })));
});

const mockReplace = jest.fn();
let mockPaymentSearch = '';
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockPaymentSearch),
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock('@/components/common/form-modal', () => ({
  FormModal: ({ isOpen, children, onClose }: { isOpen: boolean, children: React.ReactNode, onClose: () => void }) =>
    isOpen ? <div role="dialog"><button onClick={onClose}>Cerrar diálogo</button>{children}</div> : null,
}));

function loadPayablesForShortcut() {
  mockSupplierData.suppliers = [{ id: 'supplier', name: 'Proveedor QA' }];
  mockSupplierData.accounts_payable = [
    { id: 'other', source_financial_record_id: 'other-source', original_amount: 800,
      supplier_purchases: { purchase_date: '2026-11-06', reference: 'OTRA-FACTURA', total: 800 } },
    { id: 'invoice', source_financial_record_id: 'source', original_amount: 100,
      supplier_purchases: { purchase_date: '2026-11-06', reference: 'FACTURA-ELEGIDA', total: 100 } },
  ];
  mockSupplierData.financial_record_links = [{ target_financial_record_id: 'source',
    source_financial_record_id: 'posted-payment', amount_applied: 60 }];
  mockSupplierData.financial_records = [{ id: 'posted-payment', amount: 60 }];
}

it('al abrir Pagos desde CxP elige la factura exacta y calcula el saldo activo sin registrar el pago', async () => {
  loadPayablesForShortcut();
  mockPaymentSearch = 'supplierId=supplier&payableId=invoice&amount=100';
  try {
    render(<PaymentsPage />);
    expect(screen.getByRole('dialog')).toBeVisible();
    await waitFor(() => expect(screen.getByPlaceholderText('0.00')).toHaveValue(40));
    expect(screen.getByRole('option', { name: /FACTURA-ELEGIDA/ })).toHaveProperty("selected", true);
    expect(mockRpc).not.toHaveBeenCalled();
  } finally { mockPaymentSearch = ''; }
});

it('si la factura del enlace ya no está pendiente no la sustituye por otra', async () => {
  loadPayablesForShortcut();
  mockPaymentSearch = 'supplierId=supplier&payableId=unavailable';
  try {
    render(<PaymentsPage />);
    expect(await screen.findByText(/La factura del enlace ya no está disponible/)).toBeVisible();
    expect(screen.getByPlaceholderText('0.00')).toBeDisabled();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
    expect(mockRpc).not.toHaveBeenCalled();
  } finally { mockPaymentSearch = ''; }
});

it('al cerrar el atajo, un nuevo pago manual no hereda la factura anterior', async () => {
  loadPayablesForShortcut();
  mockPaymentSearch = 'supplierId=supplier&payableId=invoice';
  try {
    render(<PaymentsPage />);
    await waitFor(() => expect(screen.getByPlaceholderText('0.00')).toHaveValue(40));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar diálogo' }));
    expect(mockReplace).toHaveBeenCalledWith('/dashboard/finanzas/payments', { scroll: false });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(null);
    expect(screen.getByRole('option', { name: 'Pago de Cliente' })).toHaveProperty('selected', true);
    expect(mockRpc).not.toHaveBeenCalled();
  } finally { mockPaymentSearch = ''; }
});
