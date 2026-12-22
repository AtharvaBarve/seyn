import { memo, useSyncExternalStore } from 'react';
import Particles from './Particles';

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'style'] });
  return () => observer.disconnect();
}

function readTheme() {
  const root = document.documentElement;
  return `${root.dataset.theme}|${root.style.getPropertyValue('--artwork-source')}`;
}

export const Starfield = memo(function Starfield() {
  const [theme, accent] = useSyncExternalStore(subscribeToTheme, readTheme).split('|');
  const colors = accent ? ['#f5f4f2', `color-mix(in srgb, #f5f4f2 78%, ${accent})`] : ['#f5f4f2'];

  return <Particles className="starfield" particleCount={112} particleColors={colors}
    particleBaseSize={43} maxParticleSize={2.1} sizeRandomness={0.45} cameraDistance={33}
    glow={0.13} twinkle={0.12} shimmer={0} opacity={0.65} speed={0.055}
    particleHoverFactor={0.4} frameRate={30} intro={false} clickBurst={false} lightMode={theme === 'light'} />;
});
