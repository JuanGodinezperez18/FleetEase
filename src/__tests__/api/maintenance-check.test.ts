import type { NextRequest } from 'next/server';
import { GET } from '@/app/api/cron/maintenance-check/route';
import { createClient } from '@supabase/supabase-js';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({
    status: init?.status ?? 200, json: async () => body,
  }) },
}));

test('guarda una sola alerta por ciclo, enlaza el vehículo y conserva la lectura al reintentar', async () => {
  const original = process.env;
  process.env = { ...original, NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture', CRON_SECRET: 'fixture' };
  const vehicle = { id: 'vehicle-1', plate: 'QA-123', company_id: 'tenant', client_id: null, partner_id: null, current_mileage: 5100, last_maintenance_mileage: 0 };
  type StoredNotice = { id: string; is_read: boolean; related_id: string; uid: string };
  const stored = new Map<string, StoredNotice>();
  const upsert = jest.fn(async (rows: StoredNotice[], options: unknown) => {
    expect(options).toEqual({ onConflict: 'id', ignoreDuplicates: true, count: 'exact' });
    let count = 0;
    for (const row of rows) {
      if (!stored.has(row.id)) {
        stored.set(row.id, row);
        count++;
      }
    }
    return { count, error: null };
  });
  jest.mocked(createClient).mockReturnValue({
    from: (table: string) => ({
      notifications: { upsert },
      vehicles: { select: () => ({ eq: () => ({ neq: async () => ({ data: [vehicle] }) }) }) },
      companies: { select: () => ({ eq: async () => ({ data: [{ id: 'tenant', maintenance_interval: 5000 }] }) }) },
      users: { select: () => ({ in: async () => ({ data: [{ id: 'admin-1', company_id: 'tenant' }, { id: 'admin-2', company_id: 'other-tenant' }] }) }) },
    }[table]),
  } as never);
  const request = { headers: { get: () => 'Bearer fixture' } } as unknown as NextRequest;
  try {
    expect(await (await GET(request)).json()).toMatchObject({ notificationsSent: 1 });
    const first = [...stored.values()][0];
    expect(first).toMatchObject({ related_id: vehicle.id, uid: 'admin-1' });
    first.is_read = true;
    expect(await (await GET(request)).json()).toMatchObject({ notificationsSent: 0 });
    expect(stored.get(first.id)?.is_read).toBe(true);
    vehicle.last_maintenance_mileage = 5100;
    vehicle.current_mileage = 10200;
    expect(await (await GET(request)).json()).toMatchObject({ notificationsSent: 1 });
    expect(stored.size).toBe(2);
  } finally {
    process.env = original;
  }
});
