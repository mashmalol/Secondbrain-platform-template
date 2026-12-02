import { useSyncExternalStore } from 'react';
import type { Conversation } from '../types/brain';
import { local, readJson, writeJson } from './storage';
import { titleFrom, uid } from './format';
import { STORAGE_PREFIX } from './config';

const CONVERSATIONS_KEY = `${STORAGE_PREFIX}.conversations.v1`;
const MAX_CONVERSATIONS = 40;

type Listener = () => void;

const sort = (conversations: Conversation[]) =>
  [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

class ConversationStore {
  private conversations: Conversation[] = sort(
    readJson<Conversation[]>(local(), CONVERSATIONS_KEY, []).filter(
      conversation => Array.isArray(conversation.messages)
    )
  );
  private listeners = new Set<Listener>();
  private snapshot: Conversation[] = this.conversations;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = this.conversations;
    for (const listener of this.listeners) listener();
  }

  private persist() {
    writeJson(local(), CONVERSATIONS_KEY, this.conversations.slice(0, MAX_CONVERSATIONS));
  }

  all = () => this.conversations;

  get = (id: string) => this.conversations.find(conversation => conversation.id === id) ?? null;

  create = (sessionId?: string): Conversation => {
    const now = new Date().toISOString();
    const conversation: Conversation = {
      id: uid(),
      title: 'New conversation',
      createdAt: now,
      updatedAt: now,
      messages: [],
      sessionId
    };
    this.conversations = [conversation, ...this.conversations].slice(0, MAX_CONVERSATIONS);
    this.persist();
    this.emit();
    return conversation;
  };

  save = (conversation: Conversation) => {
    const firstUser = conversation.messages.find(message => message.role === 'user' && message.content.trim());
    const next: Conversation = {
      ...conversation,
      title:
        conversation.title && conversation.title !== 'New conversation'
          ? conversation.title
          : firstUser
            ? titleFrom(firstUser.content)
            : 'New conversation',
      updatedAt: new Date().toISOString()
    };
    const existing = this.conversations.findIndex(item => item.id === next.id);
    if (existing >= 0) this.conversations[existing] = next;
    else this.conversations.unshift(next);
    this.conversations = sort(this.conversations).slice(0, MAX_CONVERSATIONS);
    this.persist();
    this.emit();
  };

  rename = (id: string, title: string) => {
    this.conversations = this.conversations.map(conversation =>
      conversation.id === id ? { ...conversation, title: title.trim() || conversation.title } : conversation
    );
    this.persist();
    this.emit();
  };

  remove = (id: string) => {
    this.conversations = this.conversations.filter(conversation => conversation.id !== id);
    this.persist();
    this.emit();
  };

  importMany = (incoming: Conversation[]) => {
    const known = new Set(this.conversations.map(conversation => conversation.id));
    const added: Conversation[] = [];
    for (const conversation of incoming) {
      if (!conversation || typeof conversation.id !== 'string') continue;
      if (!Array.isArray(conversation.messages)) continue;
      if (known.has(conversation.id)) continue;
      known.add(conversation.id);
      added.push({
        id: conversation.id,
        title: typeof conversation.title === 'string' ? conversation.title : 'Imported conversation',
        createdAt: conversation.createdAt || new Date().toISOString(),
        updatedAt: conversation.updatedAt || new Date().toISOString(),
        messages: conversation.messages.filter(message => message && typeof message.content === 'string'),
        sessionId: typeof conversation.sessionId === 'string' ? conversation.sessionId : undefined
      });
    }
    if (!added.length) return 0;
    this.conversations = sort([...added, ...this.conversations]).slice(0, MAX_CONVERSATIONS);
    this.persist();
    this.emit();
    return added.length;
  };

  clear = () => {
    this.conversations = [];
    this.persist();
    this.emit();
  };
}

export const conversationsStore = new ConversationStore();

export const useConversations = () =>
  useSyncExternalStore(conversationsStore.subscribe, conversationsStore.getSnapshot, conversationsStore.getSnapshot);
