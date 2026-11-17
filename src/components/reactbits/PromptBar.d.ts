import type { ReactElement } from 'react';

export interface PromptBarSource {
  key: string;
  name: string;
  description?: string;
  icon?: unknown;
  [key: string]: unknown;
}

export interface PromptBarCommand {
  key: string;
  name: string;
  description?: string;
  [key: string]: unknown;
}

export interface PromptBarModel {
  key: string;
  name: string;
  tag?: string;
  [key: string]: unknown;
}

export interface PromptBarSendOptions {
  attachments?: string[];
  model?: PromptBarModel;
  effort?: string;
}

export interface PromptBarProps {
  placeholder?: string;
  sources?: PromptBarSource[];
  commands?: PromptBarCommand[];
  models?: PromptBarModel[];
  defaultModel?: string;
  efforts?: string[];
  defaultEffort?: string;
  initialDraft?: string;
  onEffortChange?: (effort: string) => void;
  busy?: boolean;
  onSend?: (text: string, options: PromptBarSendOptions) => void;
  onStop?: () => void;
  onAttach?: () => unknown;
  onDictate?: () => unknown;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  width?: number;
  radius?: number;
  maxRows?: number;
  morphDuration?: number;
  squash?: number;
  tilt?: number;
  pressScale?: number;
  className?: string;
  [key: string]: unknown;
}

declare function PromptBar(props: PromptBarProps): ReactElement | null;
export default PromptBar;
