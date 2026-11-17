import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowRight01Icon,
  Cancel01Icon,
  FilterIcon,
  Idea01Icon,
  Search01Icon,
  SparklesIcon
} from '@hugeicons/core-free-icons';
import { EmptyState, Spinner } from '../components/ui/Bits';
import { brainSearch, searchBrain, warmSearch } from '../lib/search';
import { formatDate, highlightParts, snippetAround, sourceLabel } from '../lib/format';
import type { Role, SearchResult, SourceId } from '../types/brain';

const EXAMPLES = ['persona prompt', 'design system', 'export strategy', 'contract terms', 'soda generator'];
type RoleFilter = Role | 'all';
type SourceFilter = SourceId | 'all';

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const [role, setRole] = useState<RoleFilter>('all');
  const [source, setSource] = useState<SourceFilter>('all');
  const [includeThinking, setIncludeThinking] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [took, setTook] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const status = useSyncExternalStore(brainSearch.subscribe, brainSearch.getStatus);
  const focus = params.get('focus') === '1';

  useEffect(() => {
    warmSearch();
  }, []);

  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(timer);
  }, [focus]);

  useEffect(() => {
    const trimmed = query.trim();
    const next = new URLSearchParams(params);
    if (trimmed) next.set('q', trimmed);
    else next.delete('q');
    if (next.toString() !== params.toString()) setParams(next, { replace: true });

    if (trimmed.length < 2) {
      setResults([]);
      setTotal(0);
      setTook(0);
      setSearching(false);
      setError(null);
      return;
    }

    setSearching(true);
    setError(null);
    let alive = true;
    const timer = window.setTimeout(() => {
      searchBrain(trimmed, {
        role,
        source,
        includeThinking,
        from: from || undefined,
        to: to || undefined,
        limit: 60
      })
        .then(response => {
          if (!alive) return;
          setResults(response.results);
          setTotal(response.total);
          setTook(response.took);
        })
        .catch(reason => {
          if (!alive) return;
          setError(reason instanceof Error ? reason.message : 'Search failed');
          setResults([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 280);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // params/setParams are intentionally excluded: the URL follows the query, not the other way around.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, role, source, includeThinking, from, to]);

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; title: string; source: SourceId; rows: SearchResult[] }>();
    for (const result of results) {
      const group = map.get(result.sessionId) ?? {
        id: result.sessionId,
        title: result.sessionTitle,
        source: result.source,
        rows: []
      };
      group.rows.push(result);
      map.set(result.sessionId, group);
    }
    return [...map.values()];
  }, [results]);

  const filtersActive = role !== 'all' || source !== 'all' || includeThinking || Boolean(from) || Boolean(to);
  const clearFilters = () => {
    setRole('all');
    setSource('all');
    setIncludeThinking(false);
    setFrom('');
    setTo('');
  };

  return (
    <div className="shell page search-page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">Search</div>
          <h1 className="page-title">Find the exact thing you said.</h1>
          <p className="page-sub">
            Full-text search across every prompt, answer, and — when you ask for it — the reasoning in between. Quote a
            phrase for an exact match, or use <span className="mono">from:</span> and <span className="mono">role:</span>{' '}
            inside the query.
          </p>
        </div>
      </div>

      <div className="search-bar">
        <HugeiconsIcon icon={Search01Icon} size={19} strokeWidth={1.8} />
        <input
          ref={inputRef}
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search 1,674 messages…"
          aria-label="Search the archive"
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear search">
            <HugeiconsIcon icon={Cancel01Icon} size={15} strokeWidth={2} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>

      <div className="search-filters">
        <span className="faint" style={{ fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          <HugeiconsIcon icon={FilterIcon} size={12} strokeWidth={2} /> Filters
        </span>
        {(['all', 'user', 'assistant'] as RoleFilter[]).map(value => (
          <button
            key={value}
            type="button"
            className="chip chip--button"
            data-on={role === value ? '' : undefined}
            onClick={() => setRole(value)}
          >
            {value === 'all' ? 'Everyone' : value === 'user' ? 'You' : 'Assistant'}
          </button>
        ))}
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
        <button
          type="button"
          className="chip chip--button"
          data-on={includeThinking ? '' : undefined}
          onClick={() => setIncludeThinking(value => !value)}
        >
          <HugeiconsIcon icon={Idea01Icon} size={12} strokeWidth={2} />
          Include reasoning
        </button>
        <label className="row" style={{ gap: 6 }}>
          <span className="faint" style={{ fontSize: 11 }}>
            From
          </span>
          <input
            type="month"
            className="input"
            value={from}
            onChange={event => setFrom(event.target.value)}
            style={{ width: 140, height: 32, fontSize: 12 }}
            aria-label="Search from month"
          />
        </label>
        <label className="row" style={{ gap: 6 }}>
          <span className="faint" style={{ fontSize: 11 }}>
            To
          </span>
          <input
            type="month"
            className="input"
            value={to}
            onChange={event => setTo(event.target.value)}
            style={{ width: 140, height: 32, fontSize: 12 }}
            aria-label="Search to month"
          />
        </label>
        {filtersActive ? (
          <button type="button" className="chip chip--button" onClick={clearFilters}>
            Clear filters
            <HugeiconsIcon icon={Cancel01Icon} size={11} strokeWidth={2.4} />
          </button>
        ) : null}
        <span className="toolbar__spacer" />
        <span className="count">
          {status.state === 'ready'
            ? `${status.total ?? 0} passages indexed`
            : status.state === 'loading'
              ? 'Indexing…'
              : status.state === 'error'
                ? 'Index unavailable'
                : 'Index on demand'}
        </span>
      </div>

      <div className="search-status">
        {error ? (
          <span style={{ color: 'var(--rose)' }}>{error}</span>
        ) : query.trim().length < 2 ? (
          <span>Type at least two characters to search. Quotes keep phrases together.</span>
        ) : searching || status.state === 'loading' ? (
          <>
            <Spinner />
            <span>
              {status.state === 'loading' && status.progress
                ? `Preparing the index · ${status.progress.done}/${status.progress.total}`
                : 'Searching the archive'}
            </span>
          </>
        ) : (
          <span>
            {results.length} passages across {groups.length} {groups.length === 1 ? 'session' : 'sessions'} ·{' '}
            {total} ranked · {took.toFixed(0)} ms
          </span>
        )}
      </div>

      {query.trim().length < 2 ? (
        <EmptyState
          icon={<HugeiconsIcon icon={SparklesIcon} size={20} strokeWidth={1.8} />}
          title="Start with a phrase, a project, or a half-memory."
          description="Try one of these, or type your own. Search is local and instant once the index is warm."
          action={
            <div className="search-empty-hints">
              {EXAMPLES.map(example => (
                <button
                  key={example}
                  type="button"
                  className="chip chip--button"
                  onClick={() => {
                    setQuery(example);
                    inputRef.current?.focus();
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          }
        />
      ) : !searching && !error && !results.length ? (
        <EmptyState
          icon={<HugeiconsIcon icon={Search01Icon} size={20} strokeWidth={1.8} />}
          title={`No passages for “${query.trim()}”`}
          description="Try fewer or different words. You can also include reasoning blocks, or clear the date filters."
          action={
            filtersActive ? (
              <button type="button" className="btn" onClick={clearFilters}>
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div>
          {groups.map(group => (
            <section key={group.id} className="search-group">
              <div className="search-group__head">
                <Link to={`/session/${group.id}`}>{group.title}</Link>
                <span className="source-tag" data-source={group.source}>
                  {sourceLabel(group.source)}
                </span>
                <span className="search-group__meta">
                  {group.rows.length} {group.rows.length === 1 ? 'passage' : 'passages'}
                </span>
              </div>
              {group.rows.map(result => {
                const snippet = snippetAround(result.text, result.matches, 150);
                return (
                  <Link
                    key={`${result.id}-${result.messageId}`}
                    className="result-card"
                    to={`/session/${result.sessionId}?m=${result.messageId}`}
                  >
                    <span className="result-card__role" data-role={result.role}>
                      {result.role === 'user' ? 'You' : 'AI'}
                    </span>
                    <span>
                      <span className="result-card__snippet">
                        {highlightParts(snippet, result.matches).map((part, index) =>
                          part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>
                        )}
                      </span>
                      <span className="result-card__meta">
                        <span>{formatDate(result.ts)}</span>
                        <span>·</span>
                        <span>{result.role === 'user' ? 'your prompt' : 'assistant answer'}</span>
                        {result.kind === 'thinking' ? (
                          <>
                            <span>·</span>
                            <span>reasoning</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                    <span className="result-card__score">{result.score.toFixed(1)}</span>
                  </Link>
                );
              })}
            </section>
          ))}
          <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}>
            <Link to={`/brain?q=${encodeURIComponent(query.trim())}`} className="btn">
              <HugeiconsIcon icon={SparklesIcon} size={15} strokeWidth={2} />
              Ask the brain about these results
              <HugeiconsIcon icon={ArrowRight01Icon} size={14} strokeWidth={2} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
