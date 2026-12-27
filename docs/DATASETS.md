# Nguồn dữ liệu & Ẩn danh thông tin

Nhóm dùng 2 bộ đề chuẩn công khai để kiểm tra thuật toán và 1 bộ dữ liệu giả lập quy mô trường học. Tất cả đều không chứa thông tin cá nhân thật.

![Luồng từ file dữ liệu đến kết quả lịch thi](./diagrams/02-algorithm-pipeline.svg)

## 1. Toronto (13 bộ — dùng cho kiểm thử N1)
- **Tác giả:** Carter, Laporte & Lee (1996), *Examination timetabling: Algorithmic strategies and applications*.
- **Nguồn tải:** University of Nottingham (`https://www.cs.nott.ac.uk/~pszrq/data.htm`) — gồm `Toronto.zip` (13 cặp `.crs`/`.stu`, kiểm tra CRC-32 khi giải nén), `II.zip` (6 cặp) và `correctedIIc.zip` (3 file `.stu` sửa lỗi).
- **Giấy phép:** Dữ liệu nghiên cứu học thuật công khai.
- **Ngày tải:** `2026-12-24`.
- **Tên 13 bộ:** `car-f-92`, `car-s-91`, `ear-f-83`, `hec-s-92`, `kfu-s-93`, `lse-f-91`, `pur-s-93`, `rye-s-93`, `sta-f-83`, `tre-s-92`, `uta-s-92`, `ute-s-92`, `yor-f-83`.

## 2. ITC 2007 Track 1 (12 bộ — dùng cho kiểm thử N2)
- **Nguồn gốc:** Cuộc thi quốc tế ITC 2007 (McCollum et al., 2010).
- **Mirror đã tải:** `https://github.com/davidvanbulck/ITC-2007-CETT` (`set1.exam` đến `set12.exam`, kèm `toy.exam`, `toy2.exam`).
- **Giấy phép:** Dữ liệu cuộc thi học thuật công khai.
- **Ngày tải:** `2026-12-24`.
- **Lưu ý dữ liệu gốc:** 11/12 file dùng tên `EXAM_COINCIDENCE` (code tự đổi về `COINCIDENCE`); riêng `set6.exam` dòng 95 (`E93`) có `duration = 0` nên bộ đọc cho phép khi bật `allow_zero_duration=True`.

## 3. Dữ liệu giả lập quy mô trường học (dùng cho kiểm thử N4)
- **Quy mô:** 12.000 sinh viên, 450 môn thi, 40 phòng, 28 ca, 120 giám thị và 30 sinh viên cần hỗ trợ riêng.
- **Cách tạo:** Sinh cố định bằng `benchmarks/generator.py` với `seed=42` để ai chạy lại cũng ra đúng một kết quả.
- **Ẩn danh khi nhập file thật:** Khi tải file `.xlsx`/`.csv` từ trường, mã sinh viên và giảng viên được băm một chiều bằng SHA-256 (`core/parsers/tabular.py::anonymize_identifier`), không lưu thông tin cá nhân gốc lên kho mã nguồn.

## 4. Hai bộ mẫu nhỏ để thử trực tiếp trên app
Nằm sẵn trong `data/app_samples/`:
- `toronto_hec92/` — 81 môn, 2.823 SV (kèm file `.crs`/`.stu`, `.json` và `.csv`).
- `itc2007_set9/` — 169 môn, 624 SV, 25 ca (kèm file `.exam`, `.json` và `.csv`).
