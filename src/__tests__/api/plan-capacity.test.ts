import type { NextRequest } from 'next/server';
import { GET } from '@/app/api/plan-capacity/route';
import { requireAdmin, supabaseAdmin } from '@/lib/admin-api-auth';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      json: async () => body,
      headers: { get: (name: string) => init?.headers?.[name] },
    }),
  },
}));

jest.mock('@/lib/admin-api-auth', () => ({
  requireAdmin: jest.fn(),
  supabaseAdmin: { from: jest.fn() },
}));

const companyId = 'ff468d75-b7d7-4c36-b803-e12da3f281bd';
const makeRequest = (resource: string, id = companyId) =>
  ({ nextUrl: new URL(`https://www.fleetease.com.mx/api/plan-capacity?resource=${resource}&companyId=${id}`) }) as NextRequest;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireAdmin).mockResolvedValue({ profile: { id: 'admin', role: 'admin', company_id: companyId } });
});

test('does not query company data when the scope is denied', async () => {
  jest.mocked(requireAdmin).mockResolvedValue({ error: { status: 403 } as Response });
  expect((await GET(makeRequest('users'))).status).toBe(403);
  expect(requireAdmin).toHaveBeenCalledWith(expect.anything(), { targetCompanyId: companyId, allowedRoles: ['admin', 'super_admin'] });
  expect(supabaseAdmin.from).not.toHaveBeenCalled();
});

test.each(['vehicles', 'users'] as const)('checks the active tenant %s count against its effective limit', async resource => {
  const neq = jest.fn().mockResolvedValue({ count: 1, error: null });
  const companyFilter = jest.fn().mockReturnValue({ or: jest.fn().mockReturnValue({
    maybeSingle: async () => ({ data: { plan: 'free', max_users: null, max_vehicles: null }, error: null }),
  }) });
  const countFilter = jest.fn().mockReturnValue({ or: jest.fn().mockReturnValue(resource === 'users'
    ? { neq }
    : Promise.resolve({ count: 1, error: null })) });
  jest.mocked(supabaseAdmin.from)
    .mockReturnValueOnce({ select: () => ({ eq: companyFilter }) } as never)
    .mockReturnValueOnce({ select: () => ({ eq: countFilter }) } as never);

  const response = await GET(makeRequest(resource));
  expect(await response.json()).toEqual({ success: true, plan: 'free', limit: 1, blocked: true });
  expect(companyFilter).toHaveBeenCalledWith('id', companyId);
  expect(countFilter).toHaveBeenCalledWith('company_id', companyId);
  if (resource === 'users') expect(neq).toHaveBeenCalledWith('role', 'super_admin');
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
});
