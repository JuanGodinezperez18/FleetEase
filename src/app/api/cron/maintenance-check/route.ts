import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import { buildMaintenanceNotification } from '@/lib/maintenance-notification-record';

type SupabaseAdminClient = ReturnType<typeof createClient<Database>>;

let supabaseClient: SupabaseAdminClient | null = null;

function getSupabase(): SupabaseAdminClient {
  if (supabaseClient) return supabaseClient;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Supabase admin configuration is missing.');
  }

  supabaseClient = createClient<Database>(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return supabaseClient;
}

const BATCH_SIZE = 100;

type NotificationRecord = ReturnType<typeof buildMaintenanceNotification>;

async function verifyAuth(request: NextRequest): Promise<boolean> {
  const authHeader = request.headers.get('authorization');
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  return authHeader === expected;
}

async function insertNotificationsBatched(
  supabase: SupabaseAdminClient,
  notifications: NotificationRecord[],
): Promise<number> {
  let sent = 0;
  for (let i = 0; i < notifications.length; i += BATCH_SIZE) {
    const batch = notifications.slice(i, i + BATCH_SIZE);
    const { error, count } = await supabase.from('notifications')
      .upsert(batch, { onConflict: 'id', ignoreDuplicates: true, count: 'exact' });
    if (error) throw error;
    sent += count ?? 0;
  }
  return sent;
}

export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    console.error('CRON_SECRET is not configured');
    return NextResponse.json({ error: 'Server configuration error' }, { status: 500 });
  }

  if (!(await verifyAuth(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let vehiclesChecked = 0;
  let vehiclesNeedingAttention = 0;
  let notificationsSent = 0;

  try {
    const supabase = getSupabase();
    const [vehiclesResult, companiesResult, adminsResult] = await Promise.all([
      supabase
        .from('vehicles')
        .select(
          'id, plate, company_id, client_id, partner_id, current_mileage, last_maintenance_mileage',
        )
        .eq('is_deleted', false)
        .neq('status', 'sold'),
      supabase.from('companies').select('id, maintenance_interval').eq('is_deleted', false),
      supabase.from('users').select('id, company_id').in('role', ['admin', 'editor']),
    ]);

    if (vehiclesResult.error) {
      console.error('Error fetching vehicles:', vehiclesResult.error);
      return NextResponse.json({ error: 'Failed to fetch vehicles' }, { status: 500 });
    }
    if (companiesResult.error) {
      console.error('Error fetching company maintenance intervals:', companiesResult.error);
      return NextResponse.json(
        { error: 'Failed to fetch company maintenance settings' },
        { status: 500 },
      );
    }
    if (adminsResult.error) {
      console.error('Error fetching admin users:', adminsResult.error);
      return NextResponse.json({ error: 'Failed to fetch admin users' }, { status: 500 });
    }

    const vehicles = vehiclesResult.data;
    const companies = companiesResult.data;
    const adminIdsByCompany = new Map<string, string[]>();
    for (const admin of adminsResult.data ?? []) {
      if (!admin.company_id) continue;
      const ids = adminIdsByCompany.get(admin.company_id) ?? [];
      ids.push(admin.id);
      adminIdsByCompany.set(admin.company_id, ids);
    }

    vehiclesChecked = vehicles?.length ?? 0;

    const companyIntervals = new Map<string, number>();
    for (const company of companies ?? []) {
      if (typeof company.maintenance_interval === 'number' && company.maintenance_interval > 0) {
        companyIntervals.set(company.id, company.maintenance_interval);
      }
    }

    const allNotifications: NotificationRecord[] = [];

    const date = new Date().toISOString();
    for (const vehicle of vehicles ?? []) {
      if (!vehicle.company_id) continue;
      const interval = companyIntervals.get(vehicle.company_id);
      if (!interval) {
        console.warn(
          `Skipping maintenance check for vehicle ${vehicle.id}: company ${vehicle.company_id} has no valid maintenance interval configured.`,
        );
        continue;
      }

      const lastMileage = vehicle.last_maintenance_mileage ?? 0;
      const currentMileage = vehicle.current_mileage ?? 0;
      const kmToNext = lastMileage + interval - currentMileage;
      if (kmToNext >= 500) continue;

      const stage = kmToNext <= 0 ? 'overdue' : 'upcoming';
      const recipients = new Set([
        vehicle.client_id,
        vehicle.partner_id,
        ...(stage === 'overdue' ? adminIdsByCompany.get(vehicle.company_id) ?? [] : []),
      ]);
      for (const uid of recipients) {
        if (!uid) continue;
        allNotifications.push(buildMaintenanceNotification({
          uid, vehicle: { id: vehicle.id, plate: vehicle.plate, companyId: vehicle.company_id },
          cycleMileage: lastMileage, stage, date, currentMileage, kmToNext,
        }));
      }
      vehiclesNeedingAttention++;
    }

    if (allNotifications.length > 0) {
      notificationsSent = await insertNotificationsBatched(supabase, allNotifications);
    }

    return NextResponse.json({
      success: true,
      vehiclesChecked,
      vehiclesNeedingAttention,
      notificationsSent,
    });
  } catch (error) {
    console.error('Maintenance check cron job failed:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
        vehiclesChecked,
        vehiclesNeedingAttention,
        notificationsSent,
      },
      { status: 500 },
    );
  }
}
