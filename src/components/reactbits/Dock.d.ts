import type { CSSProperties, ReactElement, ReactNode } from 'react';

export interface DockItem {
  icon: ReactNode;
  label: string;
  active?: boolean;
  onClick?: () => void;
  badge?: ReactNode;
  disabled?: boolean;
  [key: string]: unknown;
}

export interface DockProps {
  items: DockItem[];
  baseItemSize?: number;
  magnification?: number;
  panelHeight?: number;
  gap?: number;
  distance?: number;
  roundness?: number;
  theme?: 'dark' | 'light' | string;
  accentColor?: string;
  showLabels?: boolean;
  showIndicators?: boolean;
  showBadges?: boolean;
  className?: string;
  style?: CSSProperties;
  [key: string]: unknown;
}

declare function Dock(props: DockProps): ReactElement | null;
export default Dock;
