import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Archive02Icon,
  Bookmark02Icon,
  Calendar03Icon,
  Idea01Icon,
  Image01Icon,
  MessageMultiple01Icon,
  Search01Icon,
  SparklesIcon,
  Cancel01Icon
} from '@hugeicons/core-free-icons';
import BranchedMenu from '../components/reactbits/BranchedMenu';
import { EmptyState, LoadingBlock } from '../components/ui/Bits';
import { useSessions } from '../hooks/useAsync';
import { compactNumber, formatDate, formatMonth, sourceLabel } from '../lib/format';
import type { SessionMeta, SourceId } from '../types/brain';

type Sort = 'newest' | 'oldest' | 'largest';
type SourceFilter = SourceId | 'all';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest first' }
];

const matches = (session: SessionMeta, terms: string[]) => {
  if (!terms.length) return true;
  const haystack = `${session.title} ${session.preview} ${session.topics.join(' ')} ${session.month}`.toLowerCase();
  return terms.every(term => haystack.includes(term));
};

export function ArchivePage() {
  const sessions = useSessions();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const [source, setSource] = useState<SourceFilter>('all');

  const monthParam = params.get('month');
  const selected = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : 'all';

  const rows = sessions.data ?? [];

  const tree = useMemo(() => {
    const years = new Map<string, Map<string, SessionMeta[]>>();
    for (const session of rows) {
      const year = session.month.slice(0, 4);
      const months = years.get(year) ?? new Map<string, SessionMeta[]>();
      const list = months.get(session.month) ?? [];
      list.push(session);
      months.set(session.month, list);
      years.set(year, months);
    }
    const items = [
      { value: 'all', label: 'All sessions' },
      ...[...years.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([year, months]) => ({
          value: year,
          label: year,
          children: [...months.entries()]
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([month, list]) => ({
              value: month,
              label: `${formatMonth(month).split(' ')[0]} · ${list.length}`,
              icon: Calendar03Icon
            }))
        }))
    ];
    const latestYear = [...years.keys()].sort((a, b) => b.localeCompare(a))[0] ?? '';
    return { items, latestIndex: Math.max(0, items.findIndex(item => item.value === latestYear)) };
  }, [rows]);

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = rows.filter(
      session =>
        (selected === 'all' || session.month === selected) &&
        (source === 'all' || session.source === source) &&
        matches(session, terms)
    );
    if (sort === 'oldest') list.sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''));
    else if (sort === 'largest') list.sort((a, b) => b.tokens - a.tokens);
    else list.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    return list;
  }, [rows, query, selected, sort, source]);

  const setMonth = (month: string) => {
    const next = new URLSearchParams(params);
    if (month === 'all' || !month) next.delete('month');
    else next.set('month', month);
    setParams(next, { replace: true });
  };

  if (sessions.loading) {
    return (
      <div className="shell">
        <LoadingBlock label="Loading sessions" />
      </div>
    );
  }

  if (sessions.error || !sessions.data) {
    return (
      <div className="shell">
        <EmptyState
          icon={<HugeiconsIcon icon={Archive02Icon} size={20} strokeWidth={1.8} />}
          title="The archive could not be loaded"
          description={sessions.error ?? 'Run the data build and reload the page.'}
        />
      </div>
    );
  }

  const monthLabel = selected === 'all' ? 'the whole archive' : formatMonth(selected);

  return (
    <div className="shell page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">The archive</div>
          <h1 className="page-title">Every conversation, in one room.</h1>
          <p className="page-sub">
            {rows.length} sessions from {formatDate(rows[rows.length - 1]?.createdAt)} to{' '}
            {formatDate(rows[0]?.updatedAt)}. Open any thread to read the prompts, the answers, the reasoning between
            them, and the files that travelled with them.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/brain" className="btn btn--primary">
            <HugeiconsIcon icon={SparklesIcon} size={15} strokeWidth={2} />
            Ask about a project
          </Link>
        </div>
      </div>

      <div className="archive-layout">
        <aside className="archive-tree panel">
          <div className="archive-tree__head">
            <span className="archive-tree__title">Timeline</span>
            <span className="count">{rows.length}</span>
          </div>
          <div className="archive-tree__scroll">
            <BranchedMenu
              items={tree.items}
              defaultOpen={tree.latestIndex}
              defaultActive={selected}
              onSelect={value => setMonth(value)}
              color="#e4e4e7"
              accentColor="#cdbcff"
              lineColor="rgba(255, 255, 255, 0.13)"
              width={252}
              rowHeight={34}
              indent={36}
              trunk={13}
              fontSize={13}
            />
          </div>
        </aside>

        <section className="archive-main">
          <div className="toolbar">
            <div className="search-field">
              <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={1.9} />
              <input
                className="input"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Filter titles, previews, topics…"
                aria-label="Filter sessions"
              />
            </div>
            <select
              className="select"
              value={sort}
              onChange={event => setSort(event.target.value as Sort)}
              aria-label="Sort sessions"
              style={{ width: 160, height: 38 }}
            >
              {SORTS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className="chips" role="group" aria-label="Filter by provider">
              {(['all', 'deepseek', 'chatgpt'] as SourceFilter[]).map(value => (
                <button
                  key={value}
                  type="button"
                  className="chip chip--button"
                  data-on={source === value ? '' : undefined}
                  onClick={() => setSource(value)}
                >
                  {value === 'all' ? 'All sources' : sourceLabel(value)}
                </button>
              ))}
            </div>
            <span className="toolbar__spacer" />
            {selected !== 'all' ? (
              <button type="button" className="chip chip--button" data-on onClick={() => setMonth('all')}>
                {monthLabel}
                <HugeiconsIcon icon={Cancel01Icon} size={11} strokeWidth={2.4} />
              </button>
            ) : null}
            <span className="count">
              {filtered.length} {filtered.length === 1 ? 'session' : 'sessions'}
            </span>
          </div>

          {filtered.length ? (
            <div className="session-list">
              {filtered.map((session, index) => (
                <Link
                  key={session.id}
                  to={`/session/${session.id}`}
                  className="session-card"
                  data-media={session.hasMedia ? '' : undefined}
                >
                  <span className="session-card__index">{String(index + 1).padStart(2, '0')}</span>
                  <div className="session-card__body">
                    <div className="session-card__title">
                      <span>{session.title}</span>
                      {session.pinned ? <HugeiconsIcon icon={Bookmark02Icon} size={13} strokeWidth={2} /> : null}
                    </div>
                    <div className="session-card__meta">
                      <span className="source-tag" data-source={session.source}>
                        {sourceLabel(session.source)}
                      </span>
                      <span>{formatDate(session.updatedAt)}</span>
                      <i aria-hidden="true" />
                      <span>
                        {session.messageCount} {session.messageCount === 1 ? 'message' : 'messages'}
                      </span>
                      <i aria-hidden="true" />
                      <span>{compactNumber(session.tokens)} tokens</span>
                      <i aria-hidden="true" />
                      <span>{session.topics.length} topics</span>
                    </div>
                    <p className="session-card__preview">{session.preview}</p>
                    {session.topics.length ? (
                      <div className="session-card__topics">
                        {session.topics.slice(0, 5).map(topic => (
                          <span key={topic} className="chip">
                            {topic}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="session-card__aside">
                    <span className="session-card__count">
                      {session.messageCount} {session.messageCount === 1 ? 'turn' : 'turns'}
                    </span>
                    <div className="session-card__badges">
                      {session.hasThinking ? (
                        <span className="mini-badge" data-thinking title="Has reasoning blocks">
                          <HugeiconsIcon icon={Idea01Icon} size={12} strokeWidth={2} />
                        </span>
                      ) : null}
                      {session.hasMedia ? (
                        <span className="mini-badge" data-media title="Has attachments">
                          <HugeiconsIcon icon={Image01Icon} size={12} strokeWidth={2} />
                        </span>
                      ) : null}
                      <span className="mini-badge" title={`${session.attachmentCount} attachments`}>
                        <HugeiconsIcon icon={MessageMultiple01Icon} size={12} strokeWidth={2} />
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<HugeiconsIcon icon={Search01Icon} size={20} strokeWidth={1.8} />}
              title={`No sessions in ${monthLabel} match “${query}”`}
              description="Try a broader term, or clear the month filter to look across the whole archive."
              action={
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQuery('');
                    setMonth('all');
                  }}
                >
                  Clear filters
                </button>
              }
            />
          )}
        </section>
      </div>
    </div>
  );
}
