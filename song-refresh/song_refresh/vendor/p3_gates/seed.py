"""Curated seed list of navigation-relevant gates, locks and tidal barriers.

This is the hand-maintained input of `python -m p3_gates.build_gates`, which adds
OSM coordinates and nearest OSM waterway names and writes data/derived/gates/gates.csv.

Sources are in research_notes/Đường sông Miền Tây bổ sung/sluices_locks.md.
Field notes:
  osm_id         OSM feature carrying the gate itself (n/w/r prefix); coordinates = centroid.
  approx         (lon, lat, how) used when the gate is not in OSM but a defensible public
                 location exists (e.g. "500 m along canal X from river Y", from press reports).
  osm_name_search  look for OSM features named exactly "Cống <name>" inside `bbox`
                 (typically the road bridge on top of the sluice) when osm_id is unknown.
  bbox           search box of `locate.py` (all OSM-evidence methods) for gates without osm_id/approx.
  trunk          river the gate's canal flows into (cluster-level, from QĐ 1834 geography); enables the
                 low-confidence `canal_mouth` method of `locate.py`.
  locate         documented position as a rule for `locate.py` (`offset_from_trunk` /
                 `offset_from_junction`), used instead of a hand-typed `approx`.
  has_lock       True / False / None (unknown).
  aliases        accent-free lower-case names used by the notice scraper gazetteer.
                 "!" prefix = distinctive enough to match without a "cống/âu" prefix.
"""
from __future__ import annotations

from .textutil import fold as _fold, normalize_vi as _nv, slugify as _slugify

KTTL_MN = "Công ty TNHH MTV Khai thác thủy lợi miền Nam"
SRC_QD1834 = "https://luatvietnam.vn/nong-nghiep/quyet-dinh-1834-qd-bnn-tl-2024-quy-trinh-van-hanh-cong-trinh-thuy-loi-cai-lon-cai-be-358409-d1.html"
SRC_VTC_HCMC = "https://vtcnews.vn/he-thong-cong-ngan-trieu-o-tp-hcm-van-hanh-ra-sao-ar1053821.html"
SRC_DBND_HCMC = "https://daibieunhandan.vn/chinh-thuc-van-hanh-lien-hoan-he-thong-ngan-trieu-tp-ho-chi-minh-10444901.html"
SRC_OSM = "https://www.openstreetmap.org/"

# Bounding box of the Cái Lớn – Cái Bé service area (lon_min, lat_min, lon_max, lat_max)
BBOX_CLCB = (104.70, 8.90, 105.75, 10.15)
BBOX_DELTA = (103.40, 8.30, 107.70, 11.60)   # = data/raw/delta2-261214.osm.pbf
# Search boxes for locate.py, one per QĐ 1834 cluster / project area (district extents, generous).
BBOX_CLUSTER = {
    "CT": (105.00, 9.80, 105.35, 10.10),     # Châu Thành (ex-Kiên Giang), right bank of sông Cái Bé
    "AB2": (104.78, 9.40, 105.15, 9.97),     # An Biên + An Minh coast (West Sea dyke)
    "AM": (104.78, 9.40, 105.15, 9.97),
    "QP5": (105.10, 9.00, 105.80, 9.75),     # Quản Lộ – Phụng Hiệp sub-areas (ex-Bạc Liêu, Cà Mau)
    "QP6": (105.10, 9.00, 105.80, 9.75),
    "QP7": (105.10, 9.00, 105.80, 9.75),
    "QP8": (105.10, 9.00, 105.80, 9.75),
}
BBOX_BAC_BEN_TRE = (106.10, 10.00, 106.80, 10.40)  # ex-Bến Tre north of sông Hàm Luông
# CT sluices close the canals of the Châu Thành polder where they enter sông Cái Bé (the Cái Bé right-bank
# dyke of the project); used only by the low-confidence canal_mouth method.
TRUNK_CLUSTER = {"CT": "Sông Cái Bé"}
# AB2 and AM sluices close the creeks of An Biên and An Minh at the West Sea dyke road (Cống Xẻo Nhào, the one
# named in OSM, is the ĐT.964 bridge over Rạch Xẻo Nhào); locate.py's low-confidence cluster_road_analogue
# places the others where the same road crosses their creek.
# QP5–QP8 (Quản Lộ – Phụng Hiệp) sluices form the salinity-control line along Quốc lộ 1 between Bạc Liêu and
# Cà Mau (Cống Khúc Tréo is the QL.1 bridge named so in OSM); same method, same low confidence.
DYKE_GROUP = {"AB2": "west_sea_an_bien_an_minh", "AM": "west_sea_an_bien_an_minh",
              "QP5": "ql1_quan_lo_phung_hiep", "QP6": "ql1_quan_lo_phung_hiep",
              "QP7": "ql1_quan_lo_phung_hiep", "QP8": "ql1_quan_lo_phung_hiep"}

