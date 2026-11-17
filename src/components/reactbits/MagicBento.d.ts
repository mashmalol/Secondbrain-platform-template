import type { CSSProperties, ReactElement, ReactNode } from 'react';

export interface BentoItem {
  id?: string;
  label?: string;
  title?: string;
  description?: string;
  content?: ReactNode;
  icon?: ReactNode;
  visual?: string;
  href?: string;
  colSpan?: number;
  rowSpan?: number;
  onClick?: () => void;
  [key: string]: unknown;
}

export interface MagicBentoProps {
  items: BentoItem[];
  columns?: number;
  rowHeight?: number;
  gap?: number;
  radius?: number;
  theme?: 'dark' | 'light' | string;
  glowColor?: string;
  textAutoHide?: boolean;
  enableBorderGlow?: boolean;
  enableSpotlight?: boolean;
  spotlightRadius?: number;
  enableStars?: boolean;
  particleCount?: number;
  enableTilt?: boolean;
  enableMagnetism?: boolean;
  clickEffect?: boolean;
  intro?: boolean;
  disableAnimations?: boolean;
  onItemClick?: (item: BentoItem, index: number) => void;
  className?: string;
  style?: CSSProperties;
  [key: string]: unknown;
}

declare function MagicBento(props: MagicBentoProps): ReactElement | null;
export default MagicBento;
