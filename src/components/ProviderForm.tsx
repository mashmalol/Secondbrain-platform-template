import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  EyeOffIcon,
  Key01Icon,
  LinkSquare02Icon
} from '@hugeicons/core-free-icons';
import { useSettings } from '../hooks/useSettings';
import { PROVIDERS, presetFor, type Settings } from '../lib/settings';
import { testConnection } from '../lib/llm';
import { Spinner } from './ui/Bits';

const KEY_LINKS: Record<string, string> = {
  deepseek: 'https://platform.deepseek.com/api_keys',
  openai: 'https://platform.openai.com/api-keys',
  openrouter: 'https://openrouter.ai/settings/keys'
};

type Status =
  | { state: 'idle' }
  | { state: 'testing' }
  | { state: 'ok'; detail: string }
  | { state: 'error'; detail: string };

export function ProviderForm({
  requireKey = false,
  compact = false,
  onSaved
}: {
  requireKey?: boolean;
  compact?: boolean;
  onSaved?: () => void;
}) {
  const { settings, key, update, saveKey } = useSettings();
  const [draft, setDraft] = useState<Settings>(settings);
  const [apiKey, setApiKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [status, setStatus] = useState<Status>({ state: 'idle' });

  const preset = useMemo(() => presetFor(draft.providerId), [draft.providerId]);
  const keyLink = KEY_LINKS[draft.providerId];
  const effectiveKey = apiKey.trim() || key;
  const canSave = Boolean(effectiveKey) || !requireKey;

  const patch = (next: Partial<Settings>) => {
    setDraft(previous => ({ ...previous, ...next }));
    setStatus({ state: 'idle' });
  };

  const chooseProvider = (providerId: string) => {
    const next = presetFor(providerId);
    setDraft(previous => ({
      ...previous,
      providerId,
      baseUrl: next.baseUrl || previous.baseUrl,
      model: next.models[0] || ''
    }));
    setStatus({ state: 'idle' });
  };

  const test = async () => {
    if (!effectiveKey) {
      setStatus({ state: 'error', detail: 'Add an API key to test the connection.' });
      return;
    }
    setStatus({ state: 'testing' });
    const result = await testConnection({
      baseUrl: draft.baseUrl,
      model: draft.model,
      apiKey: effectiveKey
    });
    setStatus({ state: result.ok ? 'ok' : 'error', detail: result.detail });
  };

  const save = () => {
    if (!canSave) {
      setStatus({ state: 'error', detail: 'Add an API key first.' });
      return;
    }
    update({
      providerId: draft.providerId,
      baseUrl: draft.baseUrl,
      model: draft.model.trim(),
      rememberKey: draft.rememberKey
    });
    if (apiKey.trim()) saveKey(apiKey, draft.rememberKey);
    setApiKey('');
    setStatus({ state: 'ok', detail: 'Connection saved.' });
    onSaved?.();
  };

  return (
    <div className="stack" style={{ gap: compact ? 14 : 18 }}>
      <div className="form-grid">
        <label className="field">
          <span className="label">Provider</span>
          <select className="select" value={draft.providerId} onChange={event => chooseProvider(event.target.value)}>
            {PROVIDERS.map(provider => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="label">Model</span>
          <input
            className="input"
            value={draft.model}
            list="provider-models"
            onChange={event => patch({ model: event.target.value })}
            placeholder="model name"
            spellCheck={false}
          />
          <datalist id="provider-models">
            {preset.models.map(model => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>

        <label className="field form-grid--full">
          <span className="label">Base URL</span>
          <input
            className="input mono"
            value={draft.baseUrl}
            onChange={event => patch({ baseUrl: event.target.value })}
            placeholder="https://api.example.com/v1"
            spellCheck={false}
          />
          <span className="hint">
            {preset.hint}{' '}
            {keyLink ? (
              <a className="link" href={keyLink} target="_blank" rel="noreferrer noopener">
                Get a key
                <HugeiconsIcon icon={LinkSquare02Icon} size={12} strokeWidth={2} />
              </a>
            ) : null}
          </span>
        </label>

        <label className="field form-grid--full">
          <span className="label">
            API key
            <span className="faint" style={{ fontWeight: 400, letterSpacing: 0, textTransform: 'none' }}>
              {key ? '· stored' : '· not set'}
            </span>
          </span>
          <div className="row" style={{ gap: 8 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <input
                className="input mono"
                type={reveal ? 'text' : 'password'}
                value={apiKey}
                onChange={event => {
                  setApiKey(event.target.value);
                  setStatus({ state: 'idle' });
                }}
                placeholder={key ? 'Replace the saved key…' : 'sk-…'}
                autoComplete="off"
                spellCheck={false}
                style={{ paddingRight: 42 }}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReveal(value => !value)}
                aria-label={reveal ? 'Hide key' : 'Show key'}
                style={{ position: 'absolute', top: 3, right: 3 }}
              >
                <HugeiconsIcon icon={reveal ? EyeOffIcon : EyeIcon} size={15} strokeWidth={1.8} />
              </button>
            </div>
          </div>
          <span className="hint">
            Sent directly from this browser to the provider you choose. It never touches an archive server — there isn’t
            one.
          </span>
        </label>

        <label className="check form-grid--full">
          <input
            type="checkbox"
            checked={draft.rememberKey}
            onChange={event => patch({ rememberKey: event.target.checked })}
          />
          <span>
            <b style={{ color: 'var(--ink-soft)', fontWeight: 550 }}>Remember on this device</b>
            <span className="hint" style={{ display: 'block' }}>
              When off, the key lives in session storage and disappears when the tab closes.
            </span>
          </span>
        </label>
      </div>

      {status.state === 'ok' || status.state === 'error' ? (
        <div className={`callout${status.state === 'error' ? ' callout--danger' : ' callout--accent'}`}>
          <HugeiconsIcon
            icon={status.state === 'error' ? AlertCircleIcon : CheckmarkCircle02Icon}
            size={15}
            strokeWidth={2}
          />
          <span>{status.detail}</span>
        </div>
      ) : null}

      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={test} disabled={status.state === 'testing'}>
          {status.state === 'testing' ? <Spinner /> : <HugeiconsIcon icon={Key01Icon} size={15} strokeWidth={2} />}
          Test connection
        </button>
        <button type="button" className="btn btn--primary" onClick={save} disabled={!canSave}>
          Save connection
        </button>
        {!key && !apiKey ? <span className="hint">No key yet — the brain answers in demo mode.</span> : null}
      </div>
    </div>
  );
}
