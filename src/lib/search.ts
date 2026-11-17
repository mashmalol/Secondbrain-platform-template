import type { SearchFilters, SearchResult } from '../types/brain';

export interface SearchStatus {
  state: 'idle' | 'loading' | 'ready' | 'error';
  detail?: string;
  total?: number;
  progress?: { done: number; total: number };
}

type Listener = () => void;

interface Pending {
  resolve: (value: { results: SearchResult[]; took: number; total: number }) => void;
  reject: (reason?: unknown) => void;
}

const createWorker = () =>
  new Worker(new URL('../workers/search.worker.ts', import.meta.url), { type: 'module' });

class BrainSearch {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private listeners = new Set<Listener>();
  private status: SearchStatus = { state: 'idle' };
  private initStarted = false;

  getStatus = () => this.status;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private setStatus(status: SearchStatus) {
    this.status = status;
    this.emit();
  }

  init = () => {
    if (typeof window === 'undefined') return;
    if (!this.worker) {
      this.worker = createWorker();
      this.worker.onmessage = event => this.onMessage(event.data);
      this.worker.onerror = event => {
        this.setStatus({ state: 'error', detail: event.message || 'Search worker crashed' });
        for (const pending of this.pending.values()) pending.reject(new Error('Search worker crashed'));
        this.pending.clear();
      };
    }
    if (!this.initStarted) {
      this.initStarted = true;
      this.setStatus({ state: 'loading', detail: 'Loading passages' });
      this.worker.postMessage({ type: 'init' });
    }
  };

  private onMessage(message: any) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'status') {
      if (message.status === 'ready') {
        this.setStatus({ state: 'ready', total: message.total, detail: message.detail });
      } else if (message.status === 'error') {
        this.setStatus({ state: 'error', detail: message.detail });
        for (const pending of this.pending.values()) pending.reject(new Error(message.detail || 'Search failed'));
        this.pending.clear();
      } else {
        this.setStatus({ state: 'loading', detail: message.detail });
      }
      return;
    }
    if (message.type === 'progress') {
      this.setStatus({
        state: 'loading',
        detail: 'Preparing the index',
        progress: { done: message.done, total: message.total }
      });
      return;
    }
    if (message.type === 'results') {
      const pending = this.pending.get(message.id);
      if (pending) {
        this.pending.delete(message.id);
        pending.resolve({ results: message.results as SearchResult[], took: message.took, total: message.total });
      }
      return;
    }
    if (message.type === 'failure') {
      const pending = this.pending.get(message.id);
      if (pending) {
        this.pending.delete(message.id);
        pending.reject(new Error(message.message));
      }
    }
  }

  search = (query: string, filters: SearchFilters = {}) => {
    this.init();
    if (!this.worker) return Promise.reject(new Error('Search is unavailable'));
    const id = ++this.seq;
    return new Promise<{ results: SearchResult[]; took: number; total: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'search', id, query, filters });
      window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error('Search timed out'));
      }, 30_000);
    });
  };
}

export const brainSearch = new BrainSearch();

export const searchBrain = (query: string, filters: SearchFilters = {}) => brainSearch.search(query, filters);

export const warmSearch = () => brainSearch.init();
