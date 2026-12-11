import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SupplierPurchasesForm } from '@/app/(protected)/dashboard/finanzas/supplier-purchases/components/supplier-purchase-form';
import PayableSettlementPage from '@/app/(protected)/dashboard/finanzas/accounts-payable/pay/page';
import AccountsPayablePage from '@/app/(protected)/dashboard/finanzas/accounts-payable/page';
import EditSupplierPurchasePage from '@/app/(protected)/dashboard/finanzas/supplier-purchases/[id]/edit/page';
import { toast } from 'sonner';

const mockRpc = jest.fn();
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
const mockData: Record<string, unknown[]> = {};
const mockErrors: Record<string, { message: string }> = {};
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useParams: () => ({ id: 'purchase' }),
  useSearchParams: () => new URLSearchParams('targetId=invoice&partyId=supplier&amount=100'),
}));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { uid: 'qa-user', companyId: 'qa', role: 'admin' } }) }));
jest.mock('@/contexts/data-provider', () => ({ useData: () => ({ selectedCompanyId: 'qa', partners: [] }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {
  rpc: (...args: unknown[]) => mockRpc(...args),
  from: (table: string) => {
    let data = (mockData[table] || []) as Record<string, unknown>[];
    const q = { select: () => q,
      eq: (key: string, value: unknown) => {
        if (table === 'financial_records') data = data.filter(row => !(key in row) || row[key] === value);
        return q;
      },
      order: () => q, limit: () => q, not: () => q, neq: () => q, in: () => q,
      then: (resolve: (result: { data: unknown[] | null; error: { message: string } | null }) => unknown) =>
        Promise.resolve(mockErrors[table] ? { data: null, error: mockErrors[table] } : { data, error: null }).then(resolve),
      maybeSingle: async () => ({ data: data[0] || null }),
    };
    return q;
  },
} }));
jest.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange, disabled }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void; disabled?: boolean }) =>
    <select disabled={disabled} value={value} onChange={event => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

beforeEach(() => {
  jest.mocked(window.matchMedia).mockReturnValue({ matches: false, addListener: jest.fn(), removeListener: jest.fn() } as unknown as MediaQueryList);
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-09T04:00:00Z'));
  for (const key of Object.keys(mockData)) delete mockData[key];
  for (const key of Object.keys(mockErrors)) delete mockErrors[key];
  mockData.suppliers = [{ id: 'supplier', name: 'Proveedor QA' }];
  mockData.financial_records = [];
  mockRpc.mockResolvedValue({ data: { id: 'purchase' }, error: null });
});
afterEach(() => { jest.useRealTimers(); jest.resetAllMocks(); });

it('muestra la fecha local y bloquea partidas y guardado si no hay un gasto elegible', async () => {
  render(<SupplierPurchasesForm open onOpenChange={jest.fn()} />);
  await screen.findByRole('option', { name: 'Proveedor QA' });
  expect(screen.getByLabelText('Fecha')).toHaveValue('2026-12-08');
  expect(screen.getByText(/No hay gastos de vehículo con partidas elegibles/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Registrar compra' })).toBeDisabled();
  expect(screen.queryByPlaceholderText('Descripción del artículo')).not.toBeInTheDocument();
  expect(mockRpc).not.toHaveBeenCalled();
});

it('al cambiar de crédito a contado no conserva un vencimiento oculto ni pierde partidas válidas', async () => {
  mockData.financial_records = [{
    id: 'expense', description: 'Servicio QA', date: '2026-12-08',
    items: [{ id: 'line', concept: 'Filtro QA', amount: 100, catalog_item_id: 'catalog' },
      { id: 'unlinked', concept: 'Sin catálogo', amount: 25 }],
  }];
  render(<SupplierPurchasesForm open onOpenChange={jest.fn()} />);
  const supplier = await screen.findByRole('option', { name: 'Proveedor QA' });
  fireEvent.change(supplier.closest('select')!, { target: { value: 'supplier' } });
  fireEvent.change(screen.getByRole('option', { name: /Servicio QA/ }).closest('select')!, { target: { value: 'expense' } });
  expect(screen.queryByRole('option', { name: /Sin catálogo/ })).not.toBeInTheDocument();
  const payment = screen.getByRole('option', { name: 'Crédito' }).closest('select')!;
  fireEvent.change(payment, { target: { value: 'credit' } });
  expect(screen.getByRole('button', { name: 'Registrar compra' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Vencimiento'), { target: { value: '2026-12-15' } });
  expect(screen.getByRole('button', { name: 'Registrar compra' })).toBeEnabled();
  fireEvent.change(payment, { target: { value: 'cash' } });
  expect(screen.queryByLabelText('Vencimiento')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_supplier_purchase', expect.objectContaining({
    p_purchase_date: '2026-12-08', p_payment_method: 'cash', p_due_date: null, p_total: 100,
    p_items: [expect.objectContaining({ expense_item_id: 'line' })],
  })));
});

it('usa la fecha local en Cuentas por pagar y rechaza mañana antes de enviar', async () => {
  render(<PayableSettlementPage />);
  await screen.findByText(/Pago a proveedor · Proveedor QA/i);
  const date = screen.getByLabelText('Fecha');
  expect(date).toHaveValue('2026-12-08');
  expect(date).toHaveAttribute('max', '2026-12-08');
  fireEvent.change(date, { target: { value: '2026-12-09' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar pago' }));
  expect(toast.error).toHaveBeenCalledWith('La fecha no puede ser futura.');
  expect(mockRpc).not.toHaveBeenCalled();
  fireEvent.change(date, { target: { value: '2026-12-08' } });
  fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar pago' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_financial_payment', expect.objectContaining({
    p_payment_kind: 'supplier_payment', p_amount: 40, p_payment_date: '2026-12-08',
  })));
});


it('cuenta solo vencimientos de hoy a siete días, sin cambiar el total pendiente', async () => {
  mockData.accounts_payable = [
    ['past', '2026-12-07', 1000],
    ['today', '2026-12-08', 200],
    ['boundary', '2026-12-15', 300],
    ['later', '2026-12-16', 400],
    ['unscheduled', null, 50],
  ].map(([id, due_date, original_amount]) => ({ id, due_date, original_amount, party_id: 'supplier' }));
  render(<AccountsPayablePage />);
  const upcoming = await screen.findByText('Vence en 7 días');
  expect(upcoming.closest('article')).toHaveTextContent('$500.00');
  expect(screen.getAllByText('$1,950.00').length).toBeGreaterThan(0);
});

it('al editar la compra suma solo abonos activos y su importe aplicado', async () => {
  mockData.supplier_purchases = [{ id: 'purchase', supplier_id: 'supplier', purchase_date: '2026-12-01',
    payment_method: 'credit', due_date: '2026-12-15', financial_record_id: 'invoice', status: 'open', total: 800 }];
  mockData.financial_record_links = [
    { source_financial_record_id: 'active', amount_applied: 150 },
    { source_financial_record_id: 'deleted', amount_applied: 450 },
  ];
  mockData.financial_records = [
    { id: 'active', type: 'payment', is_deleted: false, amount: 500 },
    { id: 'deleted', type: 'payment', is_deleted: true, amount: 450 },
  ];
  render(<EditSupplierPurchasePage />);
  expect(await screen.findByText(/Pagado hasta ahora/)).toHaveTextContent('$150.00');
});

it('ofrece la segunda partida del mismo concepto después de vincular la primera a otro proveedor', async () => {
  mockData.suppliers = [{ id: 'auto-a', name: 'Proveedor A' }, { id: 'auto-b', name: 'Proveedor B' }];
  mockData.financial_records = [{
    id: 'expense', description: 'Suspensión QA', date: '2026-12-08',
    items: [{ id: 'first', concept: 'Amortiguador', amount: 250.20, catalog_item_id: 'catalog' },
      { id: 'second', concept: 'Amortiguador', amount: 356.45, catalog_item_id: 'catalog' }],
  }];
  mockData.supplier_purchase_allocations = [
    { purchase_id: 'purchase-a', financial_record_id: 'expense', expense_item_id: 'first', amount: 250.20 },
  ];
  mockData.supplier_purchases = [{ id: 'purchase-a', supplier_id: 'auto-a', suppliers: { name: 'Proveedor A' }, purchase_date: '2026-12-08' }];
  render(<SupplierPurchasesForm open onOpenChange={jest.fn()} />);
  const supplier = await screen.findByRole('option', { name: 'Proveedor B' });
  fireEvent.change(supplier.closest('select')!, { target: { value: 'auto-b' } });
  fireEvent.change(screen.getByRole('option', { name: /Suspensión QA/ }).closest('select')!, { target: { value: 'expense' } });
  expect(screen.queryByRole('option', { name: /Amortiguador.*250.20/ })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: /Amortiguador.*356.45/ })).toHaveValue('second');
  fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_supplier_purchase', expect.objectContaining({
    p_supplier_id: 'auto-b',
    p_total: 356.45,
    p_items: [expect.objectContaining({ expense_item_id: 'second', unit_price: 356.45 })],
  })));
});


