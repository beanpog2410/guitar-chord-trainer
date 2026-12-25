import './style.css';
import { openMic, type MicInput } from './audio/mic';
import { startPractice } from './ui/practice';
import { startTuner } from './ui/tuner';
import { startPlay } from './ui/play';
import { startLearn } from './ui/learn';
import { startGuide, VIEW_HINTS } from './ui/guide';
import type { View } from './ui/view';

type ViewId = 'practice' | 'play' | 'learn' | 'tuner';

const views: Record<ViewId, View> = {
  practice: startPractice(),
  play: startPlay(),
  learn: startLearn(),
  tuner: startTuner(),
};
const sections: Record<ViewId, HTMLElement[]> = {
  practice: [document.getElementById('view-practice')!, document.getElementById('view-practice-2')!],
  play: [document.getElementById('view-play')!],
  learn: [document.getElementById('view-learn')!],
  tuner: [document.getElementById('view-tuner')!],
};

let current: ViewId = 'practice';
let mic: MicInput | null = null;

function showView(id: ViewId): void {
  views[current].onShow?.(false);
  current = id;
  for (const [k, els] of Object.entries(sections)) els.forEach((e) => (e.hidden = k !== id));
  document.getElementById('viewHint')!.textContent = VIEW_HINTS[id];
  document.querySelectorAll<HTMLElement>('#tabs [data-view]').forEach((b) => {
    if (b.dataset.view === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  views[id].onShow?.(true);
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
}

document.getElementById('tabs')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view]');
  if (b) showView(b.dataset.view as ViewId);
});

const $mic = document.getElementById('mic')!;
const guide = startGuide(
  (id) => {
    showView(id as ViewId);
    sections[id as ViewId][0].scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  () => $mic.click(),
);
function loop(): void {
  if (!mic) return;
  requestAnimationFrame(loop);
  views[current].onFrame(mic.read(), performance.now());
}
$mic.onclick = async () => {
  if (mic) {
    mic.stop();
    mic = null;
    $mic.textContent = 'Bật micro';
    $mic.classList.remove('on');
    guide.setMic(false);
    Object.values(views).forEach((v) => v.onMic(null));
    return;
  }
  try {
    mic = await openMic(new URLSearchParams(location.search).has('fakemic'));
    $mic.textContent = 'Micro đang bật';
    $mic.classList.add('on');
    guide.setMic(true);
    Object.values(views).forEach((v) => v.onMic(mic));
    loop();
  } catch {
    mic = null;
    Object.values(views).forEach((v) => v.onMic(null));
    const msg = 'Không mở được micro. Hãy cho phép trình duyệt dùng micro rồi thử lại.';
    for (const id of ['status', 'tCents']) {
      const e = document.getElementById(id);
      if (e) {
        e.textContent = msg;
        e.className = 'status bad';
      }
    }
  }
};

const initial = location.hash.slice(1);
showView((['play', 'learn', 'tuner'] as string[]).includes(initial) ? (initial as ViewId) : 'practice');

// cài như ứng dụng và chạy khi không có mạng (chỉ ở bản build, không ở chế độ dev)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* trình duyệt chặn service worker: app vẫn chạy bình thường khi có mạng */
    });
  });
}
