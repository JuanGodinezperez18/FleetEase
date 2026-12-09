import { buildMaintenanceNotification } from '@/lib/maintenance-notification-record';
import { summarizeStoredMaintenanceNotifications, maintenanceAlertKey } from '@/lib/maintenance-notifications';
import { getNotificationLink } from '@/lib/notification-utils';
import type { AnalyzedNotification } from '@/hooks/use-notifications-analytics';

const vehicle = { id: 'v1', companyId: 'c1', plate: 'ABC-123' };
const samePlateOtherCompany = { ...vehicle, id: 'v2', companyId: 'c2' };
const base = { uid: 'u1', type: 'vehicle_maintenance_due', message: 'Mantenimiento vencido para el vehiculo ABC-123. Requiere atencion inmediata.', date: '2026-12-08', id: 'n1', isRead: false, companyId: 'c1' };

test('usa una clave estable por destinatario, vehículo, ciclo y nivel, sin depender de fecha ni kilometraje actual', () => {
  const info = { uid: 'u1', vehicle, cycleMileage: 10000, stage: 'overdue' as const, date: '2026-12-08', currentMileage: 22000, kmToNext: -7 };
  const first = buildMaintenanceNotification(info);
  expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(first.related_id).toBe(vehicle.id);
  expect(first.company_id).toBe(vehicle.companyId);
  expect(buildMaintenanceNotification({ ...info, date: '2026-12-09', currentMileage: 23000 }).id).toBe(first.id);
  for (const change of [{ uid: 'u2' }, { stage: 'upcoming' as const }, { cycleMileage: 20000 }, { vehicle: samePlateOtherCompany }]) {
    expect(buildMaintenanceNotification({ ...info, ...change }).id).not.toBe(first.id);
  }
  expect(maintenanceAlertKey(vehicle.id, 10000, 'overdue')).not.toBe(maintenanceAlertKey(vehicle.id, 10000, 'upcoming'));
});

test('consolida avisos antiguos por vehículo y conserva el más reciente y la ficha de su propia empresa', () => {
  const latest = { ...base, date: '2026-12-09', id: 'n2', isRead: true };
  const items = summarizeStoredMaintenanceNotifications([base, latest], [vehicle, samePlateOtherCompany], new Set());
  expect(items).toEqual([{ ...latest, relatedId: 'v1' }]);
  expect(getNotificationLink(items[0] as AnalyzedNotification)).toBe('/dashboard/vehicles/v1');
  expect(summarizeStoredMaintenanceNotifications([latest], [vehicle], new Set(['v1']))).toEqual([]);
});

test('una placa ambigua nunca selecciona una ficha al azar', () => {
  const [item] = summarizeStoredMaintenanceNotifications([base], [vehicle, { ...vehicle, id: 'v3' }], new Set());
  expect(getNotificationLink(item as AnalyzedNotification)).toBe('/dashboard/vehicles');
});