HCMC_OPERATOR = "Trungnam Group (vận hành SCADA tại nhà điều hành Mương Chuối)"

GATES: list[dict] = []


def _g(**kw):
    kw.setdefault("cluster", "")
    kw.setdefault("osm_id", "")
    kw.setdefault("approx", None)
    kw.setdefault("osm_name_search", None)
    kw.setdefault("bbox", BBOX_DELTA)
    kw.setdefault("waterway_name", "")
    kw.setdefault("has_lock", None)
    kw.setdefault("lock_width_m", None)
    kw.setdefault("lock_length_m", None)
    kw.setdefault("lock_passage_min", None)
    kw.setdefault("operator", "")
    kw.setdefault("source_url", "")
    kw.setdefault("aliases", [])
    kw.setdefault("notes", "")
    GATES.append(kw)


# ---------------------------------------------------------------------------
# 1. HCMC tidal flood-control system (dự án 10.000 tỷ), 8 gates, combined operation
#    since 25/11/2026. Rule: Phú An >= +1.20 m (or +0.60 m with heavy rain).
# ---------------------------------------------------------------------------
for gid, name, osm, approx, ww, lock, aliases, notes, src in [
    ("hcmc_ben_nghe", "Cống ngăn triều Bến Nghé", "w620913925", None, "Kênh Bến Nghé", None,
     ["ben nghe"], "Có trạm bơm. Âu thuyền chưa xác nhận.", SRC_VTC_HCMC),
    ("hcmc_tan_thuan", "Cống ngăn triều Tân Thuận", "w696609505", None, "", True,
     ["tan thuan"], "Có trạm bơm và âu thuyền (lắp cửa âu 7/2026, kênh Tẻ–Đôi tạm cấm luồng).",
     "https://tienphong.vn/thi-cong-du-an-chong-ngap-10000-ty-kenh-te-doi-tam-cam-luong-post1859232.tpo"),
    ("hcmc_phu_xuan", "Cống ngăn triều Phú Xuân", "w1225333416", None, "", None,
     ["phu xuan"], "Giữ mực nước nội đồng +0,60 đến +1,20 m.", SRC_VTC_HCMC),
    ("hcmc_muong_chuoi", "Cống ngăn triều Mương Chuối", "w1225333417", None, "Rạch Mương Chuối", None,
     ["muong chuoi"], "Cống lớn nhất (khẩu độ 160 m); nhà điều hành SCADA.", SRC_DBND_HCMC),
    ("hcmc_cay_kho", "Cống ngăn triều Cây Khô", "w1225333414", None, "Rạch Cây Khô", None,
     ["cay kho"], "Cống lấy nước. OSM có polygon thứ hai w1225333418.", SRC_VTC_HCMC),
    ("hcmc_phu_dinh", "Cống ngăn triều Phú Định", "w796729734", None, "", None,
     ["phu dinh"], "Có trạm bơm; nằm trên hành lang kênh Đôi – Chợ Đệm – Bến Lức.", SRC_VTC_HCMC),
    ("hcmc_cau_kinh", "Cống ngăn triều Cầu Kinh", "", None, "Rạch Cầu Kinh", None,
     ["cau kinh"], "Không có trong OSM; báo chí ghi rạch Cầu Kinh, phường Tân Thuận. Khẩu độ 10–25 m.",
     "https://thesaigontimes.vn/tphcm-du-an-ngan-trieu-10-000-ti-dong-co-6-hang-muc-hoan-thanh-tren-90/"),
    ("hcmc_ba_buom", "Cống ngăn triều Bà Bướm", "",
     (106.74608, 10.73932, "approx: cửa rạch, nút cuối OSM way 1175730529 (Rạch Bà Bướm) phía sông Sài Gòn"),
     "Rạch Bà Bướm", None, ["ba buom"], "Không có trong OSM; toạ độ ước lượng tại cửa rạch. Khẩu độ 10–25 m.",
     SRC_VTC_HCMC),
]:
    _g(gate_id=gid, name=name, system="hcmc_tidal", province="TP.HCM", osm_id=osm, approx=approx,
       waterway_name=ww, has_lock=lock, operator=HCMC_OPERATOR, rule_id="hcmc_tidal", bbox=(106.60, 10.65, 106.80, 10.80),
       source_url=src, aliases=aliases, notes=notes)

