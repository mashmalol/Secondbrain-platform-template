import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  AlertCircleIcon,
  Archive02Icon,
  Brain01Icon,
  CheckmarkCircle02Icon,
  Database01Icon,
  Delete02Icon,
  Download04Icon,
  Idea01Icon,
  Key01Icon,
  LockKeyIcon,
  MessageMultiple01Icon,
  Notebook01Icon,
  Search01Icon,
  Shield01Icon,
  SparklesIcon,
  Upload04Icon
} from '@hugeicons/core-free-icons';
import { ProviderForm } from '../components/ProviderForm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Spinner } from '../components/ui/Bits';
import { useMeta } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { useConversations, conversationsStore } from '../lib/conversations';
import { continuationsStore } from '../lib/continuations';
import { DEFAULT_EFFORTS, DEFAULT_SETTINGS, maskKey, presetFor } from '../lib/settings';
import { notesStore, useNotes } from '../lib/notes';
import { backupFilename, downloadBackup, importBackup } from '../lib/backup';
import { compactNumber, formatDate, formatDateTime, formatNumber } from '../lib/format';
import type { Effort } from '../types/brain';

type DangerAction = 'notes' | 'chats' | 'all' | null;

type Notice =
  | { tone: 'ok' | 'error'; message: string }
  | { tone: 'importing'; message: string }
  | null;

const EFFORT_HINTS: Record<Effort, string> = {
  Low: '5 passages · quickest',
  Medium: '8 passages · balanced',
  High: '12 passages · deeper',
  Extra: '20 passages · broad',
  Max: '30 passages · exhaustive'
};

