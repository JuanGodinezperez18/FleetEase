import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Reports from '@/app/(protected)/dashboard/reports/page';
import { generateExcelReport } from '@/lib/reports/excel-generator';
import { generatePDFReport } from '@/lib/reports/pdf-generator';

jest.mock('@/hooks/use-data', () => ({
  useData: () => ({
    financialRecords: [], vehicles: [], clients: [], partners: [], financialCategories: [],
    clientBalances: [], vehicleAssignmentLogs: [], selectedCompanyId: 'qa',
  }),
}));
jest.mock('@/contexts/auth-provider', () => ({ useAuth: () => ({ currentUser: { name: 'QA' } }) }));
jest.mock('@/lib/reports/excel-generator', () => ({ generateExcelReport: jest.fn(), downloadExcel: jest.fn() }));
jest.mock('@/lib/reports/pdf-generator', () => ({ generatePDFReport: jest.fn(), downloadPDF: jest.fn() }));
jest.mock('recharts', () => new Proxy({}, { get: (_, key) => key === '__esModule' ? true : () => null }));

test('no muestra totales ni exporta un periodo invertido o incompleto y permite corregirlo', async () => {
  const { container } = render(<Reports />);
  const [from, to] = Array.from(container.querySelectorAll('input[type=date]'));
  const pdf = screen.getByRole('button', { name: 'PDF' });
  const excel = screen.getByRole('button', { name: 'Excel' });
  fireEvent.change(from, { target: { value: '2026-12-01' } });
  fireEvent.change(to, { target: { value: '2026-11-30' } });
  expect(pdf).toBeDisabled();
  expect(excel).toBeDisabled();
  expect(screen.getByText('La fecha final no puede ser anterior a la fecha inicial.')).toBeVisible();
  expect(screen.queryByText('Ingresos totales')).not.toBeInTheDocument();
  fireEvent.click(pdf);
  fireEvent.click(excel);
  expect(generatePDFReport).not.toHaveBeenCalled();
  expect(generateExcelReport).not.toHaveBeenCalled();

  fireEvent.change(to, { target: { value: '' } });
  expect(screen.getByLabelText('Hasta')).toBeVisible();
  expect(screen.getByText('Selecciona las fechas de inicio y fin.')).toBeVisible();
  expect(excel).toBeDisabled();

  fireEvent.change(to, { target: { value: '2026-12-01' } });
  expect(pdf).toBeEnabled();
  expect(excel).toBeEnabled();
  expect(screen.getByText('Ingresos totales')).toBeVisible();
  fireEvent.click(excel);
  await waitFor(() => expect(generateExcelReport).toHaveBeenCalledTimes(1));
});

test('agrupa las descargas y muestra explícitamente cuándo no hay movimientos', () => {
  render(<Reports />);
  const exports = screen.getByRole('group', { name: 'Exportar reporte' });
  expect(exports).toContainElement(screen.getByRole('button', { name: 'PDF' }));
  expect(exports).toContainElement(screen.getByRole('button', { name: 'Excel' }));
  expect(screen.getByText('No hay ingresos ni gastos operativos en este periodo.')).toBeVisible();
  fireEvent.mouseDown(screen.getByRole('tab', {name:'Tendencias'}), {button:0,ctrlKey:false});
  expect(screen.getByRole('heading', {name:'Tendencia mensual del periodo'})).toBeVisible();
  expect(screen.getByText('No hay movimientos operativos en este periodo.')).toBeVisible();
});