it.each(['financial_record_links', 'financial_records'])('si falla %s no muestra un saldo falso y permite reintentar', async (table) => {
  mockData.accounts_payable = [{ id: 'ap', original_amount: 1000, party_id: 'supplier', source_financial_record_id: 'invoice' }];
  mockData.financial_record_links = [{ target_financial_record_id: 'invoice', source_financial_record_id: 'payment', amount_applied: 400 }];
  mockData.financial_records = [{ id: 'payment', type: 'payment', is_deleted: false }];
  mockErrors[table] = { message: 'Error temporal de prueba' };
  render(<AccountsPayablePage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos verificar los saldos');
  expect(screen.queryByText('Total pendiente')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Pagar' })).not.toBeInTheDocument();
  delete mockErrors[table];
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  const pending = await screen.findByText('Total pendiente');
  expect(pending.closest('article')).toHaveTextContent('$600.00');
});

it('enlaza Pagar a la obligación y proveedor de esa fila sin confiar el importe a la URL', async () => {
  mockData.accounts_payable = [{ id: 'invoice', original_amount: 100, party_id: 'supplier', source_financial_record_id: 'source' }];
  render(<AccountsPayablePage />);
  const link = await screen.findByRole('link', { name: 'Pagar' });
  expect(link).toHaveAttribute('href', '/dashboard/finanzas/payments?supplierId=supplier&payableId=invoice');
});
