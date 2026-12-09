import type { Notification } from '@/types';

export const STORED_MAINTENANCE_TYPE = 'vehicle_maintenance_due';
export type MaintenanceStage = 'upcoming' | 'overdue';

type MaintenanceVehicle = { id: string; companyId?: string | null; plate: string };

export function maintenanceAlertKey(vehicleId: string, cycleMileage: number, stage: MaintenanceStage) {
  return `maint_alert_${vehicleId}_${cycleMileage}_${stage}`;
}

function legacyPlate(message: string) {
  // Only accept the exact template produced by the old maintenance job.
  return /^Mantenimiento (?:vencido|pr[oó]ximo) para el veh[ií]culo (.+?)\. (?:Requiere|Kilometraje|Faltan)/iu
    .exec(message)?.[1].trim().toUpperCase();
}

export function storedMaintenanceStage(message: string): MaintenanceStage {
  return /^Mantenimiento vencido\b/iu.test(message) ? 'overdue' : 'upcoming';
}

export function summarizeStoredMaintenanceNotifications(
  notifications: Notification[],
  vehicles: MaintenanceVehicle[],
  activeVehicleIds: ReadonlySet<string>,
): Notification[] {
  const byId = new Map(vehicles.map(vehicle => [vehicle.id, vehicle]));
  const byPlate = new Map<string, string | null>();
  for (const vehicle of vehicles) {
    if (!vehicle.companyId || !vehicle.plate.trim()) continue;
    const key = JSON.stringify([vehicle.companyId, vehicle.plate.trim().toUpperCase()]);
    byPlate.set(key, byPlate.has(key) ? null : vehicle.id);
  }

  const others: Notification[] = [];
  const latest = new Map<string, Notification>();
  for (const notification of notifications) {
    if (notification.type !== STORED_MAINTENANCE_TYPE) {
      others.push(notification);
      continue;
    }
    const plate = legacyPlate(notification.message);
    const linkedVehicle = notification.relatedId ? byId.get(notification.relatedId) : undefined;
    const relatedId = linkedVehicle && linkedVehicle.companyId === notification.companyId
      ? linkedVehicle.id
      : !notification.relatedId && plate && notification.companyId
        ? byPlate.get(JSON.stringify([notification.companyId, plate])) ?? undefined
        : undefined;
    if (relatedId && activeVehicleIds.has(relatedId)) continue; // The current alert takes precedence.
    const key = JSON.stringify([
      notification.companyId, notification.uid, relatedId || plate || notification.id,
      storedMaintenanceStage(notification.message),
    ]);
    const previous = latest.get(key);
    if (!previous || Date.parse(notification.date) > Date.parse(previous.date)) {
      latest.set(key, { ...notification, relatedId });
    }
  }
  return [...others, ...latest.values()];
}
