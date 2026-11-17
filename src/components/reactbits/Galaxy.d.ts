import type { CSSProperties, ReactElement } from 'react';

export interface GalaxyProps {
  className?: string;
  style?: CSSProperties;
  focal?: [number, number] | number[];
  rotation?: [number, number] | number[];
  density?: number;
  starSpeed?: number;
  speed?: number;
  glowIntensity?: number;
  saturation?: number;
  twinkleIntensity?: number;
  flareIntensity?: number;
  layers?: number;
  opacity?: number;
  starColors?: string[];
  mouseRepulsion?: boolean;
  repulsionStrength?: number;
  autoCenterRepulsion?: number;
  backgroundColor?: string;
  dpr?: number;
  clickWarp?: boolean;
  disableAnimation?: boolean;
  intro?: boolean;
  mouseInteraction?: boolean;
  [key: string]: unknown;
}

declare function Galaxy(props: GalaxyProps): ReactElement | null;
export default Galaxy;
