import type { ChatTurn, Continuation, Conversation, Note } from '../types/brain';
import { continuationsStore } from './continuations';
import { conversationsStore } from './conversations';
import { notesStore } from './notes';
import { APP_NAME, BACKUP_APP, STORAGE_PREFIX } from './config';

const APP = BACKUP_APP;
const VERSION = 1;

export interface Backup {
  app: typeof APP;
  version: number;
  exportedAt: string;
  notes: Note[];
  conversations: Conversation[];
  continuations?: Continuation[];
}

export const createBackup = (): Backup => ({
  app: APP,
  version: VERSION,
  exportedAt: new Date().toISOString(),
  notes: notesStore.all(),
  conversations: conversationsStore.all(),
  continuations: continuationsStore.all()
});

export const backupFilename = () => {
  const date = new Date().toISOString().slice(0, 10);
  return `${STORAGE_PREFIX}-backup-${date}.json`;
};

export const downloadBackup = () => {
  const blob = new Blob([JSON.stringify(createBackup(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = backupFilename();
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const isTurn = (value: unknown): value is ChatTurn => {
  if (!value || typeof value !== 'object') return false;
  const turn = value as Partial<ChatTurn>;
  return typeof turn.id === 'string' && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string';
};

export const importBackup = async (file: File) => {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const backup = parsed as Partial<Backup>;
  if (!backup || backup.app !== APP || !Array.isArray(backup.notes) || !Array.isArray(backup.conversations)) {
    throw new Error(`That does not look like a ${APP_NAME} backup.`);
  }

  const notes = backup.notes.filter(
    note => note && typeof note.id === 'string' && typeof note.content === 'string'
  );
  const conversations = backup.conversations
    .filter(conversation => conversation && typeof conversation.id === 'string' && Array.isArray(conversation.messages))
    .map(conversation => ({
      ...conversation,
      messages: conversation.messages.filter(isTurn)
    }));

  const addedNotes = notesStore.importMany(notes);
  const addedConversations = conversationsStore.importMany(conversations);
  const addedContinuations = Array.isArray(backup.continuations)
    ? continuationsStore.importMany(backup.continuations)
    : 0;
  return {
    addedNotes,
    addedConversations,
    addedContinuations,
    skippedNotes: notes.length - addedNotes,
    skippedConversations: conversations.length - addedConversations
  };
};
