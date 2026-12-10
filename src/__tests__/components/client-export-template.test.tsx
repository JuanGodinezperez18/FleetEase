import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ExportDialog } from '@/app/(protected)/dashboard/clients/components/export-dialog';

test('la plantilla es una descarga CSV real, en blanco y separada de la exportación de datos', async () => {
  const user = userEvent.setup();
  const exportData = jest.fn();
  render(<ExportDialog clients={[]} onExport={exportData}><button>Opciones de exportación</button></ExportDialog>);
  await user.click(screen.getByRole('button', { name: 'Opciones de exportación' }));
  const link = screen.getByRole('link', { name: /descargar plantilla/i });
  const href = link.getAttribute('href')!;
  expect(href).toMatch(/^\/plantillas\/[^/]+\.csv$/);
  expect(link).toHaveAttribute('download', 'plantilla_clientes.csv');
  const content = readFileSync(resolve(process.cwd(), 'public', href.slice(1)), 'utf8');
  expect(content.replace(/^\uFEFF/, '').trim().split(/\r?\n/)).toEqual([
    'Nombre,Apellidos,Correo electrónico,Teléfono,Número de licencia,Vencimiento de licencia (AAAA-MM-DD)',
  ]);
  expect(exportData).not.toHaveBeenCalled();
});
