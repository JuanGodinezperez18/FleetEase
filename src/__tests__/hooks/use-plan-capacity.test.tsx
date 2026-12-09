import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { usePlanCapacity } from '@/hooks/use-plan-capacity';
import { getSessionToken } from '@/lib/auth';

const mockPush = jest.fn();
const mockRouter = { push: mockPush };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/lib/auth', () => ({ getSessionToken: jest.fn() }));
jest.mock('sonner', () => ({ toast: { warning: jest.fn(), error: jest.fn() } }));

const originalFetch = global.fetch;
const mockFetch = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch;
  jest.mocked(getSessionToken).mockResolvedValue('test-token');
});

afterEach(() => {
  global.fetch = originalFetch;
  mockFetch.mockReset();
});

test.each(['vehicles', 'users'] as const)('blocks opening a full %s form and shows how to see plans', async resource => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true, plan: 'free', limit: 1, blocked: true }) });
  const { result } = renderHook(() => usePlanCapacity());
  const open = jest.fn();
  await act(async () => { if (await result.current.checkCapacity(resource, 'tenant-1')) open(); });
  expect(open).not.toHaveBeenCalled();
  expect(mockFetch).toHaveBeenCalledWith(`/api/plan-capacity?resource=${resource}&companyId=tenant-1`, {
    headers: { Authorization: 'Bearer test-token' }, cache: 'no-store',
  });
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Límite'), expect.objectContaining({
    description: expect.stringContaining('Tu plan Free permite hasta 1'),
    action: expect.objectContaining({ label: 'Ver planes' }),
  }));
});

test('opens with available capacity and checks again next time', async () => {
  mockFetch
    .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, plan: 'pro', limit: 3, blocked: false }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, plan: 'pro', limit: 3, blocked: true }) });
  const { result } = renderHook(() => usePlanCapacity());
  const open = jest.fn();
  await act(async () => { if (await result.current.checkCapacity('users', 'tenant-1')) open(); });
  await act(async () => { if (await result.current.checkCapacity('users', 'tenant-1')) open(); });
  expect(open).toHaveBeenCalledTimes(1);
});

test('does not open or misreport a full plan when the check fails', async () => {
  mockFetch.mockResolvedValue({ ok: false, status: 503 });
  const { result } = renderHook(() => usePlanCapacity());
  await act(async () => { expect(await result.current.checkCapacity('vehicles', 'tenant-1')).toBe(false); });
  expect(toast.warning).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith('No se pudo comprobar el cupo. Intenta de nuevo.');
});
