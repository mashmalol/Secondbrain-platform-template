import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type { Effort } from '../types/brain';
import {
  applyMotionPreference,
  clearStoredKey,
  getStoredKey,
  loadSettings,
  presetFor,
  saveSettings,
  storeKey,
  type Settings
} from '../lib/settings';

interface KeyDialogState {
  open: boolean;
  reason?: string;
}

interface SettingsContextValue {
  settings: Settings;
  key: string;
  hasKey: boolean;
  update: (patch: Partial<Settings>) => void;
  saveKey: (value: string, remember?: boolean) => void;
  forgetKey: () => void;
  setEffort: (effort: Effort) => void;
  keyDialog: KeyDialogState;
  openKeyDialog: (reason?: string) => void;
  closeKeyDialog: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [key, setKey] = useState(() => getStoredKey(loadSettings()));
  const [keyDialog, setKeyDialog] = useState<KeyDialogState>({ open: false });

  useEffect(() => {
    applyMotionPreference(settings.reduceMotion);
  }, [settings.reduceMotion]);

  useEffect(() => {
    if (key) document.documentElement.dataset.hasKey = '';
    else delete document.documentElement.dataset.hasKey;
  }, [key]);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      setSettings(previous => {
        const next: Settings = { ...previous, ...patch };
        if (patch.providerId && patch.providerId !== previous.providerId) {
          const preset = presetFor(patch.providerId);
          if (preset.baseUrl) next.baseUrl = preset.baseUrl;
          if (preset.models.length) next.model = preset.models[0];
        }
        if (!next.baseUrl) next.baseUrl = presetFor(next.providerId).baseUrl;
        saveSettings(next);
        applyMotionPreference(next.reduceMotion);
        if (patch.rememberKey !== undefined && patch.rememberKey !== previous.rememberKey) {
          storeKey(key, next.rememberKey);
        }
        return next;
      });
    },
    [key]
  );

  const saveKey = useCallback(
    (value: string, remember?: boolean) => {
      const trimmed = value.trim();
      const shouldRemember = remember ?? settings.rememberKey;
      setKey(trimmed);
      storeKey(trimmed, shouldRemember);
      if (shouldRemember !== settings.rememberKey) {
        setSettings(previous => {
          const next = { ...previous, rememberKey: shouldRemember };
          saveSettings(next);
          return next;
        });
      }
    },
    [settings.rememberKey]
  );

  const forgetKey = useCallback(() => {
    setKey('');
    clearStoredKey();
  }, []);

  const setEffort = useCallback(
    (effort: Effort) => {
      setSettings(previous => {
        const next = { ...previous, effort };
        saveSettings(next);
        return next;
      });
    },
    []
  );

  const openKeyDialog = useCallback((reason?: string) => {
    setKeyDialog({ open: true, reason });
  }, []);
  const closeKeyDialog = useCallback(() => setKeyDialog({ open: false }), []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      key,
      hasKey: Boolean(key),
      update,
      saveKey,
      forgetKey,
      setEffort,
      keyDialog,
      openKeyDialog,
      closeKeyDialog
    }),
    [settings, key, update, saveKey, forgetKey, setEffort, keyDialog, openKeyDialog, closeKeyDialog]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
