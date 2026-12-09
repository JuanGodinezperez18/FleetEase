'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { getSessionToken } from '@/lib/auth';
import { quotaMessage, quotaPlan, type QuotaResource } from '@/lib/plan-capacity';

export function usePlanCapacity() {
  const router = useRouter();
  const pending = useRef(false);
  const [checkingCapacity, setCheckingCapacity] = useState(false);

  const checkCapacity = useCallback(async (resource: QuotaResource, companyId?: string | null) => {
    if (pending.current) return false;
    if (!companyId) {
      toast.error('Selecciona una empresa antes de continuar.');
      return false;
    }

    pending.current = true;
    setCheckingCapacity(true);
    try {
      const token = await getSessionToken();
      if (!token) throw new Error('no-session');
      const params = new URLSearchParams({ resource, companyId });
      const response = await fetch(`/api/plan-capacity?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (response.status === 401) throw new Error('no-session');
      if (response.status === 403) throw new Error('forbidden');
      if (!response.ok) throw new Error('capacity-unavailable');
      const result = await response.json();
      if (result.success !== true || typeof result.blocked !== 'boolean') throw new Error('capacity-unavailable');

      if (result.blocked) {
        toast.warning(resource === 'vehicles' ? 'Límite de vehículos alcanzado' : 'Límite de usuarios alcanzado', {
          description: quotaMessage(resource, quotaPlan(result.plan), result.limit),
          action: { label: 'Ver planes', onClick: () => router.push('/dashboard/settings/subscription') },
        });
        return false;
      }
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      toast.error(reason === 'no-session' ? 'Tu sesión terminó. Vuelve a iniciar sesión.'
        : reason === 'forbidden' ? 'No tienes permiso para realizar esta acción.'
        : 'No se pudo comprobar el cupo. Intenta de nuevo.');
      return false;
    } finally {
      pending.current = false;
      setCheckingCapacity(false);
    }
  }, [router]);

  return { checkCapacity, checkingCapacity };
}
