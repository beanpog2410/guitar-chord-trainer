# Luyện hợp âm guitar

Web app luyện hợp âm guitar: hiện sơ đồ thế bấm, nghe tiếng đàn qua micro và chấm xem bạn đã đánh đúng hợp âm chưa.

## Tính năng

- Hơn 30 hợp âm chia theo nhóm: cơ bản, hợp âm 7, maj7/sus/add9, hợp âm chặn.
- Chế độ **Từng hợp âm**: đánh đúng đủ số lần thì chuyển sang hợp âm kế tiếp.
- Chế độ **Chuyển hợp âm 60 giây**: đổi qua lại giữa hai hợp âm, đếm số lần và lưu kỷ lục.
- Nút **Nghe mẫu** phát tiếng hợp âm để so.
- Tiến độ được lưu trong trình duyệt (localStorage).

## Cách dùng

Mở trang, bấm **Bật micro**, cho phép trình duyệt dùng micro rồi gảy hợp âm. Nên lên dây đàn trước khi luyện.
Micro chỉ chạy trên trang https (hoặc localhost).

## Chạy trên máy

```bash
python3 -m http.server 8000
```

Rồi mở http://localhost:8000.

## Ghi chú

Phần chấm hợp âm chưa được thử nhiều với đàn thật, nên đôi khi có thể chấm sai, nhất là ngay sau khi vừa đổi hợp âm.
