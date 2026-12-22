# Luyện hợp âm guitar

Web app luyện hợp âm guitar: hiện sơ đồ thế bấm, nghe tiếng đàn qua micro và chấm xem bạn đã đánh đúng hợp âm chưa. Chạy hoàn toàn trên trình duyệt, không cần server.

Trang công khai: https://beanpog2410.github.io/guitar-chord-trainer/

## Tính năng

- **Luyện hợp âm:** thư viện 200 hợp âm (504 thế bấm sinh tự động, chia 4 cấp độ), hiện cấu tạo hợp âm, nút Thế khác.
  - Chế độ **Từng hợp âm**: đánh đúng đủ số lần thì chuyển sang hợp âm kế tiếp.
  - Chế độ **Chuyển hợp âm 60 giây**: chấm liên tục, bắt kịp đổi hợp âm mỗi 0,5 giây.
  - Chế độ **Kiểm tra từng dây**: gảy lần lượt từng dây, app báo dây đúng, câm hoặc sai phím.
  - **Thu mẫu của tôi**: gảy 3 lần để app chấm theo tiếng cây đàn của bạn.
- **Vòng hợp âm:** vòng có sẵn ở 12 giọng hoặc tự nhập, metronome, nhạc nền tự sinh (trống, bass, tiếng đệm) theo điệu ballad, slow rock, pop, bossa nova; chấm đổi hợp âm đúng giờ theo ô nhịp.
- **Học nhạc lý:** cấu tạo hợp âm, nốt trên cần đàn, giọng và capo, âm giai, luyện tai, câu nốt ngắn có chấm.
- **Lên dây:** tự nhận dây, kim lệch theo cent; Chuẩn, Drop D, Hạ nửa cung.
- Cài được như ứng dụng từ Chrome hoặc Edge, chạy khi không có mạng.
- Trang **Chấm thử trên bản thu** (`test.html`): chạy bộ chấm trên file WAV và hiện bảng nhầm lẫn.
- Tiến độ được lưu trong trình duyệt (localStorage).

## Chạy trên máy

Cần Node.js 22 trở lên.

```bash
npm install
npm run dev
```

Rồi mở địa chỉ Vite in ra (thường là http://localhost:5173). Micro chỉ chạy trên trang https hoặc localhost.

Các lệnh khác:

| Lệnh                | Làm gì                                       |
| ------------------- | -------------------------------------------- |
| `npm test`          | Chạy test (Vitest), gồm chấm 30 bản tổng hợp |
| `npm run typecheck` | Kiểm tra kiểu TypeScript                     |
| `npm run lint`      | ESLint                                       |
| `npm run format`    | Prettier                                     |
| `npm run build`     | Build ra thư mục `dist/`                     |

## Cấu trúc

```
src/
  music/    nốt, công thức hợp âm, sinh thế bấm, giọng, âm giai, điệu đệm, vòng hợp âm
  dsp/      FFT, chroma, so khớp hợp âm, YIN, nhận nốt, kiểm tra từng dây (không biết gì về giao diện)
  audio/    micro, âm mẫu Karplus-Strong, metronome và nhạc nền
  ui/       sơ đồ hợp âm, cần đàn, các màn hình
  harness/  trang chấm thử trên file WAV
tests/      test cho music/, dsp/, audio/ và giao diện
tools/      plugin sinh service worker, script vẽ biểu tượng
```

`dsp/` là hàm thuần: nhận mảng mẫu âm thanh, trả về chroma và điểm từng hợp âm. Nhờ vậy cùng một code chạy với micro, với file thu sẵn và trong test.

## Thu bộ dữ liệu để chỉnh ngưỡng

Thu WAV mono, mỗi file 2–3 giây, một lần gảy, đặt tên `hopam_kieu_so.wav`, ví dụ `Am_dung_03.wav`, `C_cam5_01.wav` (câm dây 5), `G_saiphim1_02.wav`. Để trong thư mục `recordings/` (đã có trong `.gitignore`, không đưa lên repo), rồi kéo thả vào trang `test.html`.

## Triển khai

Mỗi lần đẩy code lên `main`, workflow `Deploy to GitHub Pages` build và đưa thư mục `dist/` lên GitHub Pages. Trong Settings > Pages, mục Source cần đặt là **GitHub Actions**.
