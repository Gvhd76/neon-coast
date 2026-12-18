import './ui/styles.css';
import { Game } from './game/Game.js';
import { viewport } from './ui/Viewport.js';

// Entry point. Boots the game, restores state handed over by the artifact viewer
// (claude.hot) and registers the service worker for offline play (PWA).

function boot(hotData) {
  const root = document.getElementById('app');
  viewport.attach(root); // turns the game to landscape when a phone shows the page in portrait
  const game = new Game(root);
  if (hotData && typeof hotData === 'object') game.save.adoptHotData(hotData);
  game.init();
}

const hot = window.claude?.hot;
try {
  if (hot?.ready) hot.ready(boot);
  else boot(hot?.data ?? null);
} catch (_) {
  boot(null);
}

// Service worker: refused inside sandboxed frames, so failures are expected and ignored.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    try {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    } catch (_) {
      /* not allowed here */
    }
  });
}

// Block pinch-zoom / double-tap zoom gestures on iOS Safari.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
