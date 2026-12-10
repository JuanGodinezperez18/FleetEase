import { renderHook } from '@testing-library/react';
import { useOpenNewMovement } from '@/hooks/use-open-new-movement';

it('abre el formulario una vez cuando hay datos y conserva otros parámetros', () => {
  window.history.replaceState(null, '', '/dashboard/finanzas/income?source=qa&new=1#detail');
  const open = jest.fn();
  const { rerender } = renderHook(({ ready }) => useOpenNewMovement(ready, open), { initialProps: { ready: false } });
  expect(open).not.toHaveBeenCalled();
  rerender({ ready: true });
  expect(open).toHaveBeenCalledTimes(1);
  expect(window.location.search).toBe('?source=qa');
  expect(window.location.hash).toBe('#detail');
  rerender({ ready: false });
  rerender({ ready: true });
  expect(open).toHaveBeenCalledTimes(1);
});
