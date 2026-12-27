const noop = () => {};
const mockCanvasContext = () => ({
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  globalAlpha: 1,
  font: '12px sans-serif',
  textAlign: 'left',
  textBaseline: 'alphabetic',
  fillRect: noop,
  clearRect: noop,
  strokeRect: noop,
  beginPath: noop,
  closePath: noop,
  moveTo: noop,
  lineTo: noop,
  arc: noop,
  ellipse: noop,
  quadraticCurveTo: noop,
  bezierCurveTo: noop,
  fill: noop,
  stroke: noop,
  save: noop,
  restore: noop,
  translate: noop,
  rotate: noop,
  scale: noop,
  fillText: noop,
  strokeText: noop,
  measureText: () => ({ width: 0 }),
  createLinearGradient: () => ({ addColorStop: noop }),
  createRadialGradient: () => ({ addColorStop: noop }),
  createPattern: () => null,
  getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  putImageData: noop,
  drawImage: noop,
});

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(String(key), String(value));
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

globalThis.window = {
  requestAnimationFrame: (cb) => setTimeout(cb, 16),
  cancelAnimationFrame: (id) => clearTimeout(id),
  devicePixelRatio: 1,
  screen: { deviceXDPI: 1, logicalXDPI: 1 },
  localStorage: globalThis.localStorage,
};
globalThis.document = {
  createElement: (tag) => {
    if (String(tag).toLowerCase() === 'canvas') {
      return {
        width: 128,
        height: 128,
        style: {},
        getContext: () => mockCanvasContext(),
      };
    }
    return { style: {} };
  },
  documentElement: { style: {} },
};
if (typeof globalThis.navigator === 'undefined') {
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node', platform: 'Win32' },
    configurable: true,
    writable: true,
  });
}
if (typeof globalThis.Image === 'undefined') {
  globalThis.Image = class MockImage {
    src = '';
    width = 0;
    height = 0;
    onload = null;
    onerror = null;
  };
}
