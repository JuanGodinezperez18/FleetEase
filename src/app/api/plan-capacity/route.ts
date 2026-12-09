import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, supabaseAdmin } from '@/lib/admin-api-auth';
import { idSchema } from '@/lib/security/validation';
import { quotaLimit, quotaPlan, quotaReached } from '@/lib/plan-capacity';

const failure = (status: number) => NextResponse.json({ success: false }, { status });

export async function GET(request: NextRequest) {
  try {
    const resource = request.nextUrl.searchParams.get('resource');
    if (resource !== 'vehicles' && resource !== 'users') return failure(400);
    const target = idSchema.safeParse(request.nextUrl.searchParams.get('companyId'));
    if (!target.success) return failure(400);
    const companyId = target.data;

    const auth = await requireAdmin(request, {
      targetCompanyId: companyId,
      allowedRoles: resource === 'vehicles' ? ['admin', 'editor', 'super_admin'] : ['admin', 'super_admin'],
    });
    if ('error' in auth) return auth.error;

    const { data: company, error: companyError } = await supabaseAdmin.from('companies')
      .select('plan, max_vehicles, max_users')
      .eq('id', companyId)
      .or('is_deleted.is.null,is_deleted.eq.false')
      .maybeSingle();
    if (companyError) return failure(500);
    if (!company) return failure(404);

    const plan = quotaPlan(company.plan);
    const limit = quotaLimit(plan, resource, resource === 'vehicles' ? company.max_vehicles : company.max_users);
    let blocked = false;
    if (limit !== null) {
      const { count, error } = resource === 'vehicles'
        ? await supabaseAdmin.from('vehicles').select('id', { count: 'exact', head: true })
          .eq('company_id', companyId).or('is_deleted.is.null,is_deleted.eq.false')
        : await supabaseAdmin.from('users').select('id', { count: 'exact', head: true })
          .eq('company_id', companyId).or('is_deleted.is.null,is_deleted.eq.false').neq('role', 'super_admin');
      if (error || count === null) return failure(500);
      blocked = quotaReached(limit, count);
    }
    return NextResponse.json({ success: true, plan, limit, blocked }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return failure(500);
  }
}
