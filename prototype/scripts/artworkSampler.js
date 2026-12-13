const imageCache = new Map();
// The colour engine caches palettes. Only share images while loads overlap.
const MAX_PENDING_IMAGES = 16;

function imageKey(source) {
  if (typeof source === 'string') return source;
  return source?.currentSrc || source?.src || '';
}

function loadImage(source, imageFactory = () => new Image()) {
  if (typeof source !== 'string') return Promise.resolve(source);
  if (imageCache.has(source)) return imageCache.get(source);
  const promise = new Promise((resolve, reject) => {
    const image = imageFactory();
    if (!image) return reject(new Error('image factory returned no image'));
    if (/^https?:/i.test(source)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`artwork failed to load: ${source}`));
    image.src = source;
  }).finally(() => {
    if (imageCache.get(source) === promise) imageCache.delete(source);
  });
  if (imageCache.size >= MAX_PENDING_IMAGES) imageCache.delete(imageCache.keys().next().value);
  imageCache.set(source, promise);
  return promise;
}

export function clearArtworkImageCache() {
  imageCache.clear();
}

export async function sampleArtwork(source, { size = 64, canvasFactory, imageFactory } = {}) {
  const image = await loadImage(source, imageFactory);
  const canvas = canvasFactory ? canvasFactory() : document.createElement('canvas');
  const context = canvas?.getContext?.('2d', { willReadFrequently: true });
  if (!context || !image) throw new Error('artwork canvas is unavailable');
  const width = Math.max(1, Math.round(size));
  const height = Math.max(1, Math.round(size));
  canvas.width = width;
  canvas.height = height;
  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  let opaque = 0;
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 8) opaque += 1;
  if (!opaque) throw new Error('artwork contains no visible pixels');
  return { key: imageKey(source), pixels, width, height, opaquePixels: opaque };
}

export function artworkIdentity(source) {
  return imageKey(source);
}
