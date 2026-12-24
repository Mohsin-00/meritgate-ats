import { useCallback, useEffect, useRef, useState } from 'react';
import { api, messageOf } from './api.ts';

/** Loads JSON and keeps the last good data on screen while reloading. Pass null to skip. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path: null, data: null, error: null,
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const ticket = ++latest.current;
    try {
      const data = await api<T>('GET', path);
      if (ticket === latest.current) setState({ path, data, error: null });
    } catch (err) {
      if (ticket === latest.current) setState((prev) => ({ path, data: prev.path === path ? prev.data : null, error: messageOf(err) }));
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
