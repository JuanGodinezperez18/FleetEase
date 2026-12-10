'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, Eye, EyeOff, GripVertical, Save, X, Filter, AreaChart, Loader2, BarChart3, PieChart, ArrowUp, ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getCoveredDashboardWidgets, hideCoveredDashboardWidgets, withDefaultDashboardCharts } from '@/lib/dashboard-widget-visibility';
import type { MetricKPIData } from '@/types/dashboard';
import { AVAILABLE_KPIS, CHART_WIDGETS, IconMap, DEFAULT_WIDGET_SIZE, OPERATION_DASHBOARD_WIDGETS } from '@/types/dashboard';
import type { DashboardWidget } from '@/types/dashboard';
import { toast } from 'sonner';
import { dashboardService } from '@/lib/dashboard-service';
import { useAuth } from '@/contexts/auth-provider';
import { cn } from '@/lib/utils';

interface DashboardConfiguratorProps {
  isOpen: boolean;
  onClose: () => void;
  currentWidgets: DashboardWidget[];
  allKPIs?: Readonly<Record<string, MetricKPIData>>;
  onSave: (widgets: DashboardWidget[]) => void;
}

type AvailableWidget = {
  id: string;
  type: 'metric';
  category: string;
  label: string;
  icon?: string;
  dataKey?: string;
  size?: DashboardWidget['size'];
} | {
  id: string;
  type: 'chart';
  category: string;
  title: string;
  dataKey: string;
  size?: DashboardWidget['size'];
};

const SIZE_OPTIONS: Array<{ id: NonNullable<DashboardWidget['size']>; label: string }> = [
  { id: 'small', label: 'S' },
  { id: 'medium', label: 'M' },
  { id: 'large', label: 'L' },
];

function normalizeDashboardWidgets(items: DashboardWidget[]): DashboardWidget[] {
  const seen = new Set<string>();
  return items
    .filter(widget => {
      if (seen.has(widget.id)) return false;
      seen.add(widget.id);
      return true;
    })
    .map((widget, index) => ({
      ...widget,
      order: index,
      size:
        widget.size ??
        DEFAULT_WIDGET_SIZE[widget.id] ??
        (widget.type === 'chart' ? 'medium' : 'small'),
    }));
}

