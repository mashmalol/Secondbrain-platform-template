import { useSyncExternalStore } from 'react';
import type { Continuation, ContinuationTurn } from '../types/brain';
import { local, readJson, writeJson } from './storage';
import { STORAGE_PREFIX } from './config';

const CONTINUATIONS_KEY = `${STORAGE_PREFIX}.continuations.v1`;
const MAX_CONTINUATIONS = 80;

type Listener = () => void;

const sort = (items: Continuation[]) =>
  [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

const isTurn = (value: unknown): value is ContinuationTurn => {
  if (!value || typeof value !== 'object') return false;
  const turn = value as Partial<ContinuationTurn>;
  return (
    typeof turn.id === 'string' &&
    (turn.role === 'user' || turn.role === 'assistant') &&
    typeof turn.content === 'string'
  );
};

class ContinuationStore {
  private items: Continuation[] = sort(
    readJson<Continuation[]>(local(), CONTINUATIONS_KEY, [])
      .filter(item => item && typeof item.sessionId === 'string' && Array.isArray(item.turns))
      .map(item => ({ ...item, turns: item.turns.filter(isTurn) }))
      .filter(item => item.turns.length > 0)
  );
  private listeners = new Set<Listener>();
  private snapshot: Continuation[] = this.items;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = this.items;
    for (const listener of this.listeners) listener();
  }

  private persist() {
    writeJson(local(), CONTINUATIONS_KEY, this.items.slice(0, MAX_CONTINUATIONS));
  }

  all = () => this.items;

  get = (sessionId: string) =>
    this.items.find(item => item.sessionId === sessionId) ?? null;

  set = (sessionId: string, turns: ContinuationTurn[]) => {
    if (!turns.length) {
      this.remove(sessionId);
      return;
    }
    const next: Continuation = {
      sessionId,
      turns,
      updatedAt: new Date().toISOString()
    };
    this.items = sort([next, ...this.items.filter(item => item.sessionId !== sessionId)]).slice(
      0,
      MAX_CONTINUATIONS
    );
    this.persist();
    this.emit();
  };

  remove = (sessionId: string) => {
    if (!this.items.some(item => item.sessionId === sessionId)) return;
    this.items = this.items.filter(item => item.sessionId !== sessionId);
    this.persist();
    this.emit();
  };

  clear = () => {
    if (!this.items.length) return;
    this.items = [];
    this.persist();
    this.emit();
  };

  importMany = (incoming: Continuation[]) => {
    let added = 0;
    for (const item of incoming) {
      if (!item || typeof item.sessionId !== 'string' || !Array.isArray(item.turns)) continue;
      const turns = item.turns.filter(isTurn);
      if (!turns.length) continue;
      if (this.items.some(existing => existing.sessionId === item.sessionId)) continue;
      this.items.push({
        sessionId: item.sessionId,
        turns,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString()
      });
      added += 1;
    }
    if (added) {
      this.items = sort(this.items).slice(0, MAX_CONTINUATIONS);
      this.persist();
      this.emit();
    }
    return added;
  };
}

export const continuationsStore = new ContinuationStore();

export const useContinuations = () =>
  useSyncExternalStore(
    continuationsStore.subscribe,
    continuationsStore.getSnapshot,
    continuationsStore.getSnapshot
  );

export const useContinuation = (sessionId: string | undefined) => {
  const items = useContinuations();
  return sessionId ? items.find(item => item.sessionId === sessionId) ?? null : null;
};
