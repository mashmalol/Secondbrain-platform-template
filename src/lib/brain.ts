import type { BrainMeta, SessionDetail, SessionMeta } from '../types/brain';
import { brainUrl } from './format';

const metaCache = { promise: null as Promise<BrainMeta> | null, value: null as BrainMeta | null };
const sessionsCache = {
  promise: null as Promise<SessionMeta[]> | null,
  value: null as SessionMeta[] | null
};
const sessionCache = new Map<string, SessionDetail>();
const sessionPromises = new Map<string, Promise<SessionDetail>>();

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(brainUrl(path), { signal });
  if (!response.ok) {
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  return (await response.json()) as T;
}

export const loadMeta = async (): Promise<BrainMeta> => {
  if (metaCache.value) return metaCache.value;
  if (!metaCache.promise) {
    metaCache.promise = getJson<BrainMeta>('meta.json').then(value => {
      metaCache.value = value;
      return value;
    });
  }
  return metaCache.promise;
};

export const loadSessions = async (): Promise<SessionMeta[]> => {
  if (sessionsCache.value) return sessionsCache.value;
  if (!sessionsCache.promise) {
    sessionsCache.promise = getJson<SessionMeta[]>('sessions.json').then(value => {
      sessionsCache.value = value;
      return value;
    });
  }
  return sessionsCache.promise;
};

export const loadSession = async (id: string): Promise<SessionDetail> => {
  const cached = sessionCache.get(id);
  if (cached) return cached;
  const pending = sessionPromises.get(id);
  if (pending) return pending;
  const promise = getJson<SessionDetail>(`sessions/${id}.json`).then(value => {
    sessionCache.set(id, value);
    sessionPromises.delete(id);
    return value;
  });
  sessionPromises.set(id, promise);
  return promise;
};

export const peekSession = (id: string) => sessionCache.get(id) ?? null;

export const preloadSession = (id: string) => {
  void loadSession(id).catch(() => {});
};

export const clearBrainCache = () => {
  metaCache.promise = null;
  metaCache.value = null;
  sessionsCache.promise = null;
  sessionsCache.value = null;
  sessionCache.clear();
  sessionPromises.clear();
};

export const getSessionMeta = (sessions: SessionMeta[], id: string) =>
  sessions.find(session => session.id === id) ?? null;
