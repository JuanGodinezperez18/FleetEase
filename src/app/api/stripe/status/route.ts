import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { quotaLimit, quotaPlan } from '@/lib/plan-capacity';
import { supabaseAdmin } from '@/lib/admin-api-auth';
import type { Database } from '@/lib/supabase';

async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { get(name: string) { return cookieStore.get(name)?.value; }, set() {}, remove() {} },
  });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: userAuthError } = await supabase.auth.getUser();
    if (userAuthError || !user) return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });

    const { data: userRecord, error: userError } = await supabase.from('users').select('company_id').eq('id', user.id).or('is_deleted.is.null,is_deleted.eq.false').single();
    if (userError || !userRecord) return NextResponse.json({ success: false, error: 'Usuario no encontrado' }, { status: 404 });
    const companyId = userRecord.company_id;
    if (!companyId) return NextResponse.json({ success: false, error: 'Usuario sin compania asignada' }, { status: 400 });

    const { data: companyRecord, error: companyError } = await supabase.from('companies')
      .select('plan, max_vehicles, max_users, stripe_customer_id, stripe_subscription_id, subscription_status, trial_ends_at')
      .eq('id', companyId).single();
    if (companyError || !companyRecord) return NextResponse.json({ success: false, error: 'Compania no encontrada' }, { status: 404 });

    const plan = quotaPlan(companyRecord.plan);
    const maxVehicles = quotaLimit(plan, 'vehicles', companyRecord.max_vehicles) ?? -1;
    const maxUsers = quotaLimit(plan, 'users', companyRecord.max_users) ?? -1;
    // Only count aggregate usage for the authenticated user's company, with
    // the same filters as the capacity check and the database trigger.
    const [vehicles, users] = await Promise.all([
      supabaseAdmin.from('vehicles').select('id', { count: 'exact', head: true })
        .eq('company_id', companyId).or('is_deleted.is.null,is_deleted.eq.false'),
      supabaseAdmin.from('users').select('id', { count: 'exact', head: true })
        .eq('company_id', companyId).or('is_deleted.is.null,is_deleted.eq.false').neq('role', 'super_admin'),
    ]);

    let subscriptionDetails: { status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null = null;
    if (plan !== 'free' && companyRecord.stripe_subscription_id) {
      try {
        const subscription = await getStripe().subscriptions.retrieve(companyRecord.stripe_subscription_id);
        subscriptionDetails = {
          status: subscription.status,
          currentPeriodEnd: subscription.items.data[0]?.current_period_end ? new Date(subscription.items.data[0]!.current_period_end * 1000).toISOString() : null,
          cancelAtPeriodEnd: subscription.cancel_at_period_end ?? false,
        };
      } catch (error) {
        console.error('Error fetching live subscription from Stripe:', error);
      }
    }

    // Free permanente: siempre activo, sin caducidad de trial.
    if (plan === 'free') {
      subscriptionDetails = {
        status: 'active',
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      };
    }

    return NextResponse.json({
      success: true,
      plan,
      maxVehicles,
      maxUsers,
      vehicleCount: vehicles.error ? null : vehicles.count,
      userCount: users.error ? null : users.count,
      trialEndsAt: plan === 'free' ? null : companyRecord.trial_ends_at,
      showsAds: false,
      subscription: subscriptionDetails,
    });
  } catch (error) {
    console.error('Subscription status error:', error);
    if (error instanceof Stripe.errors.StripeError) console.error('Stripe API error:', { type: error.type, code: error.code, requestId: error.requestId });
    return NextResponse.json({ success: false, error: 'Error al obtener estado de suscripcion. Intente de nuevo mas tarde.' }, { status: 500 });
  }
}