export function DashboardConfigurator({ isOpen, onClose, currentWidgets, allKPIs, onSave }: DashboardConfiguratorProps) {
  const { currentUser } = useAuth();
  const [widgets, setWidgets] = useState<DashboardWidget[]>(() => normalizeDashboardWidgets(withDefaultDashboardCharts(currentWidgets)));
  const [autoHidden, setAutoHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isSaving, setIsSaving] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (isOpen) {
      setWidgets(normalizeDashboardWidgets(withDefaultDashboardCharts(currentWidgets)));
      setAutoHidden(new Set());
    }
  }, [currentWidgets, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [isOpen]);

  const categories = ['all', 'CLIENTES', 'FLOTA', 'FINANZAS', 'CREDITOS', 'SOCIOS', 'KILOMETRAJE', 'MULTAS'];
  const categoryTranslations: Record<string, string> = {
    all: 'Todos', CLIENTES: 'Clientes', FLOTA: 'Flota', FINANZAS: 'Finanzas',
    CREDITOS: 'Créditos', SOCIOS: 'Socios', KILOMETRAJE: 'Kilometraje', MULTAS: 'Multas',
  };

  const availableKPIs: AvailableWidget[] = Object.entries(AVAILABLE_KPIS).flatMap(([category, kpis]) =>
    kpis.map(kpi => ({ ...kpi, category, type: 'metric' as const }))
  );
  const availableWidgets: AvailableWidget[] = [
    ...availableKPIs,
    ...CHART_WIDGETS.map(widget => ({ ...widget, type: 'chart' as const })),
  ];
  const filteredWidgets = (selectedCategory === 'all' ? availableWidgets : availableWidgets.filter(widget => widget.category === selectedCategory))
    .slice()
    .sort((a, b) => {
      const aWidget = widgets.find(widget => widget.id === a.id);
      const bWidget = widgets.find(widget => widget.id === b.id);
      const aEnabled = Boolean(aWidget?.enabled);
      const bEnabled = Boolean(bWidget?.enabled);
      if (aEnabled !== bEnabled) return aEnabled ? -1 : 1;
      if (aEnabled && bEnabled) return (aWidget?.order ?? 0) - (bWidget?.order ?? 0);
      return 0;
    });

  const handleToggleWidget = (widgetId: string) => {
    const existingWidget = widgets.find(w => w.id === widgetId);
    if (existingWidget) {
      const nextWidgets = widgets.map(w => w.id === widgetId ? { ...w, enabled: !w.enabled } : w);
      const nextAutoHidden = new Set(autoHidden);
      // Manual edits take precedence over automatic cleanup in this draft.
      nextAutoHidden.delete(widgetId);
      if (existingWidget.type === 'chart' && existingWidget.enabled && nextAutoHidden.size > 0) {
        const candidates = nextWidgets.map(w => nextAutoHidden.has(w.id) ? { ...w, enabled: true } : w);
        const stillCovered = getCoveredDashboardWidgets(candidates, allKPIs);
        const restore = new Set([...nextAutoHidden].filter(id => !stillCovered.has(id)));
        restore.forEach(id => nextAutoHidden.delete(id));
        setWidgets(nextWidgets.map(w => restore.has(w.id) ? { ...w, enabled: true } : w));
      } else {
        setWidgets(nextWidgets);
      }
      setAutoHidden(nextAutoHidden);
      return;
    }
    const item = availableWidgets.find(w => w.id === widgetId);
    if (item) {
      const defaultSize =
        item.size ??
        DEFAULT_WIDGET_SIZE[item.id] ??
        (item.type === 'chart' ? 'medium' : 'small');
      setWidgets(normalizeDashboardWidgets([...widgets, {
        id: item.id,
        type: item.type,
        title: item.type === 'metric' ? item.label : item.title,
        category: item.category as DashboardWidget['category'],
        dataKey: item.dataKey ?? item.id,
        enabled: true,
        order: widgets.length,
        size: defaultSize,
      }]));
    }
  };

  const handleSizeChange = (widgetId: string, size: NonNullable<DashboardWidget['size']>) => {
    setWidgets(prev => prev.map(w => (w.id === widgetId ? { ...w, size } : w)));
  };

  const handleOperationPreset = () => {
    setAutoHidden(new Set());
    const presetIds = new Set(OPERATION_DASHBOARD_WIDGETS.map(widget => widget.id));
    setWidgets(normalizeDashboardWidgets([
      ...OPERATION_DASHBOARD_WIDGETS.map(widget => ({ ...widget })),
      ...widgets.filter(widget => !presetIds.has(widget.id)).map(widget => ({ ...widget, enabled: false })),
    ]));
    setSelectedCategory('all');
  };

  const handleDragStart = (e: React.DragEvent, widgetId: string) => { setDraggedId(widgetId); e.dataTransfer.effectAllowed = 'move'; };
  const handleDragOver = (e: React.DragEvent, widgetId: string) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverId(widgetId); };
  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) { setDraggedId(null); setOverId(null); return; }
    const draggedIndex = widgets.findIndex(w => w.id === draggedId);
    const targetIndex = widgets.findIndex(w => w.id === targetId);
    if (draggedIndex === -1 || targetIndex === -1) { setDraggedId(null); setOverId(null); return; }
    const newWidgets = [...widgets];
    const [removed] = newWidgets.splice(draggedIndex, 1);
    newWidgets.splice(targetIndex, 0, removed);
    setWidgets(newWidgets.map((w, index) => ({ ...w, order: index })));
    setDraggedId(null); setOverId(null);
  };
  const handleDragEnd = () => { setDraggedId(null); setOverId(null); };

  const handleMoveWidget = (widgetId: string, direction: -1 | 1) => {
    const ordered = [...widgets].sort((a, b) => a.order - b.order);
    const enabledIndexes = ordered.map((widget, index) => widget.enabled ? index : -1).filter(index => index >= 0);
    const position = enabledIndexes.findIndex(index => ordered[index].id === widgetId);
    const targetPosition = position + direction;
    if (position < 0 || targetPosition < 0 || targetPosition >= enabledIndexes.length) return;
    const currentIndex = enabledIndexes[position];
    const targetIndex = enabledIndexes[targetPosition];
    [ordered[currentIndex], ordered[targetIndex]] = [ordered[targetIndex], ordered[currentIndex]];
    setWidgets(ordered.map((widget, index) => ({ ...widget, order: index })));
  };

  const handleSave = async () => {
    if (!currentUser) { toast.error('Usuario no autenticado'); return; }
    setIsSaving(true);
    try {
      await dashboardService.updateDashboard(currentUser.uid, { widgets });
      onSave(widgets); toast.success('Dashboard actualizado correctamente'); onClose();
    } catch (error) {
      console.error('Error al guardar dashboard:', error); toast.error('Error al guardar la configuración');
    } finally { setIsSaving(false); }
  };

  if (!isOpen || !mounted) return null;
  const coveredWidgets = getCoveredDashboardWidgets(widgets, allKPIs);
  const enabledCount = widgets.filter(w => w.enabled).length;
  const enabledOrder = widgets.filter(entry => entry.enabled).sort((a, b) => a.order - b.order);

  const overlay = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex min-h-0 items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.98, y: 14, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.98, y: -8, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-config-title"
            className="relative flex h-[min(100dvh,100%)] max-h-[100dvh] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-t-[20px] border border-white/[0.09] bg-[#0e1117] text-white shadow-[0_32px_100px_rgba(0,0,0,.55)] sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px]"
          >
            <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-[#d7ff3f]/[0.06] blur-[90px]" />

            <div className="relative flex shrink-0 items-center justify-between border-b border-white/[0.07] px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 sm:py-4 sm:pt-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d7ff3f]/15 bg-[#d7ff3f]/[0.07]">
                  <Settings className="h-5 w-5 text-[#d7ff3f]" />
                </div>
                <div className="min-w-0">
                  <h2 id="dashboard-config-title" className="truncate text-base font-semibold tracking-[-0.02em] sm:text-lg">Personalizar dashboard</h2>
                  <p className="mt-0.5 text-[11px] text-white/55">Orden, visibilidad y tamaño (S/M/L) de cada tarjeta.</p>
                </div>
              </div>
              <button type="button" onClick={onClose} className="ml-3 rounded-xl p-2 text-white/35 transition-colors hover:bg-white/[0.05] hover:text-white focus:outline-none focus:ring-2 focus:ring-[#d7ff3f]/40" aria-label="Cerrar personalización">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative shrink-0 border-b border-white/[0.07] px-3 py-3 sm:px-6 sm:py-4">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/55">
                  <Filter className="h-3.5 w-3.5 text-[#d7ff3f]" />
                  Categoría
                </div>
                <span className="text-[10px] text-white/40">{enabledCount} activos</span>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                {categories.map(cat => {
                  const count = cat === 'all' ? availableWidgets.length : availableWidgets.filter(k => k.category === cat).length;
                  return (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={cn(
                        'min-h-11 shrink-0 rounded-xl border px-3 py-2 text-[11px] font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#d7ff3f]/30',
                        selectedCategory === cat
                          ? 'border-[#d7ff3f]/30 bg-[#d7ff3f]/10 text-[#d7ff3f]'
                          : 'border-white/[0.07] bg-white/[0.025] text-white/40 hover:border-white/[0.13] hover:bg-white/[0.045] hover:text-white/70'
                      )}
                    >
                      {categoryTranslations[cat]} <span className="ml-0.5 opacity-45">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-5">
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setAutoHidden(previous => new Set([...previous, ...coveredWidgets.keys()]));
                    setWidgets(previous => hideCoveredDashboardWidgets(previous, allKPIs));
                  }}
                  disabled={coveredWidgets.size === 0 || isSaving}
                  className="min-h-11 rounded-lg border border-[#d7ff3f]/25 px-3 text-left text-xs font-semibold text-[#d7ff3f] hover:bg-[#d7ff3f]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]/40 disabled:cursor-default disabled:border-white/10 disabled:text-white/45"
                >
                  Ocultar duplicados de gráficas activas
                </button>
                <p className="min-w-0 flex-1 basis-40 text-xs text-white/60" role="status">
                  {coveredWidgets.size > 0
                    ? `${coveredWidgets.size} ${coveredWidgets.size === 1 ? 'tarjeta visible ya aparece en una gráfica' : 'tarjetas visibles ya aparecen en gráficas'}. Puedes volver a activarlas antes de guardar.`
                    : 'No hay tarjetas visibles que repitan un dato mostrado en las gráficas.'}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {filteredWidgets.map(item => {
                  const widget = widgets.find(w => w.id === item.id);
                  const isEnabled = widget?.enabled || false;
                  const coveredBy = coveredWidgets.get(item.id);
                  const isChart = item.type === 'chart';
                  const enabledIndex = enabledOrder.findIndex(entry => entry.id === item.id);
                  const canMoveUp = isEnabled && enabledIndex > 0;
                  const canMoveDown = isEnabled && enabledIndex >= 0 && enabledIndex < enabledOrder.length - 1;
                  const currentSize =
                    widget?.size ??
                    DEFAULT_WIDGET_SIZE[item.id] ??
                    (isChart ? 'medium' : 'small');
                  const Icon = isChart ? (item.id === 'finance-summary-chart' ? BarChart3 : PieChart) : (item.icon ? IconMap[item.icon as keyof typeof IconMap] : AreaChart);
                  return (
                    <div
                      key={item.id}
                      draggable={isEnabled}
                      onDragStart={e => handleDragStart(e, item.id)}
                      onDragOver={e => handleDragOver(e, item.id)}
                      onDrop={e => handleDrop(e, item.id)}
                      onDragEnd={handleDragEnd}
                      className={cn(
                        'group flex flex-col gap-2 rounded-2xl border p-3 transition-all',
                        isEnabled ? 'border-[#d7ff3f]/12 bg-[#d7ff3f]/[0.035]' : 'border-white/[0.06] bg-white/[0.018] hover:border-white/[0.11] hover:bg-white/[0.03]',
                        draggedId === item.id && 'scale-[0.98] opacity-40',
                        overId === item.id && 'border-dashed border-[#d7ff3f]/60'
                      )}
                    >
                      <div className="flex items-center gap-3">
                        {isEnabled && (
                          <>
                            <GripVertical className="hidden h-4 w-4 shrink-0 cursor-grab text-white/20 transition-colors group-hover:text-white/40 active:cursor-grabbing sm:block" aria-hidden="true" />
                            <div className="flex shrink-0 flex-col gap-1 sm:hidden">
                              <button type="button" onClick={() => handleMoveWidget(item.id, -1)} disabled={!canMoveUp} aria-label={`Mover hacia arriba`} className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.08] text-white/60 disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]/40">
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => handleMoveWidget(item.id, 1)} disabled={!canMoveDown} aria-label={`Mover hacia abajo`} className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.08] text-white/60 disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]/40">
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                        <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border', isEnabled ? 'border-[#d7ff3f]/12 bg-[#d7ff3f]/[0.07]' : 'border-white/[0.07] bg-white/[0.03]')}>
                          <Icon className={cn('h-4 w-4', isEnabled ? 'text-[#d7ff3f]' : 'text-white/30')} />
                        </div>
                        <button type="button" onClick={() => handleToggleWidget(item.id)} aria-pressed={isEnabled} className="min-w-0 flex-1 text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#d7ff3f]/30">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-white/80">{item.type === 'metric' ? item.label : item.title}</span>
                              <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/40">
                                {isChart && <AreaChart className="h-3 w-3" />}
                                {isChart ? 'Gráfico interactivo' : categoryTranslations[item.category]}
                              </span>
                              {coveredBy && <span className="mt-1 block break-words text-[11px] text-[#d7ff3f]/85">También en {coveredBy}</span>}
                            </div>
                            <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors', isEnabled ? 'border-[#d7ff3f]/15 bg-[#d7ff3f]/[0.06]' : 'border-white/[0.06] bg-white/[0.02]')}>
                              {isEnabled ? <Eye className="h-3.5 w-3.5 text-[#d7ff3f]" /> : <EyeOff className="h-3.5 w-3.5 text-white/25" />}
                            </span>
                          </div>
                        </button>
                      </div>

                      {isEnabled && (
                        <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2" role="group" aria-label="Tamaño de tarjeta">
                          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/40">Tamaño</span>
                          <div className="inline-flex rounded-lg border border-white/[0.08] bg-black/20 p-0.5">
                            {SIZE_OPTIONS.map(opt => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleSizeChange(item.id, opt.id)}
                                aria-pressed={currentSize === opt.id}
                                className={cn(
                                  'min-h-11 min-w-11 rounded-md px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]/40',
                                  currentSize === opt.id
                                    ? 'bg-[#d7ff3f]/15 text-[#d7ff3f]'
                                    : 'text-white/45 hover:text-white/75'
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative flex shrink-0 flex-col gap-3 border-t border-white/[0.07] bg-black/10 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4 sm:pb-4">
              <div className="text-[10px] text-white/40">
                <button type="button" onClick={handleOperationPreset} disabled={isSaving} className="mb-2 block min-h-11 rounded-lg border border-white/15 px-3 text-xs font-semibold text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]/40">Vista de 13 indicadores</button>
                <span className="font-semibold text-[#d7ff3f]">{enabledCount}</span> de <span className="font-semibold text-white/55">{availableWidgets.length}</span> visibles · S = 1 columna · M = 2 · L = fila completa. El ancho se adapta al espacio disponible.
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" onClick={onClose} variant="outline" disabled={isSaving} className="h-11 w-full rounded-xl border-white/[0.08] bg-white/[0.025] px-4 text-xs text-white/55 hover:bg-white/[0.05] hover:text-white sm:w-auto">
                  Cancelar
                </Button>
                <Button type="button" onClick={handleSave} disabled={isSaving} className="h-11 w-full rounded-xl bg-[#d7ff3f] px-4 text-xs font-bold text-black hover:bg-[#d7ff3f]/90 shadow-[0_0_22px_rgba(215,255,63,.12)] sm:w-auto">
                  {isSaving ? <><Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />Guardando</> : <><Save className="mr-2 h-3.5 w-3.5" />Guardar cambios</>}
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return createPortal(overlay, document.body);
}
