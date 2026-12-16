# song-refresh

**VI.** Công cụ làm mới hằng tuần dữ liệu phụ thuộc thời gian của bản web tĩnh caMap đường sông
(`public/song/`, https://taolaolab.com/ca-map/song/). Chạy trong GitHub Actions trước `npm run build`
(xem `.github/workflows/deploy.yml`): lịch trạng thái cống 14 ngày kể từ 00:00 hôm nay (giờ Việt Nam),
mực nước/độ mặn chính thức của KTTV nếu lấy được bản tin mới, và các dấu thời gian `dataVersion`/`builtAt`.
Dữ liệu làm mới **không** được commit lại: mỗi lần chạy workflow dựng lại artifact, nên lịch chạy hằng tuần
là đủ để trang luôn mới.

**EN.** Weekly refresh of the time-dependent data of the static caMap waterway site. It runs in the deploy
workflow before `npm run build`; refreshed files are not committed back.

## Pháp lý / Legal (bắt buộc)

- Chuỗi mực nước dự tính p5 (mô hình triều) là **dữ liệu nội bộ**: chỉ được tính trong thư mục tạm của
  lần chạy để suy ra *trạng thái* cống, không bao giờ ghi vào `public/` hay commit. Thư mục `data/tide/`
  chỉ chứa **tham số** đã khớp (hệ số UTide Vũng Tàu, hệ số mô hình chuyển đổi), không có chuỗi mực nước.
- Bản tin KTTV chính thức được công bố lại kèm nguồn và thời điểm phát hành (`levels.json`, `salinity.json`).
- Văn bản lý do của cống chỉ dùng `reason_public` của p3, thêm một lượt lọc số mức nước
  (`camap_server.legal`). Bộ kiểm tra pháp lý (`legal guard`) chạy trên toàn bộ trang *trước khi* ghi file;
  nếu vi phạm, công cụ thoát với mã 2 và không sửa gì.

The p5 series are INTERNAL: computed in a temp dir only, never published or committed; `data/tide/`
holds fitted parameters only. The legal guard runs over the whole site before anything is written.

## Chạy / Run

```sh
python3.14 -m venv .venv && .venv/bin/pip install -r song-refresh/requirements.txt
.venv/bin/python song-refresh/run.py --site public/song                       # today, with bulletin fetch
.venv/bin/python song-refresh/run.py --site /tmp/song --today 2026-12-30 --no-fetch   # test on a copy
.venv/bin/python song-refresh/run.py --site public/song --guard-only          # legal guard only (stdlib)
```

Options: `--days 14` (timeline length), `--fetch-days 10`, `--fetch-budget-s 480` (wall-clock limit of
the fetch), `--pred-days-before 1` / `--pred-days-after 30` (window of the internal tide series),
`--rebuild-levels`, `--keep-work DIR` (debug only: holds INTERNAL series, never commit it).
Exit codes: 0 ok, 1 error, 2 legal guard; in both failure cases the site is left untouched.
`poppler` (`pdftotext`) is used when installed, otherwise pdfplumber.

What it writes in `--site`: `data/gates_timeline.json`, `data/gates.json` (timelines of the 6 gates
off the routing graph), `data/meta.json` (`static.*`), `config.js` (`dataVersion` = refresh day,
`builtAt`), `sw.js` (cache `VERSION` stamp) and, only when new bulletin rows were fetched,
`data/levels.json` + `data/salinity.json`. Same bytes/shapes as `webapp/build_static.py`.

## Cách hoạt động / How it works

1. Bản tin: `data/observations.csv` (các dòng gần đây) + tải best-effort các bản tin 10 ngày qua bằng p4
   (User-Agent p4, ≥ 1,2 s giữa hai request tới cùng host, tôn trọng robots.txt; host lỗi 2 lần liên tiếp
   bị bỏ qua, tổng thời gian ≤ `--fetch-budget-s`). Lỗi mạng không bao giờ làm hỏng lần chạy.
2. p5 (chỉ dự tính): Vũng Tàu UTide + mô hình chuyển đổi cho Phú An, Xẻo Rô, Châu Đốc, Rạch Giá — các
   trạm mà luật cống p3 đọc — trong [hôm nay − 1, hôm nay + 30) ngày.
3. p3 `gate_status` + `CSVContext` mỗi 10 phút, đúng như `router/export_web.py`; `gates.json` như
   `webapp/build_static.py` (`GateOracle` của server).

Known differences vs. the source export (`--today 2026-12-16`): with `--pred-days-before 0
--pred-days-after 400 --no-fetch --rebuild-levels` the output equals the committed site byte for byte except
the time stamps (`generated_at`, `built_at`, `dataVersion`, sw `VERSION`) and the header comment of `config.js`. With the defaults, the HCMC
tidal gates differ at 00:00–01:30 of the first day only: the series now starts the day before, so the rule
sees the tide that was still above the closing threshold before midnight (the source series started at
00:00). The internal series spans 31 days instead of 400, which is enough for the ±15-day rank of the
Vàm Bà Lịch rule over the 14-day window. p3 notices are not scraped here (the committed `notices.jsonl`
is used); the gate catalogue is `data/gates.csv`.

## Đồng bộ từ repo nguồn / Re-sync from the source repo

Run from the root of this repo, after the source pipeline is up to date (p4 bulletins, p3 gates/notices,
p5 `fit` + `predict`, and `server/cache/places.json` present, i.e. the local server was started once):

```sh
python3 song-refresh/sync_from_source.py /path/to/ca-map            # vendored code + data/, with self-check
python3 song-refresh/sync_from_source.py /path/to/ca-map --check    # only report vendored-code drift
python3 song-refresh/sync_from_source.py /path/to/ca-map --code-only
```

The data sync keeps the bulletin rows of the last 45 days (`--days`) plus, per station, the newest issue
of each source / forecast / alarm and the last 3 observed dates, and checks that `levels.json` and
`salinity.json` rebuilt by the vendored code from the trimmed files equal the source server's output on
the full archive. `data/SOURCE.json` records the source commit, the cut-off and file hashes. Re-sync
whenever `public/song/` is re-copied from `webapp/dist-static/` (`webapp/build_static.py`), and at least
every few weeks so the committed bulletins do not age (the run warns when the newest issue is > 14 days old).

| `data/` | from (source repo) | size |
|---|---|---|
| `gates.csv`, `notices.jsonl` | `pipeline/data/derived/gates/` | 38 KB, 28 KB |
| `observations.csv` | `…/bulletins/observations.csv`, recent rows | ~1.5 MB |
| `salinity_forecast.csv` | `…/bulletins/salinity_forecast.csv`, recent issues | 4 KB |
| `station_coords.csv` | station coordinates as `camap_server.levels.station_coords()` resolves them | 2 KB |
| `tide/constants_vung_tau.json` | `…/tide/constants_vung_tau.json`, UTide coefficients only | 18 KB |
| `tide/transfer_<station>.json` | `…/tide/transfer_<station>.json`, coefficients + `usable` | 1 KB each |

Vendored code: `song_refresh/vendor/` (see its README); never edit it by hand, re-sync instead.
