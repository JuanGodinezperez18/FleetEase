import { createHash } from 'node:crypto';
import { STORED_MAINTENANCE_TYPE, type MaintenanceStage } from './maintenance-notifications';

export function buildMaintenanceNotification({
  uid, vehicle, cycleMileage, stage, date, currentMileage, kmToNext,
}: {
  uid: string;
  vehicle: { id: string; companyId: string; plate: string };
  cycleMileage: number;
  stage: MaintenanceStage;
  date: string;
  currentMileage: number;
  kmToNext: number;
}) {
  // Stable UUIDv8 against the existing primary key: retries don't reset read state.
  const hash = createHash('sha256').update(JSON.stringify([
    STORED_MAINTENANCE_TYPE, vehicle.companyId, vehicle.id, uid, cycleMileage, stage,
  ])).digest('hex');
  const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  return {
    id,
    uid,
    type: STORED_MAINTENANCE_TYPE,
    message: stage === 'overdue'
      ? `Mantenimiento vencido para el vehículo ${vehicle.plate}. Kilometraje actual: ${currentMileage} km. Requiere atención inmediata.`
      : `Mantenimiento próximo para el vehículo ${vehicle.plate}. Faltan ${kmToNext} km.`,
    date,
    is_read: false,
    company_id: vehicle.companyId,
    related_id: vehicle.id,
  };
}
