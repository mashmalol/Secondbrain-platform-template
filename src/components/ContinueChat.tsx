import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUp02Icon, ArrowUpRight01Icon, StopIcon } from '@hugeicons/core-free-icons';
import { Markdown } from './Markdown';
import { CopyButton, Spinner } from './ui/Bits';
import { useSettings } from '../hooks/useSettings';
import { continuationsStore } from '../lib/continuations';
import { buildContinuationContext, runContinuation } from '../lib/continueChat';
import { compactNumber, formatDateTime, uid } from '../lib/format';
import { APP_NAME } from '../lib/config';
import type { ContinuationTurn, SessionDetail } from '../types/brain';

interface ContinueChatProps {
  session: SessionDetail;
}

export function ContinueChat({ session }: ContinueChatProps) {
  const { settings, key, hasKey, openKeyDialog } = useSettings();
  const [turns, setTurns] = useState<ContinuationTurn[]>(
    () => continuationsStore.get(session.id)?.turns ?? []
  );
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [contextInfo, setContextInfo] = useState<{ included: number; chars: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const frameRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    },
    []
  );

  useEffect(() => {
    if (!busy || !streamingId) return;
    const element = document.getElementById(`continuation-${streamingId}`);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - 28) element.scrollIntoView({ block: 'end' });
  }, [turns, busy, streamingId]);

  const send = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    if (!hasKey) {
      openKeyDialog('Continuing a chat needs a model. Paste a key to pick the thread up where it stopped.');
      return;
    }

    const context = buildContinuationContext(session, turns);
    const now = new Date().toISOString();
    const assistantId = uid();
    let working: ContinuationTurn[] = [
      ...turns,
      { id: uid(), role: 'user', content: question, createdAt: now },
      { id: assistantId, role: 'assistant', content: '', createdAt: now, model: settings.model }
    ];

    setTurns(working);
    setDraft('');
    setBusy(true);
    setStreamingId(assistantId);
    setContextInfo({ included: context.included, chars: context.chars });

    const controller = new AbortController();
    abortRef.current = controller;

    const flush = () => {
      if (frameRef.current != null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        setTurns(working);
      });
    };

    const finish = (next: ContinuationTurn[]) => {
      if (frameRef.current != null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      working = next;
      setTurns(next);
      continuationsStore.set(session.id, next);
    };

    try {
      const result = await runContinuation({
        context,
        question,
        config: { baseUrl: settings.baseUrl, apiKey: key, model: settings.model },
        signal: controller.signal,
        onDelta: piece => {
          working = working.map(turn =>
            turn.id === assistantId ? { ...turn, content: turn.content + piece } : turn
          );
          flush();
        }
      });
      finish(
        working.map(turn =>
          turn.id === assistantId ? { ...turn, content: result.text, model: settings.model } : turn
        )
      );
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        finish(
          working.map(turn =>
            turn.id === assistantId ? { ...turn, content: turn.content || '_Stopped._' } : turn
          )
        );
      } else {
        const message = reason instanceof Error ? reason.message : 'The reply could not be completed.';
        finish(working.map(turn => (turn.id === assistantId ? { ...turn, error: message } : turn)));
      }
    } finally {
      setBusy(false);
      setStreamingId(null);
      abortRef.current = null;
    }
  };

  const reset = () => {
    if (busy) return;
    setTurns([]);
    setDraft('');
    setContextInfo(null);
    continuationsStore.remove(session.id);
  };

  return (
    <section className="reader-continue" aria-label="Continue this chat">
      <div className="reader-continue__head">
        <div>
          <div className="eyebrow">Continue this chat</div>
          <p className="reader-continue__copy">
            {hasKey ? (
              <>
                Pick the thread up where it stopped. Replies come from <strong>{settings.model}</strong>
                {contextInfo
                  ? ` with the last ${contextInfo.included} messages as context.`
                  : ' with this conversation as context.'}
              </>
            ) : (
              <>Continuing a chat needs a model. Add a key and this conversation becomes the prompt.</>
            )}
          </p>
        </div>
        {turns.length ? (
          <button type="button" className="chip chip--button" onClick={reset} disabled={busy}>
            Start over
          </button>
        ) : null}
      </div>

      {turns.length ? (
        <div className="reader-continue__thread">
          <div className="reader-continue__divider">
            <span>New turns · kept in this browser, not part of the export</span>
          </div>
          {turns.map(turn => (
            <article
              key={turn.id}
              id={`continuation-${turn.id}`}
              className={`message message--${turn.role}`}
            >
              <div className="message__rail">
                <div className="message__avatar" aria-hidden="true">
                  {turn.role === 'user' ? 'YOU' : 'SM'}
                </div>
              </div>
              <div className="message__body">
                <div className="message__head">
                  <span className="message__role">{turn.role === 'user' ? 'You' : APP_NAME}</span>
                  <span className="message__time">{formatDateTime(turn.createdAt)}</span>
                  {turn.model ? <span className="chip">{turn.model}</span> : null}
                  {turn.content ? <CopyButton value={turn.content} label="Copy message" /> : null}
                </div>
                {turn.content ? (
                  <>
                    <Markdown>{turn.content}</Markdown>
                    {streamingId === turn.id ? <span className="chat-caret" aria-hidden="true" /> : null}
                  </>
                ) : streamingId === turn.id ? (
                  <div className="row" style={{ color: 'var(--faint)', fontSize: 12 }}>
                    <Spinner />
                    <span>Continuing…</span>
                  </div>
                ) : null}
                {turn.error ? <div className="chat-error">{turn.error}</div> : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <form
        className="reader-continue__form"
        onSubmit={event => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          className="reader-continue__input"
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder={hasKey ? 'Continue this chat…' : 'Add a key to continue this chat…'}
          rows={2}
          aria-label="Continue this chat"
          disabled={busy}
        />
        <div className="reader-continue__actions">
          <span className="reader-continue__hint">
            {hasKey ? `${settings.model} · ${settings.effort} effort` : 'No model connected'}
            <span aria-hidden="true"> · </span>
            <span className="mono">Enter</span> to send, <span className="mono">Shift</span>+
            <span className="mono">Enter</span> for a new line
          </span>
          {busy ? (
            <button type="button" className="btn btn--sm" onClick={() => abortRef.current?.abort()}>
              <HugeiconsIcon icon={StopIcon} size={13} strokeWidth={2} />
              Stop
            </button>
          ) : (
            <button type="submit" className="btn btn--primary btn--sm" disabled={!draft.trim()}>
              Send
              <HugeiconsIcon icon={ArrowUp02Icon} size={14} strokeWidth={2} />
            </button>
          )}
        </div>
      </form>

      <div className="reader-continue__foot">
        <span>
          {contextInfo
            ? `${compactNumber(contextInfo.included)} messages · ${compactNumber(contextInfo.chars)} characters sent as context`
            : 'The conversation travels with your prompt, newest messages kept within the model budget.'}
        </span>
        <span className="toolbar__spacer" />
        {!hasKey ? (
          <button
            type="button"
            className="link"
            onClick={() => openKeyDialog('Add a key to continue this chat.')}
          >
            Connect a model
          </button>
        ) : null}
        <Link className="link" to={`/brain?session=${session.id}`}>
          Open in Ask
          <HugeiconsIcon icon={ArrowUpRight01Icon} size={12} strokeWidth={2} />
        </Link>
      </div>
    </section>
  );
}
