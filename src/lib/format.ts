/**
 * Small, dependency-free helpers used across pages.
 */

import type { SourceId } from '../types/brain';

export const SOURCE_LABELS: Record<SourceId, string> = {
  deepseek: 'DeepSeek',
  chatgpt: 'ChatGPT'
};

export const sourceLabel = (source: SourceId | null | undefined) =>
  source ? SOURCE_LABELS[source] ?? source : '';


export const APP_BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export const brainUrl = (path: string) => `${APP_BASE}/brain/${path.replace(/^\//, '')}`;

/** Attachments are stored as /brain/files/… so they follow the same base. */
export const mediaUrl = (path: string | null | undefined) => {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${APP_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
};

export const formatNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('en-US').format(value)
    : '—';

export const compactNumber = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value < 1000) return String(value);
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
};

export const formatBytes = (bytes: number | null | undefined) => {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
});

export const toDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDate = (value: string | null | undefined) => {
  const date = toDate(value);
  return date ? dateFormat.format(date) : '—';
};

export const formatDateTime = (value: string | null | undefined) => {
  const date = toDate(value);
  return date ? dateTimeFormat.format(date) : '—';
};

export const formatMonth = (value: string | null | undefined) => {
  if (!value) return 'Unknown';
  const [year, month] = value.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(date);
};

export const formatShortMonth = (value: string) => {
  const [year, month] = value.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit' }).format(date);
};

export const formatRelative = (value: string | null | undefined) => {
  const date = toDate(value);
  if (!date) return '';
  const diff = Date.now() - date.getTime();
  const day = 86_400_000;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < day) return `${Math.round(diff / 3_600_000)}h ago`;
  if (diff < 7 * day) return `${Math.round(diff / day)}d ago`;
  return formatDate(value);
};

export const timeOf = (value: string | null | undefined) => {
  const date = toDate(value);
  return date
    ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date)
    : '';
};

export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type TextPart = { text: string; match: boolean };

/** Split text into plain and matched parts for <mark> rendering. */
export const highlightParts = (text: string, terms: string[]): TextPart[] => {
  const words = [...new Set(terms.map(term => term.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .slice(0, 12);
  if (!words.length) return [{ text, match: false }];
  const pattern = new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'gi');
  return text
    .split(pattern)
    .filter(part => part !== '')
    .map((part, index) => ({ text: part, match: index % 2 === 1 }));
};

/** Build a window around the first match, for compact result snippets. */
export const snippetAround = (text: string, terms: string[], radius = 150) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!terms.length) return flat.slice(0, radius * 2) + (flat.length > radius * 2 ? '…' : '');
  const lower = flat.toLowerCase();
  let index = -1;
  for (const term of terms) {
    const at = lower.indexOf(term.toLowerCase());
    if (at >= 0 && (index < 0 || at < index)) index = at;
  }
  if (index < 0) return flat.slice(0, radius * 2) + (flat.length > radius * 2 ? '…' : '');
  const start = Math.max(0, index - radius);
  const end = Math.min(flat.length, index + radius * 2);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
};

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const stripMarkdown = (value: string) =>
  value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const truncate = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;

export const titleFrom = (value: string, max = 60) => {
  const clean = stripMarkdown(value).trim();
  if (!clean) return 'New conversation';
  return truncate(clean, max);
};

export const groupBy = <T, K extends string>(items: T[], key: (item: T) => K) => {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
};