export function SettingsPage() {
  const { settings, key, hasKey, update, setEffort, forgetKey } = useSettings();
  const meta = useMeta();
  const notes = useNotes();
  const conversations = useConversations();
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [danger, setDanger] = useState<DangerAction>(null);

  const preset = presetFor(settings.providerId);
  const totals = meta.data?.totals;

  const runImport = async (file: File | undefined) => {
    if (!file) return;
    setNotice({ tone: 'importing', message: `Reading ${file.name}…` });
    try {
      const result = await importBackup(file);
      const added = result.addedNotes + result.addedConversations + result.addedContinuations;
      const parts = [
        `${result.addedNotes} ${result.addedNotes === 1 ? 'note' : 'notes'}`,
        `${result.addedConversations} ${result.addedConversations === 1 ? 'conversation' : 'conversations'}`
      ];
      if (result.addedContinuations) {
        parts.push(
          `${result.addedContinuations} ${result.addedContinuations === 1 ? 'continuation' : 'continuations'}`
        );
      }
      setNotice({
        tone: 'ok',
        message: added
          ? `Imported ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.`
          : 'Nothing new to import — those notes and conversations are already here.'
      });
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The backup could not be imported.'
      });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmDanger = () => {
    if (danger === 'notes') {
      notesStore.clear();
      setNotice({ tone: 'ok', message: 'All notes were removed from this browser.' });
    } else if (danger === 'chats') {
      conversationsStore.clear();
      continuationsStore.clear();
      setNotice({ tone: 'ok', message: 'All saved conversations and continuations were removed from this browser.' });
    } else if (danger === 'all') {
      notesStore.clear();
      conversationsStore.clear();
      continuationsStore.clear();
      forgetKey();
      update(DEFAULT_SETTINGS);
      setNotice({
        tone: 'ok',
        message: 'Local data was erased. The archive and your original export are untouched.'
      });
    }
  };

  const dangerCopy =
    danger === 'notes'
      ? {
          title: 'Delete every note?',
          description: `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} will be removed from this browser. Export a backup first if you want to keep them.`,
          label: 'Delete notes'
        }
      : danger === 'chats'
        ? {
            title: 'Delete every saved conversation?',
            description: `${conversations.length} saved ${
              conversations.length === 1 ? 'conversation' : 'conversations'
            } will be removed. Notes are not affected.`,
            label: 'Delete conversations'
          }
        : {
            title: 'Erase all local data?',
            description:
              'Notes, saved conversations, the API key, and your settings will be removed from this browser. The chat archive itself is generated from your export and is not deleted.',
            label: 'Erase everything'
          };

  return (
    <div className="shell page settings-page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">Settings</div>
          <h1 className="page-title">Your brain, your rules.</h1>
          <p className="page-sub">
            Choose the model that reads your archive, tune how much it retrieves, and keep your notes portable. Nothing
            here leaves the browser unless you send a question to OpenRouter.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/brain" className="btn btn--primary">
            <HugeiconsIcon icon={Brain01Icon} size={15} strokeWidth={2} />
            Ask your brain
          </Link>
        </div>
      </div>

      {notice && notice.tone !== 'importing' ? (
        <div
          className={`callout${notice.tone === 'error' ? ' callout--danger' : ' callout--accent'}`}
          role={notice.tone === 'error' ? 'alert' : undefined}
          style={{ marginBottom: 16 }}
        >
          <HugeiconsIcon
            icon={notice.tone === 'error' ? AlertCircleIcon : CheckmarkCircle02Icon}
            size={15}
            strokeWidth={2}
          />
          <span>{notice.message}</span>
          <button type="button" className="btn btn--sm" onClick={() => setNotice(null)} style={{ marginLeft: 'auto' }}>
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="settings-grid">
        <section className="card settings-card">
          <div className="settings-card__head">
            <div>
              <h2>
                <HugeiconsIcon icon={Key01Icon} size={17} strokeWidth={1.8} />
                Model connection
              </h2>
              <p>
                {hasKey
                  ? `${preset.label} · ${settings.model} · key ${maskKey(key)}`
                  : 'No key yet — the brain stays in local demo mode.'}
              </p>
            </div>
            <span className="key-status" data-on={hasKey ? '' : undefined}>
              <span className="key-status__dot" />
              {hasKey ? 'Connected' : 'Demo mode'}
            </span>
          </div>

          <ProviderForm />

          <div className="settings-actions">
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => {
                forgetKey();
                setNotice({ tone: 'ok', message: 'The API key was removed from this browser.' });
              }}
              disabled={!hasKey}
            >
              <HugeiconsIcon icon={LockKeyIcon} size={13} strokeWidth={2} />
              Forget saved key
            </button>
            <span className="hint">
              Keys are sent only to <span className="mono">{settings.baseUrl || 'the configured endpoint'}</span>.
            </span>
          </div>
        </section>

        <section className="card settings-card">
          <div className="settings-card__head">
            <div>
              <h2>
                <HugeiconsIcon icon={SparklesIcon} size={17} strokeWidth={1.8} />
                Answers & retrieval
              </h2>
              <p>How much of the archive the model can see, and how answers are presented.</p>
            </div>
          </div>

          <div className="stack" style={{ gap: 18 }}>
            <div className="field">
              <span className="label">Retrieval effort</span>
              <div className="wrap">
                {DEFAULT_EFFORTS.map(effort => (
                  <button
                    key={effort}
                    type="button"
                    className="chip chip--button"
                    data-on={settings.effort === effort ? '' : undefined}
                    onClick={() => setEffort(effort)}
                    title={EFFORT_HINTS[effort]}
                  >
                    {effort}
                  </button>
                ))}
              </div>
              <span className="hint">{EFFORT_HINTS[settings.effort]}</span>
            </div>

            <div className="settings-rows">
              <label className="settings-row">
                <span className="settings-row__copy">
                  <b>Search reasoning blocks</b>
                  <span>Include the assistant’s thinking text in retrieval. Richer, but noisier and slower.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.includeThinking}
                  onChange={event => update({ includeThinking: event.target.checked })}
                  aria-label="Include reasoning blocks in retrieval"
                />
              </label>

              <label className="settings-row">
                <span className="settings-row__copy">
                  <b>Show the sources rail</b>
                  <span>Open the side panel with the passages retrieved for each answer.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.showSources}
                  onChange={event => update({ showSources: event.target.checked })}
                  aria-label="Show the sources rail"
                />
              </label>

              <label className="settings-row">
                <span className="settings-row__copy">
                  <b>Reduce motion</b>
                  <span>Calm the galaxy, dock, and transitions. Also useful on low-power devices.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  onChange={event => update({ reduceMotion: event.target.checked })}
                  aria-label="Reduce motion"
                />
              </label>
            </div>
          </div>
        </section>

        <section className="card settings-card">
          <div className="settings-card__head">
            <div>
              <h2>
                <HugeiconsIcon icon={Database01Icon} size={17} strokeWidth={1.8} />
                Archive
              </h2>
              <p>
                Static data generated from your chat exports.{' '}
                {meta.data ? `Built ${formatDateTime(meta.data.generatedAt)}.` : ''}
              </p>
            </div>
            <Link to="/archive" className="btn btn--sm">
              <HugeiconsIcon icon={Archive02Icon} size={13} strokeWidth={2} />
              Open archive
            </Link>
          </div>

          {meta.data ? (
            <>
              <div className="stats-mini">
                <div>
                  <b>{formatNumber(meta.data.totals.sessions)}</b>
                  <span>Sessions</span>
                </div>
                <div>
                  <b>{formatNumber(meta.data.totals.messages)}</b>
                  <span>Messages</span>
                </div>
                <div>
                  <b>{formatNumber(meta.data.integrity.chunks)}</b>
                  <span>Passages</span>
                </div>
                <div>
                  <b>{formatNumber(meta.data.totals.thinkingBlocks)}</b>
                  <span>Reasoning</span>
                </div>
                <div>
                  <b>{formatNumber(meta.data.totals.toolTraces)}</b>
                  <span>Tool traces</span>
                </div>
                <div>
                  <b>{formatNumber(meta.data.totals.attachments)}</b>
                  <span>Attachments</span>
                </div>
              </div>

              <div className="chips" style={{ marginTop: 4 }}>
                {meta.data.sources.map(source => (
                  <span key={source.id} className="source-tag source-tag--wide" data-source={source.id}>
                    {source.name} · {formatNumber(source.sessions)} sessions · {formatNumber(source.messages)} messages
                  </span>
                ))}
                <span className="chip">
                  <HugeiconsIcon icon={Search01Icon} size={12} strokeWidth={2} />
                  Indexed on demand
                </span>
              </div>

              <div className="settings-actions">
                <span className="hint">
                  {formatDate(meta.data.dateRange.from)} → {formatDate(meta.data.dateRange.to)} ·{' '}
                  {compactNumber(meta.data.totals.tokens)} tokens · {compactNumber(meta.data.totals.textChars)}{' '}
                  characters
                </span>
              </div>

              <div className="callout" style={{ marginTop: 14 }}>
                <HugeiconsIcon icon={Shield01Icon} size={15} strokeWidth={2} />
                <span>
                  Integrity check:{' '}
                  {meta.data.integrity.indexSessions || meta.data.integrity.exportedSessions ? (
                    <>
                      DeepSeek {meta.data.integrity.exportedSessions}/
                      {meta.data.integrity.indexSessions} sessions and {meta.data.integrity.exportedMessages}/
                      {meta.data.integrity.indexMessages} messages.{' '}
                    </>
                  ) : null}
                  {meta.data.integrity.chatgptConversations ? (
                    <>
                      ChatGPT {meta.data.integrity.chatgptSessions}/
                      {meta.data.integrity.chatgptConversations} conversations imported.
                    </>
                  ) : null}{' '}
                  The original export under <span className="mono">data/</span> is never modified.
                </span>
              </div>
            </>
          ) : (
            <div className="row" style={{ color: 'var(--faint)', fontSize: 12 }}>
              {meta.loading ? <Spinner /> : <HugeiconsIcon icon={AlertCircleIcon} size={14} strokeWidth={2} />}
              <span>{meta.loading ? 'Reading archive metadata…' : meta.error ?? 'Archive metadata unavailable.'}</span>
            </div>
          )}
        </section>

        <section className="card settings-card">
          <div className="settings-card__head">
            <div>
              <h2>
                <HugeiconsIcon icon={Download04Icon} size={17} strokeWidth={1.8} />
                Your data
              </h2>
              <p>Notes and saved conversations live in this browser. Export them as a JSON backup any time.</p>
            </div>
          </div>

          <div className="stats-mini">
            <div>
              <b>{notes.length}</b>
              <span>Notes</span>
            </div>
            <div>
              <b>{conversations.length}</b>
              <span>Conversations</span>
            </div>
            <div>
              <b>{notes.reduce((sum, note) => sum + note.tags.length, 0)}</b>
              <span>Tags</span>
            </div>
          </div>

          <div className="settings-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                downloadBackup();
                setNotice({ tone: 'ok', message: `Backup downloaded as ${backupFilename()}.` });
              }}
            >
              <HugeiconsIcon icon={Download04Icon} size={15} strokeWidth={2} />
              Export notes & chats
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileRef.current?.click()}
              disabled={notice?.tone === 'importing'}
            >
              {notice?.tone === 'importing' ? (
                <Spinner />
              ) : (
                <HugeiconsIcon icon={Upload04Icon} size={15} strokeWidth={2} />
              )}
              Import backup
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={event => void runImport(event.target.files?.[0])}
            />
            <span className="hint">API keys and settings are not included in the backup.</span>
          </div>

          <div className="settings-rows" style={{ marginTop: 18 }}>
            <div className="settings-row">
              <span className="settings-row__copy">
                <b>Notes</b>
                <span>{notes.length ? `${notes.length} saved locally` : 'Nothing saved yet'}</span>
              </span>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setDanger('notes')}
                disabled={!notes.length}
              >
                <HugeiconsIcon icon={Notebook01Icon} size={13} strokeWidth={2} />
                Clear notes
              </button>
            </div>
            <div className="settings-row">
              <span className="settings-row__copy">
                <b>Saved conversations</b>
                <span>
                  {conversations.length ? `${conversations.length} saved locally` : 'Nothing saved yet'}
                </span>
              </span>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setDanger('chats')}
                disabled={!conversations.length}
              >
                <HugeiconsIcon icon={MessageMultiple01Icon} size={13} strokeWidth={2} />
                Clear conversations
              </button>
            </div>
          </div>
        </section>

        <section className="card settings-card" style={{ borderColor: 'rgba(251, 113, 133, 0.18)' }}>
          <div className="settings-card__head">
            <div>
              <h2 style={{ color: '#fecdd3' }}>
                <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.8} />
                Danger zone
              </h2>
              <p>Erase everything this app remembers in your browser. This cannot be undone.</p>
            </div>
          </div>

          <div className="settings-row">
            <span className="settings-row__copy">
              <b>Erase local data</b>
              <span>Notes, conversations, API key, and settings. The static archive is regenerated from your export.</span>
            </span>
            <button type="button" className="btn btn--danger btn--sm" onClick={() => setDanger('all')}>
              <HugeiconsIcon icon={Delete02Icon} size={13} strokeWidth={2} />
              Erase everything
            </button>
          </div>

          <div className="callout" style={{ marginTop: 16 }}>
            <HugeiconsIcon icon={Idea01Icon} size={15} strokeWidth={2} />
            <span>
              Want a copy first?{' '}
              <button
                type="button"
                className="link"
                style={{ border: 0, background: 'none', padding: 0 }}
                onClick={downloadBackup}
              >
                Export a backup
              </button>{' '}
              of your notes and conversations.
            </span>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={danger !== null}
        title={dangerCopy.title}
        description={dangerCopy.description}
        confirmLabel={dangerCopy.label}
        danger
        onConfirm={confirmDanger}
        onClose={() => setDanger(null)}
      />
    </div>
  );
}
