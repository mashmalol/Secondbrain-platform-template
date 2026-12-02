import { useSyncExternalStore } from 'react';
import type { Note } from '../types/brain';
import { local, readJson, writeJson } from './storage';
import { uid } from './format';
import { STORAGE_PREFIX } from './config';

const NOTES_KEY = `${STORAGE_PREFIX}.notes.v1`;
const MAX_NOTES = 400;

type Listener = () => void;

class NotesStore {
  private notes: Note[] = readJson<Note[]>(local(), NOTES_KEY, []);
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.notes;

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private persist() {
    writeJson(local(), NOTES_KEY, this.notes.slice(0, MAX_NOTES));
  }

  private sort() {
    this.notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  all = () => this.notes;

  get = (id: string) => this.notes.find(note => note.id === id) ?? null;

  add = (input: { title?: string; content: string; tags?: string[]; sessionId?: string; messageId?: number }) => {
    const now = new Date().toISOString();
    const note: Note = {
      id: uid(),
      title: input.title?.trim() || 'Untitled note',
      content: input.content,
      tags: (input.tags ?? []).map(tag => tag.trim()).filter(Boolean).slice(0, 12),
      createdAt: now,
      updatedAt: now,
      sessionId: input.sessionId,
      messageId: input.messageId
    };
    this.notes = [note, ...this.notes].slice(0, MAX_NOTES);
    this.persist();
    this.emit();
    return note;
  };

  update = (id: string, patch: Partial<Pick<Note, 'title' | 'content' | 'tags'>>) => {
    this.notes = this.notes.map(note =>
      note.id === id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note
    );
    this.sort();
    this.persist();
    this.emit();
  };

  remove = (id: string) => {
    this.notes = this.notes.filter(note => note.id !== id);
    this.persist();
    this.emit();
  };

  importMany = (incoming: Note[]) => {
    const known = new Set(this.notes.map(note => note.id));
    const added: Note[] = [];
    for (const note of incoming) {
      if (!note || typeof note.id !== 'string' || typeof note.content !== 'string') continue;
      if (known.has(note.id)) continue;
      known.add(note.id);
      added.push({
        id: note.id,
        title: typeof note.title === 'string' && note.title.trim() ? note.title : 'Untitled note',
        content: note.content,
        tags: Array.isArray(note.tags) ? note.tags.filter(tag => typeof tag === 'string').slice(0, 12) : [],
        createdAt: note.createdAt || new Date().toISOString(),
        updatedAt: note.updatedAt || new Date().toISOString(),
        sessionId: typeof note.sessionId === 'string' ? note.sessionId : undefined,
        messageId: typeof note.messageId === 'number' ? note.messageId : undefined
      });
    }
    if (!added.length) return 0;
    this.notes = [...added, ...this.notes].slice(0, MAX_NOTES);
    this.sort();
    this.persist();
    this.emit();
    return added.length;
  };

  clear = () => {
    this.notes = [];
    this.persist();
    this.emit();
  };
}

export const notesStore = new NotesStore();

export const useNotes = () => useSyncExternalStore(notesStore.subscribe, notesStore.getSnapshot, notesStore.getSnapshot);

export const searchNotes = (query: string) => {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return notesStore.all();
  return notesStore.all().filter(note => {
    const haystack = `${note.title} ${note.tags.join(' ')} ${note.content}`.toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
};
