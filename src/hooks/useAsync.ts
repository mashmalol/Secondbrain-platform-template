import { useEffect, useState } from 'react';
import type { BrainMeta, SessionDetail, SessionMeta } from '../types/brain';
import { loadMeta, loadSession, loadSessions } from '../lib/brain';

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong loading this data.';

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ data: null, error: null, loading: true });

  useEffect(() => {
    let alive = true;
    setState(previous => ({ ...previous, loading: true, error: null }));
    load()
      .then(data => {
        if (alive) setState({ data, error: null, loading: false });
      })
      .catch(error => {
        if (alive) setState({ data: null, error: messageOf(error), loading: false });
      });
    return () => {
      alive = false;
    };
    // The caller owns the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}

export const useMeta = () => useAsync<BrainMeta>(loadMeta, []);
export const useSessions = () => useAsync<SessionMeta[]>(loadSessions, []);
export const useSession = (id: string | undefined) =>
  useAsync<SessionDetail | null>(() => (id ? loadSession(id) : Promise.resolve(null)), [id]);