# ---------------------------------------------------------------------------
# 2. Cái Lớn – Cái Bé system, QĐ 1834/QĐ-BNN-TL (20/6/2024), 50 structures in 8 clusters.
# ---------------------------------------------------------------------------
_g(gate_id="clcb_cai_lon", name="Cống Cái Lớn", system="cai_lon_cai_be", cluster="CL",
   province="An Giang", osm_id="w1009147705", waterway_name="Sông Cái Lớn", has_lock=True,
   lock_width_m=15, lock_passage_min=45, operator=KTTL_MN, rule_id="cai_lon_cai_be",
   source_url=SRC_QD1834, aliases=["!cai lon"],
   notes="11 khoang x 40 m + khoang âu 15 m; tổng 455 m. OSM: landuse=construction (tâm polygon); cầu w1319830448.")
_g(gate_id="clcb_cai_be", name="Cống Cái Bé", system="cai_lon_cai_be", cluster="CL",
   province="An Giang", osm_id="w1009147704", waterway_name="Sông Cái Bé", has_lock=True,
   lock_width_m=15, lock_passage_min=45, operator=KTTL_MN, rule_id="cai_lon_cai_be",
   source_url=SRC_QD1834, aliases=["!cai be"],
   notes="2 khoang x 35 m + âu 15 m. OSM: landuse=construction (tâm polygon); cầu w1319830444.")
_g(gate_id="clcb_xeo_ro", name="Cống Xẻo Rô", system="cai_lon_cai_be", cluster="AB1",
   province="An Giang",
   approx=(105.11062, 9.86033, "approx: 500 m dọc OSM way 485051422 (Kinh Xáng Xẻo Rô) tính từ sông Cái Lớn; "
           "báo chí: đầu kênh Xẻo Rô, cách sông Cái Lớn ~500 m"),
   waterway_name="Kinh Xáng Xẻo Rô", has_lock=True, lock_width_m=15, lock_passage_min=90,
   operator=KTTL_MN, rule_id="cai_lon_cai_be", source_url="https://vawr.org.vn/Upload/BaibaoKH/tran-dinh-hoa-63-2020.pdf",
   aliases=["!xeo ro"], notes="Âu 15 m chỉ cho tàu qua một chiều nên hay ùn tắc; thời gian chờ cao hơn.")
_g(gate_id="clcb_vam_ba_lich", name="Cống âu thuyền Vàm Bà Lịch", system="cai_lon_cai_be", cluster="CT",
   province="An Giang", waterway_name="Kênh Ông Hiển – Tà Niên", has_lock=True,
   operator="Ban QLDA ĐTXD các công trình NN&PTNT tỉnh (lịch do Sở NN&MT An Giang ban hành)",
   rule_id="vam_ba_lich",
   source_url="https://voh.com.vn/xa-hoi/ung-pho-xam-nhap-man-mua-kho-2025-kien-giang-trien-khai-cong-vam-ba-lich-579145.html",
   aliases=["!vam ba lich"], bbox=BBOX_CLUSTER["CT"],
   notes="Xã Vĩnh Hòa Phú cũ (nay Bình An, An Giang). Không có trong OSM; chưa có toạ độ công khai. "
         "Đóng ban đêm ~22:00–05:00 vào các đợt triều cường; tàu phải chờ.")

_CLCB_SMALL = {
    "CT": ["Rạch Tà Niên", "Kênh Đập Đá", "Rạch Cà Lang", "Kênh Sóc Tràm", "Xẻo Thầy Bảy"],
    "AB2": ["Kênh Thứ Nhất", "Kênh Thứ Hai", "Kênh Thứ Ba", "Kênh Thứ Tư", "Kênh Thứ Năm", "Kênh Thứ Sáu",
            "Kênh Thứ Bảy", "Xẻo Vẹt", "Xẻo Đôi (An Biên)", "Xẻo Quao"],
    "AM": ["Xẻo Bần", "Kênh Thứ Tám", "Kênh Thứ Chín", "Kênh Thứ Mười", "Xẻo Ngát", "Xẻo Nhào", "Xẻo Lá",
           "Thuồng Luồng", "Rọ Ghe", "Xẻo Đôi (An Minh)", "Chủ Vàng", "Mười Thân", "Mương Đào", "Kim Quy",
           "Cây Gõ", "Tiểu Dừa"],
    "QP5": ["Hộ Phòng (Chủ Chí)", "Giá Rai (Phó Sinh)", "Láng Trâm", "Nhàn Dân", "Cây Gừa"],
    "QP6": ["Lầu Bằng", "Khúc Tréo", "Sư Son", "Nọc Nạng"],
    "QP7": ["Tắc Vân", "Cà Mau (Quản Lộ)"],
    "QP8": ["Bạch Ngưu", "Đường Xuồng", "Thị Phụng", "Ông Hương"],
}
_CLCB_PROVINCE = {"CT": "An Giang", "AB2": "An Giang", "AM": "An Giang",
                  "QP5": "Cà Mau", "QP6": "Cà Mau", "QP7": "Cà Mau", "QP8": "Cà Mau"}


