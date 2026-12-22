# Luyện hợp âm guitar

Web app luyện hợp âm guitar: hiện sơ đồ thế bấm, nghe tiếng đàn qua micro và chấm xem bạn đã đánh đúng hợp âm chưa. Chạy hoàn toàn trên trình duyệt, không cần server.

Trang công khai: https://beanpog2410.github.io/guitar-chord-trainer/

## Tính năng

- 30 hợp âm chia theo nhóm: cơ bản, hợp âm 7, maj7/sus/add9, hợp âm chặn.
- Chế độ **Từng hợp âm**: đánh đúng đủ số lần thì chuyển sang hợp âm kế tiếp.
- Chế độ **Chuyển hợp âm 60 giây**: đổi qua lại giữa hai hợp âm, đếm số lần và lưu kỷ lục.
- Nút **Nghe mẫu** phát tiếng hợp âm để so.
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
  music/    nốt, thế bấm hợp âm (không biết gì về âm thanh)
  dsp/      FFT, chroma, so khớp hợp âm, bộ nhận theo khung (không biết gì về giao diện)
  audio/    micro, âm mẫu Karplus-Strong
  ui/       sơ đồ hợp âm, màn hình luyện
  harness/  trang chấm thử trên file WAV
tests/      test cho music/, dsp/ và giao diện
```

`dsp/` là hàm thuần: nhận mảng mẫu âm thanh, trả về chroma và điểm từng hợp âm. Nhờ vậy cùng một code chạy với micro, với file thu sẵn và trong test.

## Thu bộ dữ liệu để chỉnh ngưỡng

Thu WAV mono, mỗi file 2–3 giây, một lần gảy, đặt tên `hopam_kieu_so.wav`, ví dụ `Am_dung_03.wav`, `C_cam5_01.wav` (câm dây 5), `G_saiphim1_02.wav`. Để trong thư mục `recordings/` (đã có trong `.gitignore`, không đưa lên repo), rồi kéo thả vào trang `test.html`.

## Triển khai

Mỗi lần đẩy code lên `main`, workflow `Deploy to GitHub Pages` build và đưa thư mục `dist/` lên GitHub Pages. Trong Settings > Pages, mục Source cần đặt là **GitHub Actions**.
