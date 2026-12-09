import { GET } from '@/app/api/stripe/status/route';
import { createServerClient } from '@supabase/ssr';
import { getStripe } from '@/lib/stripe';
import { supabaseAdmin } from '@/lib/admin-api-auth';

jest.mock('next/headers', () => ({ cookies: async () => ({ get: jest.fn() }) }));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}));
jest.mock('@/lib/stripe', () => ({ getStripe: jest.fn() }));
jest.mock('@/lib/admin-api-auth', () => ({ supabaseAdmin: { from: jest.fn() } }));

const companyId = 'company-1';

function tenantSession(authenticated: boolean) {
  jest.mocked(createServerClient).mockReturnValue({
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: 'user-1' } : null }, error: null }) },
    from: (table: string) => ({
      select: () => ({ eq: () => {
        const single = async () => ({ data: table === 'users'
          ? { company_id: companyId }
          : { plan: 'free', max_vehicles: null, max_users: null, stripe_subscription_id: 'legacy' }, error: null });
        return { single, or: () => ({ single }) };
      } }),
    }),
  } as never);
}

beforeEach(() => jest.resetAllMocks());

test('Free usage comes from the tenant rather than Stripe or placeholder counts', async () => {
  tenantSession(true);
  jest.mocked(getStripe).mockImplementation(() => { throw new Error('Stripe not configured'); });
  const vehicleScope = jest.fn().mockReturnValue({ or: async () => ({ error: null, count: 1 }) });
  const excludeGlobal = jest.fn().mockResolvedValue({ error: null, count: 1 });
  const userScope = jest.fn().mockReturnValue({ or: () => ({ neq: excludeGlobal }) });
  jest.mocked(supabaseAdmin.from)
    .mockReturnValueOnce({ select: () => ({ eq: vehicleScope }) } as never)
    .mockReturnValueOnce({ select: () => ({ eq: userScope }) } as never);

  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    plan: 'free', vehicleCount: 1, userCount: 1, maxVehicles: 1, maxUsers: 1, trialEndsAt: null,
  });
  expect(vehicleScope).toHaveBeenCalledWith('company_id', companyId);
  expect(userScope).toHaveBeenCalledWith('company_id', companyId);
  expect(excludeGlobal).toHaveBeenCalledWith('role', 'super_admin');
  expect(getStripe).not.toHaveBeenCalled();
});

test('an unauthenticated request never reads tenant usage', async () => {
  tenantSession(false);
  expect((await GET()).status).toBe(401);
  expect(supabaseAdmin.from).not.toHaveBeenCalled();
});