def _clcb_slug(name: str) -> str:
    return _slugify(name)


def _clcb_search_name(name: str) -> str:
    # "Xẻo Đôi (An Biên)" -> "Xẻo Đôi"; "Giá Rai (Phó Sinh)" -> "Giá Rai"
    return name.split("(")[0].strip()


for _cluster, _names in _CLCB_SMALL.items():
    for _name in _names:
        _base = _clcb_search_name(_name)
        _g(gate_id=f"clcb_{_cluster.lower()}_{_clcb_slug(_name)}", name=f"Cống {_name}",
           system="cai_lon_cai_be", cluster=_cluster, province=_CLCB_PROVINCE[_cluster],
           osm_name_search=f"Cống {_base}", bbox=BBOX_CLUSTER[_cluster], trunk=TRUNK_CLUSTER.get(_cluster),
           dyke_group=DYKE_GROUP.get(_cluster),
           has_lock=None, operator=KTTL_MN,
           rule_id="cai_lon_cai_be", source_url=SRC_QD1834,
           aliases=[_fold(_nv(_base))],
           notes=f"QĐ 1834 Điều 4, cụm {_cluster}. Thông số trong Phụ lục II (chưa đọc được).")

# ---------------------------------------------------------------------------
# 3. Other named locks / salinity barriers
# ---------------------------------------------------------------------------
_g(gate_id="ntt_nguyen_tan_thanh", name="Cống âu Nguyễn Tấn Thành", system="nguyen_tan_thanh",
   province="Đồng Tháp", waterway_name="Kênh Nguyễn Tấn Thành", has_lock=True, lock_width_m=12,
   lock_length_m=150, lock_passage_min=60, operator="Tỉnh Đồng Tháp (bàn giao từ Ban 10, Bộ NN&MT)",
   rule_id="generic_seasonal",
   source_url="https://tuoitre.vn/cong-ngan-man-lon-thu-2-mien-tay-hoan-thanh-tau-thuyen-van-qua-binh-thuong-khi-dong-cong-20241021144402324.htm",
   aliases=["!nguyen tan thanh"], bbox=(106.10, 10.25, 106.45, 10.55),
   locate={"kind": "offset_from_trunk", "trunk": "Sông Tiền|Sông Mỹ Tho", "dist_m": 420,
           "source": "Tuổi Trẻ/PLO: đầu kênh, cách sông Tiền ~420 m"},
   notes="Đầu kênh Nguyễn Tấn Thành, cách sông Tiền ~420 m (xã Kim Sơn, Đồng Tháp; trước là Song Thuận/Bình Đức, "
         "Tiền Giang). Không có trong OSM. 1 khoang 40 m + âu 12 m; qua âu gần 1 giờ.")
_g(gate_id="ninh_quoi", name="Cống âu Ninh Quới", system="ninh_quoi", province="Cà Mau",
   waterway_name="Kinh Quản Lộ - Phụng Hiệp", has_lock=True, lock_passage_min=60, operator=KTTL_MN,
   rule_id="ninh_quoi_lock",
   source_url="https://nongnghiepmoitruong.vn/video/cong-au-thuyen-ninh-quoi-giup-dieu-tiet-nuoc-va-ho-tro-san-xuat-hieu-qua-tv787087.html",
   aliases=["!ninh quoi"], bbox=(105.35, 9.35, 105.70, 9.65),
   locate={"kind": "offset_from_junction", "place": "Ninh Quới", "dist_m": 750,
           "toward": (105.9733, 9.6027), "toward_name": "Sóc Trăng",
           "source": "nongnghiepmoitruong: ~750 m từ ngã tư Ninh Quới về phía Sóc Trăng"},
   notes="~750 m từ ngã tư Ninh Quới về phía Sóc Trăng (xã Ninh Quới, Hồng Dân cũ). Âu vận hành 7 lượt/ngày "
         "05:30–20:30. Không có trong OSM.")
