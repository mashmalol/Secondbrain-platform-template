import { useEffect, useMemo, useState } from 'react';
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
import { presetFor, type Settings } from '../lib/settings';
import { loadOpenRouterModels, type OpenRouterModel } from '../lib/openrouter';
import { testConnection } from '../lib/llm';
import { Spinner } from './ui/Bits';

const KEY_LINK = 'https://openrouter.ai/settings/keys';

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
  const [catalog, setCatalog] = useState<OpenRouterModel[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const preset = useMemo(() => presetFor(draft.providerId), [draft.providerId]);
  const effectiveKey = apiKey.trim() || key;
  const canSave = Boolean(effectiveKey) || !requireKey;

  useEffect(() => {
    const controller = new AbortController();
    loadOpenRouterModels(controller.signal)
      .then(models => {
        setCatalog(models);
        setCatalogError(null);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setCatalogError(error instanceof Error ? error.message : 'The catalogue could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  const models = useMemo(() => {
    const options: OpenRouterModel[] =
      catalog && catalog.length
        ? catalog
        : preset.models.map(model => ({ id: model, name: model }));
    if (draft.model && !options.some(model => model.id === draft.model)) {
      return [{ id: draft.model, name: draft.model }, ...options];
    }
    return options;
  }, [catalog, preset.models, draft.model]);

  const modelGroups = useMemo(() => {
    const groups = new Map<string, OpenRouterModel[]>();
    for (const model of models) {
      const normalized = model.id.replace(/^~/, '');
      const vendor = normalized.includes('/') ? normalized.slice(0, normalized.indexOf('/')) : 'other';
      const list = groups.get(vendor) ?? [];
      list.push(model);
      groups.set(vendor, list);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [models]);

  const patch = (next: Partial<Settings>) => {
    setDraft(previous => ({ ...previous, ...next }));
    setStatus({ state: 'idle' });
  };

  const test = async () => {
    if (!effectiveKey) {
      setStatus({ state: 'error', detail: 'Add an API key to test the connection.' });
      return;
    }
    setStatus({ state: 'testing' });
    const result = await testConnection({
      baseUrl: preset.baseUrl,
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
    if (!draft.model.trim()) {
      setStatus({ state: 'error', detail: 'Pick a model first.' });
      return;
    }
    update({
      providerId: preset.id,
      baseUrl: preset.baseUrl,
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
        <div className="field">
          <span className="label">Provider</span>
          <div className="row" style={{ minHeight: 38 }}>
            <span className="chip chip--accent">{preset.label}</span>
          </div>
          <span className="hint">The only model gateway this build talks to.</span>
        </div>

        <label className="field">
          <span className="label">Model</span>
          <select
            className="select"
            value={draft.model}
            onChange={event => patch({ model: event.target.value })}
          >
            {modelGroups.map(([vendor, list]) => (
              <optgroup key={vendor} label={vendor}>
                {list.map(model => (
                  <option key={model.id} value={model.id} title={model.id}>
                    {model.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="hint">
            {catalog
              ? `${catalog.length} models from OpenRouter’s live catalogue.`
              : catalogError
                ? `Live catalogue unavailable — showing ${preset.models.length} common models.`
                : 'Loading OpenRouter’s model catalogue…'}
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
                placeholder={key ? 'Replace the saved key…' : 'sk-or-v1-…'}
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
            Sent directly from this browser to <span className="mono">{preset.baseUrl}</span>. It never touches an
            archive server — there isn’t one.{' '}
            <a className="link" href={KEY_LINK} target="_blank" rel="noreferrer noopener">
              Get an OpenRouter key
              <HugeiconsIcon icon={LinkSquare02Icon} size={12} strokeWidth={2} />
            </a>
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
