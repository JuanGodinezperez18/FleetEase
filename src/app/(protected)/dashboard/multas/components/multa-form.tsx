"use client";

import React, { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { useFinances } from "@/contexts/providers/finances-provider";
import { useVehicles } from "@/contexts/providers/vehicles-provider";
import { useClients } from "@/contexts/providers/clients-provider";
import { useAuth } from "@/contexts/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, AlertTriangle, CheckCircle } from "lucide-react";
import type { Multa } from "@/types";
import { cn } from "@/lib/utils";
import { findAssignmentsOnBusinessDay, getBusinessDateKey } from "@/lib/vehicle-assignment";
import { isFinancialDateNotInFuture } from "@/lib/financial-date-validation";

interface MultaFormProps {
  multa?: Multa | null;
  onClose: () => void;
}

interface MultaFormData {
  vehicleId: string;
  folio?: string;
  fechaInfraccion: string;
  direccion: string;
  descripcion: string;
  importe: number;
  recargos?: number;
  status: "pendiente" | "pagada" | "en_proceso" | "cancelada";
  fechaPago?: string;
  notas?: string;
}

const inputClass = "h-[var(--fe-control-height)]";
const labelClass = "text-xs font-medium text-[var(--fe-text-muted)]";

export function MultaForm({ multa, onClose }: MultaFormProps) {
  const { vehicles, vehicleAssignmentLogs } = useVehicles();
  const { clients } = useClients();
  const { addMulta, updateMulta } = useFinances();
  const { currentUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [responsibleChoice, setResponsibleChoice] = useState<{ key: string; id: string } | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<MultaFormData>({
    defaultValues: multa
      ? {
          vehicleId: multa.vehicleId,
          folio: multa.folio || "",
          fechaInfraccion: multa.fechaInfraccion,
          direccion: multa.direccion,
          descripcion: multa.descripcion,
          importe: multa.importe,
          recargos: multa.recargos || 0,
          status: multa.status,
          fechaPago: multa.fechaPago || "",
          notas: multa.notas || "",
        }
      : {
          status: "pendiente",
          recargos: 0,
        },
  });

  const selectedVehicleId = watch("vehicleId");
  const fechaInfraccion = watch("fechaInfraccion");
  const importe = watch("importe");
  const recargos = watch("recargos");
  const currentStatus = watch("status");
  const today = getBusinessDateKey(new Date());
  const validFineDate = isFinancialDateNotInFuture(fechaInfraccion || "", today);

  const activeVehicles = useMemo(
    () => vehicles.filter(v => !v.isDeleted && v.status !== "sold"),
    [vehicles]
  );

  const responsibleKey = JSON.stringify([selectedVehicleId, fechaInfraccion]);
  const responsibleCandidates = useMemo(() => {
    if (!selectedVehicleId || !validFineDate) return [];
    const sameVehicle = vehicleAssignmentLogs.filter(log => log.vehicleId === selectedVehicleId);
    // Legacy accounts without a log may have the current assignment
    // saved on the client. Don't use this fallback to override history.
    const logs = sameVehicle.length ? sameVehicle : clients.flatMap(client =>
      client.assignedVehicleId === selectedVehicleId && client.status === "active" && client.vehicleAssignedAt
        ? [{ id: client.id, clientId: client.id, vehicleId: selectedVehicleId, assignedAt: client.vehicleAssignedAt }]
        : []);
    const matchingIds = new Set(findAssignmentsOnBusinessDay(logs, selectedVehicleId, fechaInfraccion).map(log => log.clientId));
    return clients.filter(client => !client.isDeleted && matchingIds.has(client.id))
      .map(client => ({ id: client.id, name: `${client.firstname} ${client.lastname}`.trim() }));
  }, [selectedVehicleId, validFineDate, fechaInfraccion, vehicleAssignmentLogs, clients]);

  const unchangedExisting = validFineDate && multa && multa.vehicleId === selectedVehicleId
    && multa.fechaInfraccion === fechaInfraccion && multa.clientId ? multa : null;
  const existingClient = unchangedExisting ? clients.find(client => client.id === unchangedExisting.clientId) : null;
  const manualClient = responsibleChoice?.key === responsibleKey
    ? responsibleCandidates.find(client => client.id === responsibleChoice.id) : null;
  const assignedClient = unchangedExisting
    ? { id: unchangedExisting.clientId, name: existingClient ? `${existingClient.firstname} ${existingClient.lastname}`.trim() : "Cliente ya registrado", auto: Boolean(unchangedExisting.asignadoAutomaticamente) }
    : responsibleCandidates.length === 1 ? { ...responsibleCandidates[0], auto: true }
    : manualClient ? { ...manualClient, auto: false } : null;
  const needsChoice = !unchangedExisting && responsibleCandidates.length > 1;

  const total = Number(importe || 0) + Number(recargos || 0);

  const onSubmit = async (data: MultaFormData) => {
    try {
      setLoading(true);

      if (!assignedClient) {
        toast.error("No se pudo determinar el cliente responsable", {
          description: "Verifica que el vehículo estuviera asignado en la fecha de la infracción",
        });
        return;
      }

      if (!isFinancialDateNotInFuture(data.fechaInfraccion)) {
        toast.error("La fecha de infracción no puede ser futura.");
        return;
      }

      const importeValue = Number(data.importe);
      const recargosValue = Number(data.recargos || 0);

      if (!Number.isFinite(importeValue) || importeValue <= 0) {
        toast.error("El importe debe ser mayor a 0.");
        return;
      }

      if (!Number.isFinite(recargosValue) || recargosValue < 0) {
        toast.error("Los recargos no pueden ser negativos.");
        return;
      }

      if (recargosValue > importeValue * 10) {
        toast.error("Los recargos son desproporcionados.", {
          description: "No pueden superar 10 veces el importe de la multa.",
        });
        return;
      }

      if (!currentUser?.companyId) {
        toast.error("Error: No se encontró la compañía del usuario");
        return;
      }

      if (data.status === "pagada") {
        toast.error("Una multa no puede marcarse como pagada desde este formulario", {
          description: "Registra el pago desde la acción de pago de la multa.",
        });
        return;
      }

      const multaData: Omit<Multa, "id"> = {
        vehicleId: data.vehicleId,
        clientId: assignedClient.id,
        fechaInfraccion: data.fechaInfraccion,
        direccion: data.direccion,
        descripcion: data.descripcion,
        importe: importeValue,
        recargos: recargosValue,
        total: importeValue + recargosValue,
        status: data.status,
        asignadoAutomaticamente: assignedClient.auto,
        assignmentDate: fechaInfraccion,
        companyId: currentUser.companyId,
        createdBy: currentUser.uid,
        createdAt: new Date().toISOString(),
        isDeleted: false,
        ...(data.folio ? { folio: data.folio } : {}),
        ...(data.notas ? { notas: data.notas } : {}),
      };

      if (multa) {
        await updateMulta(multa.id, multaData);
        toast.success("Multa actualizada");
      } else {
        await addMulta(multaData);
        toast.success("Multa registrada", {
          description: `Asignada a ${assignedClient.name}`,
        });
      }

      onClose();
    } catch (error: any) {
      console.error("[Multas] Error al guardar la multa:", error);
      const rawMessage = String(error?.message || error?.details || error?.hint || "");
      const message = /recargos.*(10 veces|desproporcionad)/i.test(rawMessage)
        ? "Los recargos son desproporcionados y no pueden superar 10 veces el importe."
        : /fecha.*futur|future.*date/i.test(rawMessage)
          ? "La fecha de infracción no puede ser futura."
          : /importe.*mayor|importe.*positivo|invalid.*amount/i.test(rawMessage)
            ? "El importe debe ser mayor a 0."
            : /recargos.*negativ/i.test(rawMessage)
              ? "Los recargos no pueden ser negativos."
              : "No fue posible guardar la multa. Revisa los datos e inténtalo nuevamente.";
      toast.error("Error al guardar la multa", { description: message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 text-white">
      <div className="space-y-2">
        <Label htmlFor="vehicleId" className={labelClass}>
          Vehículo *
        </Label>
        <Select
          value={watch("vehicleId") || ""}
          onValueChange={value => { setResponsibleChoice(null); setValue("vehicleId", value); }}
          disabled={!!multa}
        >
          <SelectTrigger className={inputClass}>
            <SelectValue placeholder="Selecciona un vehículo" />
          </SelectTrigger>
          <SelectContent>
            {activeVehicles.map(vehicle => (
              <SelectItem key={vehicle.id} value={vehicle.id}>
                {vehicle.alias} - {vehicle.plate}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.vehicleId && <p className="text-xs text-[var(--fe-danger)]">{errors.vehicleId.message}</p>}
      </div>

      {selectedVehicleId && validFineDate && (
        <div
          className={cn(
            "flex items-start gap-3 rounded-[16px] border p-3 text-sm",
            assignedClient
              ? "border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-200"
              : "border-amber-400/25 bg-amber-400/[0.06] text-amber-200"
          )}
        >
          {needsChoice ? (
            <div className="w-full space-y-2">
              <p>El vehículo tuvo más de un cliente ese día. Revisa la hora de la infracción y elige al responsable.</p>
              <Label htmlFor="fine-responsible">Cliente responsable *</Label>
              <Select value={manualClient?.id || ""} onValueChange={id => setResponsibleChoice({ key: responsibleKey, id })}>
                <SelectTrigger id="fine-responsible"><SelectValue placeholder="Selecciona al cliente responsable" /></SelectTrigger>
                <SelectContent>
                  {responsibleCandidates.map(client => <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : assignedClient ? (
            <>
              <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                Cliente: <strong>{assignedClient.name}</strong>
                {assignedClient.auto && " (auto)"}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Sin asignación activa en la fecha de infracción</span>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="folio" className={labelClass}>
            Folio
          </Label>
          <Input id="folio" {...register("folio")} placeholder="Número de folio" className={inputClass} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fechaInfraccion" className={labelClass}>
            Fecha de infracción *
          </Label>
          <Input
            id="fechaInfraccion"
            type="date"
            lang="es-MX"
            max={today}
            {...register("fechaInfraccion", {
              required: "La fecha es requerida",
              validate: value => isFinancialDateNotInFuture(value, today) || "La fecha de infracción no puede ser futura.",
              onChange: () => setResponsibleChoice(null),
            })}
            onFocus={e => e.currentTarget.select()}
            className={inputClass}
            title="Formato día/mes/año"
          />
          <p className="text-[11px] text-[var(--fe-text-muted)]">Formato: día / mes / año</p>
          {errors.fechaInfraccion && (
            <p className="text-xs text-[var(--fe-danger)]">{errors.fechaInfraccion.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="direccion" className={labelClass}>
          Dirección *
        </Label>
        <Input
          id="direccion"
          {...register("direccion", { required: "La dirección es requerida" })}
          placeholder="Calle, colonia, ciudad"
          className={inputClass}
        />
        {errors.direccion && <p className="text-xs text-[var(--fe-danger)]">{errors.direccion.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="descripcion" className={labelClass}>
          Descripción *
        </Label>
        <Textarea
          id="descripcion"
          {...register("descripcion", { required: "La descripción es requerida" })}
          placeholder="Exceso de velocidad, estacionamiento prohibido…"
          rows={3}
          className={inputClass}
        />
        {errors.descripcion && <p className="text-xs text-[var(--fe-danger)]">{errors.descripcion.message}</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="importe" className={labelClass}>
            Importe *
          </Label>
          <Input
            id="importe"
            type="number"
            step="0.01"
            min="0.01"
            {...register("importe", {
              required: "El importe es requerido",
              valueAsNumber: true,
              validate: value =>
                Number.isFinite(Number(value)) && Number(value) > 0 || "El importe debe ser mayor a 0",
            })}
            className={inputClass}
          />
          {errors.importe && <p className="text-xs text-[var(--fe-danger)]">{errors.importe.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="recargos" className={labelClass}>
            Recargos
          </Label>
          <Input
            id="recargos"
            type="number"
            step="0.01"
            min="0"
            {...register("recargos", {
              valueAsNumber: true,
              validate: value => {
                const amount = Number(watch("importe") || 0);
                const surcharge = Number(value || 0);
                if (!Number.isFinite(surcharge) || surcharge < 0) return "Los recargos no pueden ser negativos.";
                if (amount > 0 && surcharge > amount * 10) return "Los recargos no pueden superar 10 veces el importe.";
                return true;
              },
            })}
            className={inputClass}
          />
          {errors.recargos && <p className="text-xs text-[var(--fe-danger)]">{errors.recargos.message}</p>}
        </div>
        <div className="space-y-2">
          <Label className={labelClass}>Total</Label>
          <Input
            value={`$${total.toFixed(2)}`}
            disabled
            className="font-semibold tabular-nums"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label className={labelClass}>Estado *</Label>
        <Select
          value={currentStatus || "pendiente"}
          onValueChange={(value: MultaFormData["status"]) => setValue("status", value)}
          disabled={multa?.status === "pagada"}
        >
          <SelectTrigger className={inputClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pendiente">Pendiente</SelectItem>
            {multa && <SelectItem value="en_proceso">En proceso</SelectItem>}
            {multa && <SelectItem value="cancelada">Cancelada</SelectItem>}
            {multa?.status === "pagada" && <SelectItem value="pagada">Pagada</SelectItem>}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-[var(--fe-text-faint)]">
          {multa?.status === "pagada"
            ? "El pago ya fue registrado; este estado no se modifica aquí."
            : "Para marcar como pagada, usa la acción de pago en la lista."}
        </p>
      </div>

      {currentStatus === "pagada" && multa?.status === "pagada" && (
        <div className="space-y-2">
          <Label className={labelClass}>Fecha de pago</Label>
          <Input type="date" lang="es-MX" value={multa.fechaPago || ""} disabled className={inputClass} title="Formato día/mes/año" />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="notas" className={labelClass}>
          Notas
        </Label>
        <Textarea
          id="notas"
          {...register("notas")}
          placeholder="Información adicional"
          rows={2}
          className={inputClass}
        />
      </div>

      <div className="sticky bottom-0 z-10 -mx-1 mt-4 flex flex-col-reverse gap-2 border-t border-[var(--fe-border)] bg-[var(--fe-surface)] px-1 pt-4 pb-1 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={loading}
          className="text-[var(--fe-text-secondary)]"
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={loading || !assignedClient || !validFineDate}
          className="font-semibold disabled:opacity-50"
        >
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.75} />}
          {multa ? "Actualizar" : "Registrar"} multa
        </Button>
      </div>
    </form>
  );
}