_g(gate_id="rach_mop", name="Cống âu Rạch Mọp", system="rach_mop", province="Cần Thơ",
   approx=(106.04041, 9.77981, "approx: 500 m dọc OSM way 877504139 (Rạch Mọp) tính từ đầu phía sông Hậu"),
   waterway_name="Rạch Mọp", has_lock=True, rule_id="generic_seasonal",
   source_url="https://nongnghiepmoitruong.vn/video/cong-au-rach-mop-hon-500-ty-dong-vuot-tien-do-thi-cong-tv421453.html",
   aliases=["!rach mop"], notes="Cách sông Hậu ~500 m (Sóc Trăng cũ). Kích thước âu chưa rõ.")
_g(gate_id="vung_liem", name="Hệ thống cống Vũng Liêm", system="vung_liem", province="Vĩnh Long",
   waterway_name="Rạch Vũng Liêm", has_lock=None, operator=KTTL_MN, rule_id="generic_seasonal",
   source_url="https://nongnghiepmoitruong.vn/ba-kich-ban-nguon-nuoc-ung-pho-voi-el-nino-d824982.html",
   aliases=["vung liem"], bbox=(106.00, 9.95, 106.35, 10.20), notes="Vị trí từng cống chưa rõ.")
_g(gate_id="ba_lai", name="Cống đập Ba Lai", system="ba_lai", province="Vĩnh Long", osm_id="w690043855",
   waterway_name="Sông Ba Lai", has_lock=None, rule_id="generic_seasonal",
   source_url=SRC_OSM + "way/690043855", aliases=["!dap ba lai", "ba lai"],
   notes="OSM: cầu 'Cống Ba Lai' trên thân cống (w690043855); 'Đập Ba Lai' w690044056. Chưa xác nhận âu thuyền.")
_g(gate_id="lang_the", name="Cống Láng Thé", system="lang_the", province="Vĩnh Long", osm_id="w1311446462",
   waterway_name="Rạch Láng Thé", has_lock=None, rule_id="generic_seasonal",
   source_url=SRC_OSM + "way/1311446462", aliases=["lang the"], notes="OSM: cầu tên 'Cống Láng Thé'.")
for gid, name in [("bbt_tan_phu", "Tân Phú"), ("bbt_ben_ro", "Bến Rớ"), ("bbt_an_hoa", "An Hóa"),
                  ("bbt_thu_cuu", "Thủ Cửu"), ("bbt_ben_tre", "Bến Tre"), ("bbt_cai_quao", "Cái Quao"),
                  ("bbt_vam_nuoc_trong", "Vàm Nước Trong"), ("bbt_vam_thom", "Vàm Thơm")]:
    _g(gate_id=gid, name=f"Cống {name}", system="bac_ben_tre", province="Vĩnh Long",
       has_lock=None, rule_id="generic_seasonal", bbox=BBOX_BAC_BEN_TRE,
       source_url="https://plo.vn/sau-6-nam-du-an-quan-ly-nuoc-ben-tre-chi-hoan-thanh-28-cong-ngan-man-post755825.html",
       aliases=[_fold(_nv(name))],
       notes="Dự án quản lý nước Bắc Bến Tre (JICA-3). Chỉ Tân Phú và Bến Rớ (thượng Ba Lai) đã hoàn thành theo PLO; "
             "trạng thái các cống còn lại cuối 2026 chưa rõ.")

# Flood-control sluices in Tứ giác Long Xuyên (close in early flood season).
_g(gate_id="tra_su", name="Cống Trà Sư", system="tu_giac_long_xuyen", province="An Giang", osm_id="w745465872",
   waterway_name="Kinh Trà Sư", has_lock=None, rule_id="generic_flood",
   source_url="https://www.sggp.org.vn/dong-2-cong-tra-su-va-tha-la-dieu-tiet-lu-vung-tu-giac-long-xuyen-post812805.html",
   aliases=["!tra su"], notes="OSM: cầu tên 'Cống Trà Sư'. Đóng điều tiết lũ đầu mùa lũ (thường tháng 7–8).")
