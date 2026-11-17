import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Bookmark02Icon,
  Delete02Icon,
  LinkSquare02Icon,
  Notebook01Icon,
  Search01Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons';
import { Markdown } from '../components/Markdown';
import { CopyButton, EmptyState } from '../components/ui/Bits';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { notesStore, useNotes } from '../lib/notes';
import { formatRelative, stripMarkdown } from '../lib/format';

const parseTags = (value: string) =>
  value
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)
    .slice(0, 12);

export function NotesPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notes = useNotes();
  const active = notes.find(note => note.id === id) ?? null;
  const activeId = active?.id ?? null;

  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const latest = useRef({ title, content, tags });
  latest.current = { title, content, tags };
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!active) {
      setTitle('');
      setContent('');
      setTags('');
      setDirty(false);
      setSavedAt(null);
      return;
    }
    setTitle(active.title);
    setContent(active.content);
    setTags(active.tags.join(', '));
    setDirty(false);
    setSavedAt(active.updatedAt);
    // Only reset when a different note is selected; store updates from saving should not clobber the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    if (!activeId || !dirty) return undefined;
    const timer = window.setTimeout(() => {
      notesStore.update(activeId, {
        title: latest.current.title.trim() || 'Untitled note',
        content: latest.current.content,
        tags: parseTags(latest.current.tags)
      });
      setDirty(false);
      setSavedAt(new Date().toISOString());
    }, 650);
    return () => window.clearTimeout(timer);
  }, [title, content, tags, activeId, dirty]);

  useEffect(
    () => () => {
      if (activeId && dirtyRef.current) {
        notesStore.update(activeId, {
          title: latest.current.title.trim() || 'Untitled note',
          content: latest.current.content,
          tags: parseTags(latest.current.tags)
        });
      }
    },
    [activeId]
  );

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return notes;
    return notes.filter(note => {
      const haystack = `${note.title} ${note.tags.join(' ')} ${note.content}`.toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  }, [notes, query]);

  const create = () => {
    const note = notesStore.add({
      title: 'Untitled note',
      content: '## New note\n\nStart writing. Markdown works here.\n'
    });
    navigate(`/notes/${note.id}`);
  };

  const edit = (patch: { title?: string; content?: string; tags?: string }) => {
    if (patch.title !== undefined) setTitle(patch.title);
    if (patch.content !== undefined) setContent(patch.content);
    if (patch.tags !== undefined) setTags(patch.tags);
    setDirty(true);
  };

  const remove = () => {
    if (!activeId) return;
    notesStore.remove(activeId);
    navigate('/notes');
  };

  return (
    <div className="shell page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">Notes</div>
          <h1 className="page-title">A margin for the archive.</h1>
          <p className="page-sub">
            Keep the pieces worth returning to. Notes are markdown, live only in this browser, and can point back to the
            message they came from.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn--primary" onClick={create}>
            <HugeiconsIcon icon={Add01Icon} size={15} strokeWidth={2} />
            New note
          </button>
        </div>
      </div>

      <div className="notes-layout">
        <aside className="notes-list panel">
          <div className="notes-list__search">
            <div className="search-field">
              <HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.9} />
              <input
                className="input"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Filter notes…"
                aria-label="Filter notes"
              />
            </div>
          </div>
          <div className="notes-list__scroll">
            {filtered.length ? (
              filtered.map(note => (
                <button
                  key={note.id}
                  type="button"
                  className="note-row"
                  data-active={note.id === activeId ? '' : undefined}
                  onClick={() => navigate(`/notes/${note.id}`)}
                >
                  <span className="note-row__title">{note.title}</span>
                  <span className="note-row__meta">
                    {formatRelative(note.updatedAt)}
                    {note.tags.length ? ` · ${note.tags.slice(0, 3).join(', ')}` : ''}
                  </span>
                </button>
              ))
            ) : (
              <div className="empty" style={{ minHeight: 180, border: 0 }}>
                <div className="empty__icon">
                  <HugeiconsIcon icon={Notebook01Icon} size={19} strokeWidth={1.8} />
                </div>
                <h3>{query ? 'No notes match' : 'No notes yet'}</h3>
                <p>{query ? 'Try a different word.' : 'Save a message from any session, or start from scratch.'}</p>
                {!query ? (
                  <button type="button" className="btn btn--sm" onClick={create}>
                    Create the first note
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </aside>

        {active ? (
          <section className="card note-editor">
            <div className="note-editor__head">
              <input
                className="note-editor__title"
                value={title}
                onChange={event => edit({ title: event.target.value })}
                placeholder="Untitled note"
                aria-label="Note title"
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete note"
                title="Delete note"
              >
                <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
              </button>
            </div>

            <div className="note-editor__tags">
              <HugeiconsIcon icon={Bookmark02Icon} size={14} strokeWidth={1.8} />
              <input
                className="input"
                value={tags}
                onChange={event => edit({ tags: event.target.value })}
                placeholder="tags, comma separated"
                aria-label="Tags"
              />
            </div>

            <div className="note-editor__area">
              <textarea
                className="note-editor__textarea"
                value={content}
                onChange={event => edit({ content: event.target.value })}
                placeholder="Write in markdown…"
                aria-label="Note content"
                spellCheck
              />
              <div className="note-editor__preview">
                {content.trim() ? (
                  <Markdown>{content}</Markdown>
                ) : (
                  <p className="faint">Markdown preview appears here.</p>
                )}
              </div>
            </div>

            <div className="note-editor__foot">
              <span className="count">
                {content.trim() ? content.trim().split(/\s+/).length : 0} words · {content.length} characters
              </span>
              {active.sessionId ? (
                <Link
                  className="btn btn--sm"
                  to={`/session/${active.sessionId}${active.messageId ? `?m=${active.messageId}` : ''}`}
                >
                  <HugeiconsIcon icon={LinkSquare02Icon} size={13} strokeWidth={2} />
                  Source message
                </Link>
              ) : null}
              <CopyButton value={`# ${title}\n\n${content}`} label="Copy note as markdown" className="btn btn--sm" />
              <span className="key-status" data-on={dirty ? undefined : ''}>
                <span className="key-status__dot" />
                {dirty ? 'Unsaved changes' : `Saved ${formatRelative(savedAt)}`}
              </span>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => {
                  if (!activeId) return;
                  notesStore.update(activeId, {
                    title: title.trim() || 'Untitled note',
                    content,
                    tags: parseTags(tags)
                  });
                  setDirty(false);
                  setSavedAt(new Date().toISOString());
                }}
                disabled={!dirty}
              >
                <HugeiconsIcon icon={Tick02Icon} size={13} strokeWidth={2} />
                Save
              </button>
            </div>
          </section>
        ) : (
          <div className="card" style={{ padding: 0 }}>
            <EmptyState
              icon={<HugeiconsIcon icon={Notebook01Icon} size={20} strokeWidth={1.8} />}
              title={notes.length ? 'Choose a note' : 'Start a note'}
              description={
                notes.length
                  ? 'Pick something from the list, or begin a new note.'
                  : 'Notes you save from a message will appear here with a link back to the exact turn.'
              }
              action={
                <button type="button" className="btn btn--primary" onClick={create}>
                  <HugeiconsIcon icon={Add01Icon} size={15} strokeWidth={2} />
                  New note
                </button>
              }
            />
            {notes.length ? (
              <p className="hint" style={{ padding: '0 24px 24px', textAlign: 'center' }}>
                {notes.length} notes · {stripMarkdown(notes[0]?.content ?? '').slice(0, 90)}…
              </p>
            ) : null}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this note?"
        description="The note is removed from this browser. The original messages stay in the archive."
        confirmLabel="Delete note"
        danger
        onConfirm={remove}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
