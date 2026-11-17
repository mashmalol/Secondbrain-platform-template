import type { CSSProperties, ReactElement } from 'react';

export interface BranchItem {
  value: string;
  label: string;
  icon?: unknown;
  children?: BranchItem[];
  [key: string]: unknown;
}

export interface BranchedMenuProps {
  items: BranchItem[];
  defaultOpen?: number | number[] | string;
  defaultActive?: string;
  onSelect?: (value: string, item: BranchItem) => void;
  onToggle?: (value: string, open: boolean) => void;
  color?: string;
  accentColor?: string;
  lineColor?: string;
  width?: number;
  rowHeight?: number;
  indent?: number;
  trunk?: number;
  fontSize?: number;
  className?: string;
  style?: CSSProperties;
  [key: string]: unknown;
}

declare function BranchedMenu(props: BranchedMenuProps): ReactElement | null;
export default BranchedMenu;