_g(gate_id="tha_la", name="Cống Tha La", system="tu_giac_long_xuyen", province="An Giang", osm_id="w126999144",
   waterway_name="Kinh Tha La", has_lock=None, rule_id="generic_flood",
   source_url="https://www.sggp.org.vn/dong-2-cong-tra-su-va-tha-la-dieu-tiet-lu-vung-tu-giac-long-xuyen-post812805.html",
   aliases=["!tha la"], notes="OSM: cầu tên 'Cống Tha La'. Đóng điều tiết lũ đầu mùa lũ.")

# ---------------------------------------------------------------------------
# 4. Other OSM-mapped named sluices / lock gates (no published rules -> generic, low confidence)
# ---------------------------------------------------------------------------
for gid, name, osm, prov, lock, notes in [
    ("osm_vam_kinh", "Cống Vàm Kinh", "w1224713315", "Đồng Tháp", None, "Vùng ngọt hóa Gò Công. OSM waterway=dam."),
    ("osm_rach_dao", "Cống Rạch Đào", "n5302995921", "Đồng Tháp", None, "OSM tourism=attraction."),
    ("osm_kenh_dieu", "Cống Kênh Điều", "n10799681135", "Đồng Tháp", None, ""),
    ("osm_rach_ba_luu", "Cống Thủy Lợi Rạch Bà Lựu", "n10799629087", "Đồng Tháp", None, ""),
    ("osm_bay_gia", "Cống Bảy Giá", "w688635135", "Cần Thơ", None, "OSM waterway=lock_gate (thường dùng cho cống)."),
    ("osm_tong_cang_moi", "Cống Tổng Cáng Mới", "w689325088", "Cần Thơ", None, "OSM waterway=lock_gate."),
    ("osm_tra_duoc", "Cống Trà Đuốc", "w689325089", "Cần Thơ", None, "OSM waterway=lock_gate."),
    ("osm_chinh_hau", "Cống Chính Hậu", "w689325090", "Cần Thơ", None, "OSM waterway=lock_gate."),
    ("osm_cong_96", "Cống 96", "w689325091", "Cần Thơ", None, "OSM waterway=lock_gate."),
    ("osm_muong_dieu", "Cống Mương Điều", "n13009052578", "Cần Thơ", None, "OSM waterway=floodgate."),
    ("osm_rach_chanh", "Âu tàu Rạch Chanh", "w1546467610", "Tây Ninh", True,
     "OSM: 2 cửa lock_gate (w1546467610, w1546467611) và mặt nước 'Âu tàu Rạch Chanh' (w776027075)."),
    ("osm_rach_mieu_lock", "Cống/âu trên Rạch Miễu (OSM, chưa rõ tên)", "w1373600562", "Vĩnh Long", None,
     "OSM lock_gate không tên giữa hai đoạn dam."),
    ("osm_rach_cai_bong", "Cống trên Rạch Cái Bông (OSM, chưa rõ tên)", "n6486606581", "Vĩnh Long", None,
     "OSM lock_gate không tên."),
    ("osm_rach_dong_cung", "Cống trên Rạch Đồng Cùng (OSM, chưa rõ tên)", "w1023922811", "Cà Mau", None,
     "OSM lock_gate không tên."),
    ("osm_kenh_ong_luc", "Cống trên Kênh Ông Lục (OSM, chưa rõ tên)", "w688888248", "Cần Thơ", None,
     "OSM lock_gate không tên."),
    ("osm_sau_que_2", "Cống Sáu Quế 2", "w689274641", "Cần Thơ", None, "OSM lock_gate; kênh cùng tên."),
    ("osm_lock_canal_9_77", "Âu trên kênh (OSM lock=yes, chưa rõ tên)", "w1374320531", "Cần Thơ", True,
     "OSM waterway=canal + lock=yes."),
    ("osm_rach_chiec", "Cống đập Rạch Chiếc", "w720042825", "TP.HCM", None, "OSM man_made=bridge trên đập."),
    ("osm_cong_so_6", "Cống số 6", "n8589472727", "TP.HCM", None, "OSM lock_gate (Bà Rịa – Vũng Tàu cũ)."),
]:
    _alias = _fold(_nv(name.replace("Cống Thủy Lợi ", "").replace("Cống ", "").replace("Âu tàu ", "")))
    _g(gate_id=gid, name=name, system="osm_other", province=prov, osm_id=osm, has_lock=lock,
       rule_id="generic_seasonal", source_url=SRC_OSM + {"n": "node/", "w": "way/", "r": "relation/"}[osm[0]] + osm[1:],
       aliases=[] if "chưa rõ tên" in name else [_alias], notes=notes)


def by_id() -> dict[str, dict]:
    return {g["gate_id"]: g for g in GATES}
