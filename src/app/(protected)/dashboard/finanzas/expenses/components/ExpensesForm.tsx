"use client";

import { getBusinessDateKey } from '@/lib/vehicle-assignment';
import { useForm, type Resolver, Controller, useFieldArray, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { supabase } from "@/lib/supabase";
import { useFinances } from "@/contexts/providers/finances-provider";
import { useVehicles } from "@/contexts/providers/vehicles-provider";
import { useClients } from "@/contexts/providers/clients-provider";
import { useData } from "@/contexts/data-provider";
import type { FinancialRecord, Company, FinancialCategory } from "@/types";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { MultipleFileInput } from "@/components/common/multiple-file-input";
import { infallibleNormalizeDate } from "@/lib/date-utils";
import { isClientCreatedOnOrBefore, isVehicleCreatedOnOrBefore } from "@/lib/filter-clients-by-date";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-provider";
import { Loader2, Plus, PlusCircle, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormModal } from "@/components/common/form-modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isFinancialDateNotInFuture } from "@/lib/financial-date-validation";

const newCategoryValue = "createNewCategory";
const NONE_SELECT_VALUE = "@none";

const lineSchema = z.object({
  concept: z.string().trim().min(1, "El concepto es obligatorio."),
  amount: z.coerce.number({ error: "El importe debe ser un número." }).nonnegative("El importe no puede ser negativo."),
  catalogItemId: z.string().nullable().optional(),
  quantity: z.coerce.number().positive().default(1),
  unitAmount: z.coerce.number().nonnegative().optional(),
  partNumber: z.string().nullable().optional(),
  warrantyDays: z.coerce.number().int().nonnegative().nullable().optional(),
  warrantyExpiresAt: z.string().nullable().optional(),
}).refine(item => item.amount > 0 || (item.unitAmount ?? 0) > 0, {
  path: ["amount"],
  message: "Captura un importe o precio unitario mayor que cero.",
});

const expenseSchema = z.object({
  date: z.string().min(1, "La fecha es obligatoria.").refine(isFinancialDateNotInFuture, { message: "La fecha no puede ser futura." }),
  clientId: z.preprocess(
    value => value === NONE_SELECT_VALUE ? null : value,
    z.string().uuid().nullable().optional(),
  ),
  // Un gasto general de empresa no requiere vehículo ni cliente.
  // Si existe vehículo, el gasto queda asociado a esa unidad.
  vehicleId: z.preprocess(
    value => value === NONE_SELECT_VALUE || value === "" ? null : value,
    z.string().uuid().nullable().optional(),
  ),
  items: z.array(lineSchema).min(1, "Agrega al menos un concepto de gasto."),
  description: z.string().optional(),
  categoryId: z.string().min(1, "La categoría es obligatoria."),
  mileageAtExpense: z.preprocess(
    (val) => (val === "" || val === undefined) ? undefined : Number(String(val).replace(/\D/g, "")),
    z.number().optional(),
  ),
  evidenceUrls: z.array(z.union([z.string(), z.instanceof(File)])).optional(),
  companyId: z.string().optional().nullable(),
  paymentMethod: z.enum(["company_pays_for_partner", "partner_pays", "company_absorbs"]).default("company_pays_for_partner"),
});

export type ExpensesFormValues = z.infer<typeof expenseSchema>;

interface ExpensesFormProps {
  onSubmit: (data: ExpensesFormValues) => void;
  initialData?: Partial<FinancialRecord> | null;
  companies: Company[];
  expenseCategories: FinancialCategory[];
  isSubmitting: boolean;
  onClose: () => void;
}

export interface ExpensesFormHandles { submit: () => void; }

interface CatalogItem {
  id: string;
  name: string;
  part_number: string | null;
  brand: string | null;
  unit: string;
  default_cost: number | null;
  warranty_days: number | null;
  compatibility: string | null;
}

const emptyLine = () => ({
  concept: "",
  amount: 0,
  catalogItemId: null,
  quantity: 1,
  unitAmount: undefined,
  partNumber: null,
  warrantyDays: null,
  warrantyExpiresAt: null,
});

const NewCategoryModal = ({ open, onOpenChange, onCategoryCreated, type, companies }: { open: boolean; onOpenChange: (open: boolean) => void; onCategoryCreated: (category: FinancialCategory) => void; type: "income" | "expense"; companies: Company[] }) => {
  const { addFinancialCategory } = useFinances();
  const { currentUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [affects, setAffects] = useState<FinancialCategory["affects"]>("none");
  const [description, setDescription] = useState("");
  const [companyId, setCompanyId] = useState<string | null>(currentUser?.companyId || null);

  useEffect(() => {
    if (open) {
      setName(""); setAffects("none"); setDescription(""); setCompanyId(currentUser?.companyId || null);
    }
  }, [open, currentUser?.companyId]);

  const save = async () => {
    if (name.trim().length < 2 || (currentUser?.role === "superAdmin" && !companyId)) return;
    setSaving(true);
    try {
      const created = await addFinancialCategory({ name: name.trim(), type, affects, description: description.trim() || undefined, companyId: companyId || currentUser?.companyId }, true);
      if (!created) throw new Error("No se pudo crear la categoría.");
      toast.success(`Categoría "${created.name}" creada.`);
      onCategoryCreated(created);
      onOpenChange(false);
    } catch (error) {
      toast.error("Error al crear categoría", { description: error instanceof Error ? error.message : "Error desconocido" });
    } finally { setSaving(false); }
  };

  return (
    <FormModal isOpen={open} onClose={() => onOpenChange(false)} title={`Crear Nueva Categoría de ${type === "income" ? "Ingreso" : "Gasto"}`}>
      <div className="space-y-4">
        {currentUser?.role === "superAdmin" && (
          <div className="space-y-2"><label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70">Empresa</label><Select value={companyId || ""} onValueChange={setCompanyId}><SelectTrigger><SelectValue placeholder="Seleccionar empresa..." /></SelectTrigger><SelectContent>{companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
        )}
        <div className="space-y-2"><label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70">Nombre de la nueva categoría</label><Input value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Taller de carrocería" /></div>
        <div className="space-y-2"><label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70">Afecta a</label><Select value={affects} onValueChange={v => setAffects(v as FinancialCategory["affects"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="client_balance">Balance de Cliente</SelectItem><SelectItem value="partner_balance">Balance de Socio</SelectItem><SelectItem value="none">Ninguno / Empresa</SelectItem></SelectContent></Select></div>
        <div className="space-y-2"><label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70">Descripción (Opcional)</label><Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe cómo se utiliza esta categoría." /></div>
        <div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button><Button onClick={() => void save()} disabled={saving || name.trim().length < 2 || (currentUser?.role === "superAdmin" && !companyId)}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Crear categoría</Button></div>
      </div>
    </FormModal>
  );
};

const ExpensesForm = forwardRef<ExpensesFormHandles, ExpensesFormProps>(({ onSubmit, initialData, companies, expenseCategories, isSubmitting, onClose }, ref) => {
  const { vehicles } = useVehicles();
  const isEditing = Boolean(initialData?.id);
  const { clients } = useClients();
  const { selectedCompanyId: globalCompanyId } = useData();
  const { currentUser } = useAuth();
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogSearches, setCatalogSearches] = useState<Record<number, string>>({});
  const [activeCatalogSearch, setActiveCatalogSearch] = useState<number | null>(null);
  const [activeCatalogOptionIndex, setActiveCatalogOptionIndex] = useState(0);

  const existingItems = useMemo(() => {
    const raw = initialData?.items;
    if (!Array.isArray(raw)) return [emptyLine()];
    const mapped = raw.map((item: any) => ({
      concept: String(item.concept || ""), amount: Number(item.amount || 0), catalogItemId: item.catalogItemId || null,
      quantity: Number(item.quantity || 1), unitAmount: item.unitAmount != null ? Number(item.unitAmount) : undefined,
      partNumber: item.partNumber || null, warrantyDays: item.warrantyDays != null ? Number(item.warrantyDays) : null, warrantyExpiresAt: item.warrantyExpiresAt || null,
    }));
    return mapped.length ? mapped : [emptyLine()];
  }, [initialData]);

  const defaultValues = useMemo(() => {
    const companyCtx = initialData?.companyId || (currentUser?.role !== "superAdmin" ? currentUser?.companyId : globalCompanyId) || null;
    return {
      date: initialData?.date ? format(infallibleNormalizeDate(initialData.date)!, "yyyy-MM-dd") : getBusinessDateKey(new Date()),
      clientId: initialData?.clientId || NONE_SELECT_VALUE,
      vehicleId: initialData?.vehicleId || "",
      items: existingItems,
      description: initialData?.description || "",
      categoryId: initialData?.categoryId || "",
      mileageAtExpense: initialData?.mileageAtExpense ?? undefined,
      evidenceUrls: initialData?.evidenceUrls ?? [],
      companyId: companyCtx,
      paymentMethod: (initialData?.paymentMethod as ExpensesFormValues["paymentMethod"]) || "company_absorbs",
    };
  }, [initialData, currentUser?.role, currentUser?.companyId, globalCompanyId, existingItems]);

  const form = useForm<ExpensesFormValues>({ resolver: zodResolver(expenseSchema) as Resolver<ExpensesFormValues, any, ExpensesFormValues>, defaultValues });
  const { control, handleSubmit, setValue, reset, formState: { isDirty } } = form;

  // Al editar un gasto existente, los campos contables/relacionales permanecen inmutables.
  // La edición permitida se limita a fecha, descripción, método de pago y evidencia.
  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  useEffect(() => { reset(defaultValues); }, [defaultValues, reset]);

  const selectedClientId = useWatch({ control, name: "clientId" });
  const formCompanyId = useWatch({ control, name: "companyId" });
  const selectedVehicleId = useWatch({ control, name: "vehicleId" });
  const selectedCategoryId = useWatch({ control, name: "categoryId" });
  const watchedItems = useWatch({ control, name: "items", defaultValue: defaultValues.items });
  const selectedDate = useWatch({ control, name: "date" });

  const handleInvalidSubmit = () => {
    toast.error("No se puede guardar el gasto", { description: "Revisa la fecha, la categoría y que cada línea tenga concepto e importe o precio unitario mayor que cero." });
  };

  const submitForm = (data: ExpensesFormValues) => {
    if (!isEditing && !hasPartner && data.paymentMethod !== "company_absorbs") {
      toast.error("Selecciona Empresa absorbe para un gasto sin socio asociado.");
      return;
    }
    const items = data.items.map(item => {
      const quantity = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
      const enteredUnitAmount = Number(item.unitAmount);
      const enteredAmount = Number(item.amount);
      const unitAmount = Number.isFinite(enteredUnitAmount) && enteredUnitAmount > 0
        ? enteredUnitAmount
        : Number.isFinite(enteredAmount) && enteredAmount > 0
          ? enteredAmount / quantity
          : 0;
      const amount = unitAmount > 0
        ? quantity * unitAmount
        : Number.isFinite(enteredAmount) && enteredAmount > 0
          ? enteredAmount
          : 0;
      return { ...item, quantity, unitAmount, amount };
    });
    onSubmit({ ...data, clientId: data.clientId || null, items });
  };

  useImperativeHandle(ref, () => ({ submit: () => void handleSubmit(submitForm, handleInvalidSubmit)() }), [handleSubmit, submitForm]);

  useEffect(() => {
    let cancelled = false;
    if (!formCompanyId) { setCatalogItems([]); return; }
    setCatalogLoading(true);
    void supabase.from("catalog_items").select("id,name,part_number,brand,unit,default_cost,warranty_days,compatibility").eq("company_id", formCompanyId).eq("is_deleted", false).eq("is_active", true).order("name").then(({ data, error }) => {
      if (cancelled) return;
      if (error) { toast.error("No se pudo cargar el catálogo de refacciones", { description: error.message }); setCatalogItems([]); }
      else setCatalogItems((data || []) as CatalogItem[]);
      setCatalogLoading(false);
    });
    return () => { cancelled = true; };
  }, [formCompanyId]);

  const activeClients = useMemo(() => {
    const base = currentUser?.role === "superAdmin"
      ? (formCompanyId ? clients.filter(c => c.companyId === formCompanyId && c.status === "active" && !c.isDeleted) : clients.filter(c => c.status === "active" && !c.isDeleted))
      : clients.filter(c => c.companyId === currentUser?.companyId && c.status === "active" && !c.isDeleted);
    return base.filter(c => {
      if (!isClientCreatedOnOrBefore(c.createdAt, selectedDate)) return false;
      return true;
    });
  }, [clients, currentUser, formCompanyId, selectedDate]);

  useEffect(() => {
    if (
      selectedClientId &&
      selectedClientId !== NONE_SELECT_VALUE &&
      !activeClients.some(c => c.id === selectedClientId)
    ) {
      setValue("clientId", NONE_SELECT_VALUE, { shouldDirty: true });
    }
  }, [activeClients, selectedClientId, setValue]);

  const selectableVehicles = useMemo(() => {
    const companyId = formCompanyId || currentUser?.companyId;
    if (!companyId) return [];
    return vehicles.filter(v =>
      v.companyId === companyId
      && (v.status === "active" || v.status === "rented")
      && !v.isDeleted
      && isVehicleCreatedOnOrBefore(v.createdAt, selectedDate)
    );
  }, [vehicles, formCompanyId, currentUser?.companyId, selectedDate]);

  useEffect(() => {
    if (
      selectedVehicleId &&
      selectedVehicleId !== NONE_SELECT_VALUE &&
      !selectableVehicles.some(v => v.id === selectedVehicleId)
    ) {
      setValue("vehicleId", "", { shouldDirty: true });
    }
  }, [selectableVehicles, selectedVehicleId, setValue]);

  const selectedClient = useMemo(() => (
    selectedClientId && selectedClientId !== NONE_SELECT_VALUE
      ? clients.find(c => c.id === selectedClientId) || null
      : null
  ), [clients, selectedClientId]);

  const availableVehicles = useMemo(() => {
    if (!selectedClient) return selectableVehicles;
    const assignedVehicleId = selectedClient.assignedVehicleId || null;
    return selectableVehicles.filter(v =>
      (assignedVehicleId && v.id === assignedVehicleId) ||
      v.clientId === selectedClient.id
    );
  }, [selectedClient, selectableVehicles]);

  const selectableCategories = useMemo(() => {
    const companyId = formCompanyId || currentUser?.companyId;
    const categories = expenseCategories.filter(cat => cat.type === "expense" && (cat.isDefault || cat.companyId === companyId));
    const map = new Map<string, FinancialCategory>();
    categories.forEach(cat => { if (!map.has(cat.name) || !cat.isDefault) map.set(cat.name, cat); });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [expenseCategories, formCompanyId, currentUser?.companyId]);

  const selectedVehicle = useMemo(() => selectedVehicleId ? vehicles.find(v => v.id === selectedVehicleId) : null, [selectedVehicleId, vehicles]);
  const expenseVehicle = selectedVehicle ?? vehicles.find(vehicle =>
    vehicle.id === selectedClient?.assignedVehicleId && vehicle.companyId === (formCompanyId || currentUser?.companyId) && !vehicle.isDeleted
  );
  const hasPartner = Boolean(expenseVehicle?.partnerId);

  useEffect(() => {
    if (isEditing) return;
    if (!hasPartner || !form.getFieldState("paymentMethod").isDirty) {
      setValue("paymentMethod", hasPartner ? "company_pays_for_partner" : "company_absorbs");
    }
  }, [form, hasPartner, isEditing, setValue, defaultValues]);

  const isCompanyExpense = !selectedClientId || selectedClientId === NONE_SELECT_VALUE;

  const selectedCategory = useMemo(
    () => expenseCategories.find(category => category.id === selectedCategoryId) || null,
    [expenseCategories, selectedCategoryId]
  );

  const mileageVehicleId = expenseVehicle?.id ?? null;
  const suggestedMileage = selectedVehicle?.currentMileage;
  const previousMileageVehicleId = useRef<string | null>(null);

  useEffect(() => {
    if (isEditing) return;
    const previousId = previousMileageVehicleId.current;
    previousMileageVehicleId.current = mileageVehicleId;
    const currentReading = form.getValues("mileageAtExpense");

    if (!mileageVehicleId) {
      if (currentReading !== undefined) setValue("mileageAtExpense", undefined);
      return;
    }
    // Do not carry a captured reading over to a different vehicle.
    const changedVehicle = previousId !== null && previousId !== mileageVehicleId;
    if (changedVehicle || (currentReading === undefined && suggestedMileage !== undefined)) {
      setValue("mileageAtExpense", suggestedMileage);
    }
  }, [isEditing, mileageVehicleId, suggestedMileage, setValue, form]);

  useEffect(() => {
    if (initialData?.id || !selectedVehicle || !selectedCategory) return;
    if (selectedCategory.name.trim().toLowerCase() !== "administración de vehículo") return;

    const adminAmount = Number(selectedVehicle.adminCommission ?? 0);
    if (!Number.isFinite(adminAmount) || adminAmount <= 0) return;

    setValue("items", [{
      concept: "Costo por administración",
      quantity: 1,
      unitAmount: adminAmount,
      amount: adminAmount,
      catalogItemId: null,
      partNumber: null,
      warrantyDays: null,
      warrantyExpiresAt: null,
    }], { shouldDirty: true, shouldValidate: true });
  }, [initialData?.id, selectedVehicle, selectedCategory, setValue]);

  const normalizedItems = useMemo(() => watchedItems.map(item => {
    const quantity = Number(item?.quantity) > 0 ? Number(item.quantity) : 1;
    const enteredUnitAmount = Number(item?.unitAmount);
    const enteredAmount = Number(item?.amount);
    const unitAmount = Number.isFinite(enteredUnitAmount) && enteredUnitAmount > 0
      ? enteredUnitAmount
      : Number.isFinite(enteredAmount) && enteredAmount > 0
        ? enteredAmount / quantity
        : 0;
    const amount = unitAmount > 0
      ? quantity * unitAmount
      : Number.isFinite(enteredAmount) && enteredAmount > 0
        ? enteredAmount
        : 0;
    return { ...item, quantity, unitAmount, amount };
  }), [watchedItems]);

  const total = useMemo(() => normalizedItems.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0), [normalizedItems]);

  const applyCatalogItem = (index: number, item: CatalogItem) => {
    const quantity = Number(form.getValues(`items.${index}.quantity`)) || 1;
    const unitAmount = item.default_cost != null ? Number(item.default_cost) : Number(form.getValues(`items.${index}.unitAmount`) || 0);
    setValue(`items.${index}.catalogItemId`, item.id, { shouldDirty: true });
    setValue(`items.${index}.concept`, item.name, { shouldDirty: true });
    setValue(`items.${index}.partNumber`, item.part_number, { shouldDirty: true });
    setValue(`items.${index}.warrantyDays`, item.warranty_days, { shouldDirty: true });
    setValue(`items.${index}.unitAmount`, unitAmount, { shouldDirty: true });
    setValue(`items.${index}.amount`, quantity * unitAmount, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <>
      <Form {...form}>
        <form id="expenses-form" onSubmit={handleSubmit(submitForm, handleInvalidSubmit)} className="space-y-5 p-1">
          {currentUser?.role === "superAdmin" && <FormField control={control} name="companyId" render={({ field }) => <FormItem><FormLabel>Empresa</FormLabel><Select onValueChange={field.onChange} value={field.value ?? ""} disabled={isSubmitting || isEditing || (!!selectedClientId && selectedClientId !== NONE_SELECT_VALUE)}><FormControl><SelectTrigger><SelectValue placeholder="Seleccionar empresa..." /></SelectTrigger></FormControl><SelectContent>{companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>} />}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField control={control} name="date" render={({ field }) => <FormItem><FormLabel>Fecha del gasto</FormLabel><FormControl><Input type="date" lang="es-MX" title="Formato día/mes/año" {...field} disabled={isSubmitting} /></FormControl><FormMessage /></FormItem>} />
            <FormField control={control} name="clientId" render={({ field }) => <FormItem><FormLabel>Cliente (opcional)</FormLabel><Select onValueChange={v => field.onChange(v === NONE_SELECT_VALUE ? null : v)} value={field.value ?? NONE_SELECT_VALUE} disabled={isSubmitting || isEditing}><FormControl><SelectTrigger><SelectValue placeholder="-- Ninguno --" /></SelectTrigger></FormControl><SelectContent><SelectItem value={NONE_SELECT_VALUE}>-- Ninguno --</SelectItem>{activeClients.map(c => <SelectItem key={c.id} value={c.id}>{c.firstname} {c.lastname}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>} />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField control={control} name="vehicleId" render={({ field }) => <FormItem><FormLabel>Vehículo (opcional)</FormLabel><Select onValueChange={field.onChange} value={field.value || ""} disabled={isSubmitting || isEditing}><FormControl><SelectTrigger><SelectValue placeholder="Seleccionar vehículo..." /></SelectTrigger></FormControl><SelectContent><SelectItem value={NONE_SELECT_VALUE}>-- Ninguno --</SelectItem>{availableVehicles.map(v => <SelectItem key={v.id} value={v.id}>{v.plate} - {v.make} {v.model}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>} />
            <FormField control={control} name="categoryId" render={({ field }) => <FormItem><FormLabel>Categoría</FormLabel><Select onValueChange={v => { if (v === newCategoryValue) { setIsNewCategoryModalOpen(true); return; } field.onChange(v); }} value={field.value || ""} disabled={isSubmitting || isEditing}><FormControl><SelectTrigger><SelectValue placeholder="Seleccionar categoría..." /></SelectTrigger></FormControl><SelectContent><SelectItem value={newCategoryValue} className="text-primary"><div className="flex items-center gap-2"><PlusCircle className="h-4 w-4" /> Crear nueva categoría</div></SelectItem>{selectableCategories.map(cat => <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>} />
          </div>

          <FormField control={control} name="mileageAtExpense" render={({ field }) => (
            <FormItem>
              <FormLabel>Kilometraje al momento del gasto</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  {...field}
                  value={field.value ?? ""}
                  onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
                  disabled={isSubmitting || isEditing || !expenseVehicle}
                />
              </FormControl>
              {isEditing && (
                <FormDescription>
                  {field.value == null ? "No se registró kilometraje. " : ""}
                  El kilometraje no se puede cambiar al editar el gasto.
                </FormDescription>
              )}
              <FormMessage />
            </FormItem>
          )} />

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <FormLabel>Conceptos de gasto</FormLabel>
              {!isEditing && <Button type="button" variant="outline" size="sm" onClick={() => append(emptyLine())} disabled={isSubmitting}><Plus className="h-4 w-4 mr-1" /> Agregar línea</Button>}
            </div>
            {fields.map((field, index) => (
              <div key={field.id} className="rounded-lg border border-white/10 p-3 space-y-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="md:col-span-5">
                    <FormField control={control} name={`items.${index}.concept`} render={({ field }) => {
                      const searchTerm = catalogSearches[index] ?? field.value ?? "";
                      const matches = searchTerm.trim().length >= 2
                        ? catalogItems.filter(item => `${item.name} ${item.part_number || ""} ${item.brand || ""}`.toLowerCase().includes(searchTerm.trim().toLowerCase())).slice(0, 8)
                        : [];
                      return <FormItem>
                        <FormLabel className="text-xs">Artículo o concepto</FormLabel>
                        <div className="relative">
                          <FormControl><Input {...field} value={searchTerm} disabled={isSubmitting || isEditing} autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={!isEditing && activeCatalogSearch === index && matches.length > 0} aria-controls={`expense-catalog-options-${index}`} placeholder={catalogLoading ? "Cargando catálogo..." : "Escribe para buscar artículos..."} onFocus={() => { setActiveCatalogSearch(index); setActiveCatalogOptionIndex(0); }} onKeyDown={event => {
                            if (event.key === "Escape") { setActiveCatalogSearch(null); return; }
                            if (event.key === "ArrowDown" && matches.length > 0) { event.preventDefault(); setActiveCatalogSearch(index); setActiveCatalogOptionIndex(previous => Math.min(previous + 1, matches.length - 1)); }
                            if (event.key === "ArrowUp" && matches.length > 0) { event.preventDefault(); setActiveCatalogOptionIndex(previous => Math.max(previous - 1, 0)); }
                            if (event.key === "Enter" && activeCatalogSearch === index && matches.length > 0) { event.preventDefault(); const item = matches[Math.min(activeCatalogOptionIndex, matches.length - 1)]; applyCatalogItem(index, item); setCatalogSearches(previous => ({ ...previous, [index]: item.name })); setActiveCatalogSearch(null); }
                          }} onChange={event => {
                            const value = event.target.value;
                            field.onChange(value);
                            setCatalogSearches(previous => ({ ...previous, [index]: value }));
                            setActiveCatalogSearch(index);
                            setActiveCatalogOptionIndex(0);
                            const selected = catalogItems.find(item => item.id === form.getValues(`items.${index}.catalogItemId`));
                            if (selected && selected.name !== value) setValue(`items.${index}.catalogItemId`, null, { shouldDirty: true });
                          }} /></FormControl>
                          {!isEditing && activeCatalogSearch === index && matches.length > 0 && (
                            <div id={`expense-catalog-options-${index}`} className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-white/15 bg-[#11151d] p-1 shadow-xl" role="listbox" aria-label="Artículos del catálogo">
                              {matches.map(item => <button key={item.id} type="button" className={`flex min-h-11 w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left hover:bg-white/10 focus:bg-white/10 focus:outline-none ${matches[activeCatalogOptionIndex]?.id === item.id ? "bg-white/10" : ""}`} role="option" aria-selected={matches[activeCatalogOptionIndex]?.id === item.id} onMouseEnter={() => setActiveCatalogOptionIndex(matches.findIndex(match => match.id === item.id))} onMouseDown={event => event.preventDefault()} onClick={() => {
                                applyCatalogItem(index, item);
                                setCatalogSearches(previous => ({ ...previous, [index]: item.name }));
                                setActiveCatalogSearch(null);
                              }}>
                                <span className="text-sm font-medium text-white">{item.name}</span>
                                <span className="text-xs text-white/60">{[item.part_number ? `Parte: ${item.part_number}` : null, item.brand, item.default_cost != null ? `Precio: ${Number(item.default_cost).toFixed(2)}` : null].filter(Boolean).join(" · ")}</span>
                              </button>)}
                            </div>
                          )}
                          {!isEditing && activeCatalogSearch === index && searchTerm.trim().length >= 2 && !catalogLoading && matches.length === 0 && (
                            <div className="absolute z-50 mt-1 w-full rounded-lg border border-white/10 bg-[#11151d] px-3 py-2 text-xs text-white/65 shadow-xl">No hay coincidencias. Puedes registrar este concepto libremente.</div>
                          )}
                        </div>
                        <FormMessage />
                      </FormItem>;
                    }} />
                  </div>
                  <div className="md:col-span-2">
                    <FormField control={control} name={`items.${index}.quantity`} render={({ field }) => <FormItem><FormLabel className="text-xs">Cant.</FormLabel><FormControl><Input type="number" step="1" min="1" {...field} disabled={isSubmitting || isEditing} /></FormControl><FormMessage /></FormItem>} />
                  </div>
                  <div className="md:col-span-2">
                    <FormField control={control} name={`items.${index}.unitAmount`} render={({ field }) => <FormItem><FormLabel className="text-xs">P. unitario</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} disabled={isSubmitting || isEditing} /></FormControl><FormMessage /></FormItem>} />
                  </div>
                  <div className="md:col-span-2">
                    <FormField control={control} name={`items.${index}.amount`} render={({ field }) => {
                      const hasUnitPrice = Number(watchedItems[index]?.unitAmount) > 0;
                      return (
                        <FormItem>
                          <FormLabel className="text-xs">Importe</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              {...field}
                              value={hasUnitPrice ? (normalizedItems[index]?.amount ?? 0).toFixed(2) : field.value ?? ""}
                              readOnly={hasUnitPrice}
                              disabled={isSubmitting || isEditing}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      );
                    }} />
                  </div>
                  <div className="md:col-span-1 flex items-end">
                    {!isEditing && fields.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} disabled={isSubmitting}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="flex items-end text-xs text-white/50">{catalogLoading ? "Cargando catálogo…" : "Catálogo vinculado automáticamente al seleccionar un resultado."}</div>
                  <FormField control={control} name={`items.${index}.partNumber`} render={({ field }) => <FormItem><FormLabel className="text-xs">Nº parte</FormLabel><FormControl><Input {...field} value={field.value ?? ""} disabled={isSubmitting || isEditing} /></FormControl><FormMessage /></FormItem>} />
                  <FormField control={control} name={`items.${index}.warrantyDays`} render={({ field }) => <FormItem><FormLabel className="text-xs">Garantía (días)</FormLabel><FormControl><Input type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} disabled={isSubmitting || isEditing} /></FormControl><FormMessage /></FormItem>} />
                </div>
              </div>
            ))}
            <div className="flex justify-end text-sm font-medium">Total: ${total.toFixed(2)}</div>
          </div>

          <FormField control={control} name="description" render={({ field }) => <FormItem><FormLabel>Descripción / Notas</FormLabel><FormControl><Textarea {...field} disabled={isSubmitting} rows={2} /></FormControl><FormMessage /></FormItem>} />

          <FormField control={control} name="paymentMethod" render={({ field }) => <FormItem><FormLabel>Método de pago / Quién asume</FormLabel><Select onValueChange={field.onChange} value={field.value} disabled={isSubmitting || isEditing || !hasPartner}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="company_pays_for_partner">Empresa paga por socio</SelectItem><SelectItem value="partner_pays">Socio paga</SelectItem><SelectItem value="company_absorbs">Empresa absorbe</SelectItem></SelectContent></Select><FormMessage /></FormItem>} />

          <FormField control={control} name="evidenceUrls" render={({ field }) => <FormItem><FormLabel>Evidencia (fotos / PDFs)</FormLabel><FormControl><MultipleFileInput onFilesSelected={field.onChange} initialValue={field.value || []} disabled={isSubmitting} accept="image/*,application/pdf" folder="financial_receipts" entityId={initialData?.id} /></FormControl><FormMessage /></FormItem>} />

          <div className="sticky bottom-0 z-10 -mx-1 mt-2 flex flex-col-reverse gap-2 border-t border-[var(--fe-border)] bg-[var(--fe-surface)] px-1 pt-4 pb-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{isEditing ? "Actualizar gasto" : "Registrar gasto"}</Button>
          </div>
        </form>
      </Form>

      <NewCategoryModal open={isNewCategoryModalOpen} onOpenChange={setIsNewCategoryModalOpen} onCategoryCreated={category => form.setValue("categoryId", category.id, { shouldValidate: true, shouldDirty: true })} type="expense" companies={companies} />
    </>
  );
});

ExpensesForm.displayName = "ExpensesForm";
export default ExpensesForm;
