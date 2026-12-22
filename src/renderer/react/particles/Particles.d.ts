import type { CSSProperties, ReactElement } from 'react';

type ParticlesProps = {
  particleCount?: number;
  particleSpread?: number;
  speed?: number;
  particleColors?: string[] | string;
  particleBaseSize?: number;
  maxParticleSize?: number;
  sizeRandomness?: number;
  shape?: 'circle' | 'square' | 'ring' | 'sparkle';
  glow?: number;
  twinkle?: number;
  shimmer?: number;
  depthOfField?: number;
  connections?: boolean;
  connectionDistance?: number;
  drift?: 'none' | 'up' | 'down' | 'forward';
  driftSpeed?: number;
  moveParticlesOnHover?: boolean;
  hoverEffect?: 'parallax' | 'repel' | 'attract';
  particleHoverFactor?: number;
  hoverRadius?: number;
  clickBurst?: boolean;
  alphaParticles?: boolean;
  cameraDistance?: number;
  disableRotation?: boolean;
  variation?: number;
  intro?: boolean;
  opacity?: number;
  lightMode?: boolean;
  paused?: boolean;
  frameRate?: number;
  pixelRatio?: number;
  className?: string;
  style?: CSSProperties;
};

export default function Particles(props: ParticlesProps): ReactElement;
