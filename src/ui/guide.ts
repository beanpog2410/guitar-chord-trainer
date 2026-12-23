import { store } from '../storage';

/** Một dòng nói màn hình đang mở dùng để làm gì, hiện ngay dưới thanh chọn màn hình. */
export const VIEW_HINTS: Record<string, string> = {
  practice: 'Nhìn sơ đồ, gảy hợp âm, app nghe qua micro và chấm đúng sai.',
  play: 'Chơi theo vòng hợp âm với trống, bass và metronome. App chấm bạn đổi hợp âm có đúng nhịp không.',
  learn: 'Bài nhạc lý ngắn: cấu tạo hợp âm, nốt trên cần đàn, giọng, âm giai, luyện tai và câu nốt.',
  tuner: 'Gảy từng dây một, kim ở giữa và chữ xanh là dây đã chuẩn.',
};

export interface Guide {
  /** Đánh dấu bước bật micro là xong (hoặc chưa). */
  setMic(on: boolean): void;
}

/**
 * Hướng dẫn bắt đầu: hiện cho người mới, ẩn khi bấm "Đã hiểu", mở lại bằng nút Hướng dẫn.
 * `go` mở một màn hình, `toggleMic` bấm hộ nút micro ở trên cùng.
 */
export function startGuide(go: (view: string) => void, toggleMic: () => void): Guide {
  const box = document.getElementById('guide')!;
  const show = document.getElementById('guideShow')!;
  const gMic = document.getElementById('gMic') as HTMLButtonElement;
  const step = document.getElementById('gStepMic')!;

  const setHidden = (hidden: boolean): void => {
    box.hidden = hidden;
    show.hidden = !hidden;
    store.set('guideHidden', hidden);
  };
  setHidden(store.get('guideHidden', false));

  document.getElementById('guideHide')!.onclick = () => setHidden(true);
  show.onclick = () => {
    setHidden(false);
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  gMic.onclick = toggleMic;
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (b) go(b.dataset.go!);
  });

  return {
    setMic(on) {
      step.classList.toggle('done', on);
      gMic.textContent = on ? 'Micro đang bật' : 'Bật micro';
      gMic.classList.toggle('pri', !on);
    },
  };
}
