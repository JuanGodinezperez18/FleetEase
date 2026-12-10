
"use client";

import React, { useId, useMemo, useState } from 'react';
import type { Client } from '@/types';
import type { ClientMetric } from '@/hooks/use-client-analytics';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Users, TrendingDown, UserX, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { StaggerContainer, StaggerItem } from '@/components/animations/modern-transitions';
import { infallibleNormalizeDate } from '@/lib/date-utils';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import {
  MetricCard,
  InteractiveMetricCard,
} from '@/components/dashboard/components/MetricCard';
import {
  PaymentRiskBadge,
  LicenseStatusBadge,
} from '@/components/clients/client-status-badges';

interface ClientDashboardProps {
  clients: Client[];
  clientMetrics: ClientMetric[];
  onCardClick: (cardType: 'debtors' | 'criticalClients') => void;
}

const BEHAVIOR_COLORS: Record<string, string> = {
  Excelente: '#34d399',
  Bueno: '#d7ff3f',
  Regular: '#fbbf24',
  Riesgoso: '#fb923c',
  Crítico: '#fb7185',
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#0e1117]/95 p-3 text-xs text-white shadow-xl backdrop-blur-md">
        <p className="mb-1 font-semibold text-white/80">{label}</p>
        {payload.map((p: any, index: number) => (
          <p key={index} className="text-white/60">
            {p.name}: <span className="font-semibold text-white">{p.value}</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export const ClientDashboard: React.FC<ClientDashboardProps> = ({ clients, clientMetrics, onCardClick }) => {
  const overallStats = useMemo(() => {
    const activeClients = clients.filter(c => c.status === 'active' && !c.isDeleted);
    const activeClientIds = new Set(activeClients.map(c => c.id));
    const activeClientMetrics = clientMetrics.filter(m => activeClientIds.has(m.clientId));

    const debtors = activeClientMetrics.filter(m => m.currentBalance > 0);
    const totalDebt = debtors.reduce((sum, m) => sum + m.currentBalance, 0);

    const behaviorCounts = activeClientMetrics.reduce((acc, metric) => {
      acc[metric.paymentBehavior] = (acc[metric.paymentBehavior] || 0) + 1;
      return acc;
    }, {} as Record<ClientMetric['paymentBehavior'], number>);

    const criticalClients = activeClientMetrics.filter(m => m.currentBalance > 6000);

    const topDebtors = [...debtors]
      .sort((a, b) => b.currentBalance - a.currentBalance)
      .slice(0, 5);

    const byExpiry = (a: ClientMetric, b: ClientMetric) =>
      (a.daysUntilLicenseExpiry ?? Number.MAX_SAFE_INTEGER) -
      (b.daysUntilLicenseExpiry ?? Number.MAX_SAFE_INTEGER);
    const expiringLicenses = activeClientMetrics.filter(m => m.licenseStatus === 'Próxima a Vencer').sort(byExpiry);
    const expiredLicenses = activeClientMetrics.filter(m => m.licenseStatus === 'Vencida').sort(byExpiry);

    return {
      activeClientCount: activeClients.length,
      totalDebt,
      debtorsCount: debtors.length,
      criticalClientsCount: criticalClients.length,
      behaviorDistribution: Object.entries(behaviorCounts).map(([name, value]) => ({
        name,
        Clientes: value,
      })),
      topDebtors,
      expiringLicenses,
      expiredLicenses,
    };
  }, [clients, clientMetrics]);

  const chartKey = overallStats.behaviorDistribution.map(d => d.Clientes).join('-');

  const getClientName = (clientId: string): string => {
    const client = clients.find(c => c.id === clientId);
    return client ? `${client.firstname} ${client.lastname}` : 'Desconocido';
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <StaggerContainer className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StaggerItem>
          <MetricCard
            title="Clientes activos"
            value={overallStats.activeClientCount}
            description="Con estado activo"
            icon={<Users className="h-5 w-5" strokeWidth={1.75} />}
          />
        </StaggerItem>
        <StaggerItem>
          <InteractiveMetricCard
            title="Saldo por cobrar"
            value={formatCurrency(overallStats.totalDebt)}
            description={`De ${overallStats.debtorsCount} deudores`}
            icon={<TrendingDown className="h-5 w-5" strokeWidth={1.75} />}
            variant={overallStats.totalDebt > 0 ? 'danger' : 'default'}
            onClick={() => onCardClick('debtors')}
          />
        </StaggerItem>
        <StaggerItem>
          <InteractiveMetricCard
            title="Clientes críticos"
            value={overallStats.criticalClientsCount}
            description="Deuda superior a $6,000"
            icon={<UserX className="h-5 w-5" strokeWidth={1.75} />}
            variant={overallStats.criticalClientsCount > 0 ? 'warning' : 'default'}
            onClick={() => onCardClick('criticalClients')}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricCard
            title="Licencias por vencer"
            value={overallStats.expiringLicenses.length}
            description={`Hoy y próximos 30 días · ${overallStats.expiredLicenses.length} vencida${overallStats.expiredLicenses.length === 1 ? '' : 's'}`}
            icon={<AlertTriangle className="h-5 w-5" strokeWidth={1.75} />}
            variant={overallStats.expiredLicenses.length > 0 ? 'danger' : overallStats.expiringLicenses.length > 0 ? 'warning' : 'default'}
          />
        </StaggerItem>
      </StaggerContainer>

      <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-3">
        <Card className="rounded-[20px] border-white/[0.07] bg-[#0e1117] text-white shadow-[0_18px_50px_rgba(0,0,0,.22)] lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">
              Comportamiento de pago
            </CardTitle>
            <CardDescription className="text-xs text-white/40">
              Distribución por historial
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[240px] sm:h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                key={chartKey}
                data={overallStats.behaviorDistribution}
                layout="vertical"
                margin={{ left: 4, right: 12 }}
              >
                <XAxis type="number" hide />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={80}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar
                  dataKey="Clientes"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={22}
                  isAnimationActive
                  animationDuration={850}
                  animationEasing="ease-out"
                >
                  {overallStats.behaviorDistribution.map(entry => (
                    <Cell
                      key={entry.name}
                      fill={BEHAVIOR_COLORS[entry.name] || '#d7ff3f'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="rounded-[20px] border-white/[0.07] bg-[#0e1117] text-white shadow-[0_18px_50px_rgba(0,0,0,.22)] lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">
              Top 5 deudores
            </CardTitle>
            <CardDescription className="text-xs text-white/40">
              Mayores saldos pendientes
            </CardDescription>
          </CardHeader>
          <CardContent>
            {overallStats.topDebtors.length === 0 ? (
              <p className="py-8 text-center text-sm text-white/35">Sin deudores activos</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-white/[0.06] hover:bg-transparent">
                    <TableHead className="text-white/40">Cliente</TableHead>
                    <TableHead className="text-white/40">Riesgo</TableHead>
                    <TableHead className="text-right text-white/40">Saldo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overallStats.topDebtors.map(metric => (
                    <TableRow key={metric.clientId} className="border-white/[0.06] hover:bg-white/[0.03]">
                      <TableCell>
                        <Link
                          href={`/dashboard/clients/${metric.clientId}/transactions`}
                          className="font-medium text-white/90 hover:text-[#d7ff3f]"
                        >
                          {getClientName(metric.clientId)}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <PaymentRiskBadge level={metric.paymentBehavior} />
                      </TableCell>
                      <TableCell className="text-right font-mono text-rose-300">
                        {formatCurrency(metric.currentBalance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <LicenseAlertList
          title="Licencias próximas a vencer"
          description="Vencen hoy o en los próximos 30 días."
          emptyMessage="Sin licencias por vencer"
          metrics={overallStats.expiringLicenses}
          clients={clients}
        />
        <LicenseAlertList
          title="Licencias vencidas"
          description="Ya pasó su fecha de vencimiento."
          emptyMessage="Sin licencias vencidas"
          metrics={overallStats.expiredLicenses}
          clients={clients}
        />
      </div>
    </div>
  );
};

function LicenseAlertList({ title, description, emptyMessage, metrics, clients }: {
  title: string;
  description: string;
  emptyMessage: string;
  metrics: ClientMetric[];
  clients: Client[];
}) {
  const headingId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const visibleMetrics = expanded ? metrics : metrics.slice(0, 5);
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-[20px] border border-white/[0.07] bg-[#0e1117] text-white">
      <div className="p-4 pb-2 sm:p-5 sm:pb-2">
        <h2 className="text-sm font-semibold"><span id={headingId}>{title}</span> <span className="text-white/65">({metrics.length})</span></h2>
        <p className="mt-1 text-xs text-white/60">{description}</p>
      </div>
      {metrics.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-white/60">{emptyMessage}</p>
      ) : (
        <div className="px-4 pb-4 sm:px-5">
          <ul id={listId} className="divide-y divide-white/[0.08]">
            {visibleMetrics.map(metric => {
              const client = clients.find(c => c.id === metric.clientId);
              const expiryDate = client ? infallibleNormalizeDate(client.licenseExpiry) : null;
              return (
                <li key={metric.clientId} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
                  <Link
                    href={`/dashboard/clients/${metric.clientId}/documents`}
                    className="min-w-0 break-words py-1 font-medium text-white/90 hover:text-[#d7ff3f]"
                  >
                    {client ? `${client.firstname} ${client.lastname}` : 'Desconocido'}
                  </Link>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <LicenseStatusBadge status={metric.licenseStatus} />
                    <span className="text-xs text-white/60">{expiryDate ? format(expiryDate, 'dd MMM yyyy', { locale: es }) : 'N/A'}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {metrics.length > 5 && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
              <p className="text-xs text-white/65">Mostrando {visibleMetrics.length} de {metrics.length}</p>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => setExpanded(value => !value)}
                className="min-h-11 rounded-md px-2 text-sm font-medium text-[#d7ff3f] hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7ff3f]"
              >
                {expanded ? 'Mostrar solo 5' : `Ver las ${metrics.length} licencias`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
