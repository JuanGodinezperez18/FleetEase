'use client';

import { useEffect } from 'react';

// Consume only the form-opening flag. Closing the form or reloading should not reopen it.
export function useOpenNewMovement(ready: boolean, openForm: () => void) {
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;

    url.searchParams.delete('new');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    openForm();
  }, [ready, openForm]);
}
