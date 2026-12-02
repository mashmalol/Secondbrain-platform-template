import { useSyncExternalStore, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Activity01Icon,
  ArrowRight01Icon,
  Brain01Icon,
  Calendar03Icon,
  Database01Icon,
  FlashIcon,
  Idea01Icon,
  Key01Icon,
  MessageMultiple01Icon,
  Search01Icon,
  SparklesIcon
} from '@hugeicons/core-free-icons';
import Galaxy from '../components/reactbits/Galaxy';
import MagicBento from '../components/reactbits/MagicBento';
import { LoadingBlock } from '../components/ui/Bits';
import { useMeta, useSessions } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { brainSearch } from '../lib/search';
import { compactNumber, formatDate, formatShortMonth, formatNumber } from '../lib/format';
import { APP_NAME } from '../lib/config';

export function DashboardPage() {
  const meta = useMeta();
  const sessions = useSessions();
  const { settings, hasKey } = useSettings();
  const search = useSyncExternalStore(brainSearch.subscribe, brainSearch.getStatus);
  const navigate = useNavigate();

  if (meta.loading || !meta.data) {
    return (
      <div className="shell">
        <LoadingBlock label={meta.error ?? 'Opening the archive'} />
      </div>
    );
  }

  const data = meta.data;
  const rows = sessions.data ?? [];
  const recent = [...rows]
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .slice(0, 4);
  const peak = Math.max(...data.activity.map(month => month.messages), 1);
  const sourceSplit = data.sources.map(source => `${formatNumber(source.sessions)} ${source.name}`).join(' · ');
  const indexLabel =
    search.state === 'ready'
      ? `${compactNumber(search.total)} passages`
      : search.state === 'loading'
        ? 'Indexing…'
        : search.state === 'error'
          ? 'Unavailable'
          : 'On demand';

  const items = [
    {
      id: 'sessions',
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Sessions</span>
            <HugeiconsIcon icon={MessageMultiple01Icon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-card__value">
            {formatNumber(data.totals.sessions)}
            <small>conversations</small>
          </div>
          <div className="bento-card__foot">
            {sourceSplit || `${formatDate(data.dateRange.from)} → ${formatDate(data.dateRange.to)}`}
          </div>
        </div>
      )
    },
    {
      id: 'messages',
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Messages</span>
            <HugeiconsIcon icon={Activity01Icon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-card__value">
            {formatNumber(data.totals.messages)}
            <small>turns</small>
          </div>
          <div className="bento-card__foot">
            {formatNumber(data.totals.userMessages)} prompts · {formatNumber(data.totals.assistantMessages)} answers
          </div>
        </div>
      )
    },
    {
      id: 'thinking',
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Reasoning</span>
            <HugeiconsIcon icon={Idea01Icon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-card__value">
            {formatNumber(data.totals.thinkingBlocks)}
            <small>blocks</small>
          </div>
          <div className="bento-card__foot">
            {formatNumber(data.totals.toolTraces)} tool traces · {formatNumber(data.totals.attachments)} files
          </div>
        </div>
      )
    },
    {
      id: 'tokens',
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Archive</span>
            <HugeiconsIcon icon={Database01Icon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-card__value">
            {compactNumber(data.totals.tokens)}
            <small>tokens</small>
          </div>
          <div className="bento-card__foot">
            {compactNumber(data.totals.textChars)} characters of prompts and answers
          </div>
        </div>
      )
    },
    {
      id: 'activity',
      colSpan: 2,
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Activity by month</span>
            <span className="faint" style={{ letterSpacing: 0, textTransform: 'none' }}>
              {data.activity.reduce((sum, month) => sum + month.messages, 0)} messages
            </span>
          </div>
          <div className="bento-activity">
            {data.activity.map((month, index) => (
              <span
                key={month.month}
                data-now={index === data.activity.length - 1 ? '' : undefined}
                style={{ '--h': Math.max(0.12, month.messages / peak) } as CSSProperties}
                title={`${formatShortMonth(month.month)} · ${month.sessions} sessions · ${month.messages} messages`}
              />
            ))}
          </div>
          <div className="bento-card__foot" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{formatShortMonth(data.activity[0]?.month ?? '')}</span>
            <span>{formatShortMonth(data.activity[data.activity.length - 1]?.month ?? '')}</span>
          </div>
        </div>
      )
    },
    {
      id: 'recent',
      colSpan: 2,
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Recently opened</span>
            <HugeiconsIcon icon={Calendar03Icon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-recent">
            {recent.map(session => (
              <Link key={session.id} to={`/session/${session.id}`} className="bento-recent__row">
                <span className="bento-recent__dot" aria-hidden="true" />
                <span className="bento-recent__title">{session.title}</span>
                <span className="bento-recent__date">{formatDate(session.updatedAt)}</span>
              </Link>
            ))}
          </div>
          <div className="bento-card__foot">
            <Link className="link" to="/archive">
              Open the full archive
              <HugeiconsIcon icon={ArrowRight01Icon} size={13} strokeWidth={2} />
            </Link>
          </div>
        </div>
      )
    },
    {
      id: 'themes',
      colSpan: 2,
      content: (
        <div className="bento-card">
          <div className="bento-card__label">
            <span>Recurring themes</span>
            <HugeiconsIcon icon={SparklesIcon} size={14} strokeWidth={1.8} />
          </div>
          <div className="bento-themes">
            {data.topTerms.slice(0, 12).map(term => (
              <span key={term}>{term}</span>
            ))}
          </div>
          <div className="bento-card__foot">Words that recur across your prompts and answers.</div>
        </div>
      )
    },
    {
      id: 'ask',
      colSpan: 2,
      content: (
        <div className="bento-cta">
          <div className="bento-cta__orb" aria-hidden="true" />
          <div>
            <h3>Ask your second brain</h3>
            <p>
              {hasKey
                ? `Grounded answers from ${formatNumber(data.totals.messages)} messages, with citations.`
                : 'Try demo mode now, or connect a model for synthesized answers with citations.'}
            </p>
          </div>
          <span className="link">
            Open the brain
            <HugeiconsIcon icon={ArrowRight01Icon} size={13} strokeWidth={2} />
          </span>
        </div>
      ),
      onClick: () => navigate('/brain')
    }
  ];

  return (
    <div className="shell">
      <div className="dashboard">
        <section className="hero">
          <Galaxy
            className="hero__galaxy"
            focal={[0.72, 0.46]}
            rotation={[1, 0.16]}
            density={1.12}
            starSpeed={0.38}
            speed={0.55}
            glowIntensity={0.55}
            saturation={0.9}
            twinkleIntensity={0.42}
            flareIntensity={0.9}
            layers={4}
            mouseRepulsion
            repulsionStrength={1.7}
            opacity={0.92}
            starColors={['#b39dff', '#7dd3fc', '#ffffff', '#8f7ce5']}
            disableAnimation={settings.reduceMotion}
          />
          <div className="hero__veil" aria-hidden="true" />
          <div className="hero__inner">
            <span className="hero__eyebrow">
              <HugeiconsIcon icon={SparklesIcon} size={13} strokeWidth={2} />
              {APP_NAME} · {formatNumber(data.totals.sessions)} sessions
            </span>
            <h1 className="hero__title">
              Everything you’ve asked,
              <br />
              <em>connected.</em>
            </h1>
            <p className="hero__sub">
              A private reading room over <strong>{formatNumber(data.totals.messages)} messages</strong> from{' '}
              {formatDate(data.dateRange.from)} to {formatDate(data.dateRange.to)}, across{' '}
              {data.sources.length} chat {data.sources.length === 1 ? 'export' : 'exports'}. Browse it like an archive,
              search it like a document, or ask it like a person.
            </p>
            <div className="hero__actions">
              <Link to="/brain" className="btn btn--primary btn--lg">
                <HugeiconsIcon icon={Brain01Icon} size={17} strokeWidth={1.9} />
                Ask your brain
              </Link>
              <Link to="/archive" className="btn btn--lg">
                Browse archive
              </Link>
              <Link to="/search" className="btn btn--ghost btn--lg">
                <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={1.9} />
                Search
              </Link>
            </div>
            <div className="hero__stats">
              <div className="hero__stat">
                <b>{compactNumber(data.totals.tokens)}</b>
                <span>tokens</span>
              </div>
              <div className="hero__stat">
                <b>{formatNumber(data.totals.thinkingBlocks)}</b>
                <span>reasoning blocks</span>
              </div>
              <div className="hero__stat">
                <b>{formatNumber(data.integrity.chunks)}</b>
                <span>passages indexed</span>
              </div>
              <div className="hero__stat">
                <b>{data.byYear.length}</b>
                <span>years of work</span>
              </div>
            </div>
          </div>
          <aside className="hero__status" aria-label="System status">
            <div className="hero__status-row">
              <span className="hero__status-dot" data-off={hasKey ? undefined : ''} />
              Model
              <b>{hasKey ? settings.model.split('/').pop() : 'demo mode'}</b>
            </div>
            <div className="hero__status-row">
              <HugeiconsIcon icon={Key01Icon} size={12} strokeWidth={2} />
              API key
              <b>{hasKey ? 'stored' : 'not set'}</b>
            </div>
            <div className="hero__status-row">
              <HugeiconsIcon icon={Search01Icon} size={12} strokeWidth={2} />
              Search
              <b>{indexLabel}</b>
            </div>
            <div className="hero__status-row">
              <HugeiconsIcon icon={Database01Icon} size={12} strokeWidth={2} />
              Archive
              <b>local</b>
            </div>
          </aside>
        </section>

        <section className="dashboard__grid" aria-label="Archive overview">
          <h2 className="visually-hidden">Archive overview</h2>
          <MagicBento
            items={items}
            columns={4}
            rowHeight={182}
            gap={12}
            radius={20}
            theme="dark"
            glowColor="#b39dff"
            spotlightRadius={380}
            enableTilt
            enableMagnetism
            clickEffect
            intro
            disableAnimations={settings.reduceMotion}
          />
        </section>

        <div className="callout">
          <HugeiconsIcon icon={FlashIcon} size={15} strokeWidth={2} />
          <span>
            Everything is computed in your browser from the static build in <span className="mono">public/brain/</span>.
            Your original export under <span className="mono">data/</span> stays untouched; notes and chats are stored
            locally.
          </span>
        </div>
      </div>
    </div>
  );
}
