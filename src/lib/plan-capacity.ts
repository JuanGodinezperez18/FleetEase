import { plans, type PlanType } from '@/config/plans';

export type QuotaResource = 'vehicles' | 'users';

export function quotaPlan(rawPlan: string | null): PlanType {
  return rawPlan && Object.hasOwn(plans, rawPlan) ? rawPlan as PlanType : 'free';
}

export function quotaLimit(
  plan: PlanType,
  resource: QuotaResource,
  configured: number | null,
): number | null {
  if (plan === 'free') return 1;
  // The vehicle trigger treats NULL as unlimited. User creation also applies
  // the tier default in the API when the company has no explicit limit.
  const limit = configured ?? (resource === 'users' ? plans[plan].maxUsers : -1);
  return limit === -1 ? null : limit;
}

export function quotaReached(limit: number | null, count: number): boolean {
  return limit !== null && count >= limit;
}

export function quotaMessage(resource: QuotaResource, plan: PlanType, limit: number): string {
  const label = resource === 'vehicles'
    ? (limit === 1 ? 'vehículo' : 'vehículos')
    : (limit === 1 ? 'usuario' : 'usuarios');
  return `Tu plan ${plans[plan].name} permite hasta ${limit} ${label}. Revisa tus opciones para agregar más.`;
}
