"""Fetchers, one per source. All only touch public Vietnamese government hydro-met sites."""
from __future__ import annotations

import csv
import html
import re
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path

from .common import VN_TZ, daterange_desc, iso, now_vn, raw_dir, strip_accents
from .http import Manifest, PoliteSession, fetch_pdf, known_missing, log_fetch, _locked_append

KTTV = "https://kttv.gov.vn/upload"
AGIA = "https://angiang.gov.vn/sites/default/files"
KTTVNB = "https://kttvnb.vn"

# ----------------------------------------------------------------- URL patterns


def urls_kttv_tthv(d: date) -> list[str]:
    """National 10-day sea tide bulletin (Phòng Dự báo Hải văn), issued 09:30."""
    ymd = d.strftime("%Y%m%d")
    base = f"{KTTV}/haivan/{d.year}/{d.month}/{d.day}"
    return [f"{base}/dbqg-tthv-{ymd}_0930.pdf", f"{base}/dbqg-tthv-{ymd}-_0930.pdf"]


def urls_kttv_tvhn(d: date) -> list[str]:
    """National short-range hydrology bulletin (TVHN), issued 10:30; Tân Châu / Châu Đốc table."""
    ymd = d.strftime("%Y%m%d")
    return [f"{KTTV}/thuyvan1/{d.year}/{d.month}/{d.day}/dbqg_tvhn_{ymd}_1030.pdf",
            f"{KTTV}/thuyvan2/{d.year}/{d.month}/{d.day}/dbqg_tvhn_{ymd}_1030.pdf"]


XMAN_MONTHS = {11, 12, 1, 2, 3, 4, 5, 6}  # dry season only


def _xman_days(d: date) -> bool:
    """XMAN is issued on the 10th, 20th and last day of the month (±1 day tolerance)."""
    last = ((d.replace(day=1) + timedelta(days=32)).replace(day=1) - timedelta(days=1)).day
    return d.day in (9, 10, 11, 19, 20, 21, 1) or d.day >= last - 1


def urls_kttv_xman(d: date) -> list[str]:
    """National Nam Bộ salinity bulletin (XMAN), ~every 10 days in the dry season, issued 15:00.

    Seen in thuyvan1/ and thuyvan2/, sometimes in the folder of a later day (20260320 under 2026/3/22).
    """
    if d.month not in XMAN_MONTHS or not _xman_days(d):
        return []
    ymd = d.strftime("%Y%m%d")
    out = []
    for lag in (0, 1, 2):
        f = d + timedelta(days=lag)
        for sub in ("thuyvan1", "thuyvan2"):
            out.append(f"{KTTV}/{sub}/{f.year}/{f.month}/{f.day}/dbqg_xman_{ymd}_1500.pdf")
    return out


def urls_agia_tvhn(d: date) -> list[str]:
    """An Giang provincial short-range hydrology bulletin, issued 11:30. Sporadic uploads."""
    ymd = d.strftime("%Y%m%d")
    folders = [(d.year, d.month)]
    if d.day >= 28:
        n = (d.replace(day=1) + timedelta(days=32))
        folders.append((n.year, n.month))
    if d.day <= 2:
        p = d.replace(day=1) - timedelta(days=1)
        folders.append((p.year, p.month))
    out = []
    for y, m in folders:
        b = f"{AGIA}/{y}/{m:02d}/tap-tin-dinh-kem/agiatvhn{ymd}1130"
        out += [b + ".pdf", b + "-1.pdf"]
    return out


PATTERNED = {
    "kttv_tthv": urls_kttv_tthv,
    "kttv_tvhn": urls_kttv_tvhn,
    "kttv_xman": urls_kttv_xman,
    "agia_tvhn": urls_agia_tvhn,
}


def fetch_patterned(source: str, since: date, until: date, session: PoliteSession, history: dict,
                    retry_missing: bool = False, log=print) -> dict:
    url_fn = PATTERNED[source]
    man = Manifest(source)
    st = {"ok": 0, "skip": 0, "missing": 0, "known_missing": 0, "error": 0}
    for d in daterange_desc(since, until):
        urls = url_fn(d)
        if not urls:
            continue
        if man.has_date(d):
            st["skip"] += 1
            continue
        got = False
        for url in urls:
            if not retry_missing and known_missing(history, url, d):
                st["known_missing"] += 1
                continue
            rel = f"{d.year}/{url.rsplit('/', 1)[1]}"
            res = fetch_pdf(session, man, source, url, d, rel)
            if res in ("ok", "skip"):
                st[res] += 1
                got = True
                break
            if res.startswith("error") or res.startswith("5"):
                st["error"] += 1
        if not got:
            st["missing"] += 1
        if got and st["ok"] and st["ok"] % 25 == 0:
            log(f"  [{source}] {st['ok']} new files, at {d}")
    return st


# ----------------------------------------------------------------- kttvnb.vn (Đài KTTV Nam Bộ)

KTTVNB_RSS = KTTVNB + "/index.php?option=com_content&view=category&id=100&format=feed&type=rss&limitstart={n}"
KTTVNB_ARTICLE = KTTVNB + "/index.php?option=com_content&view=article&id={id}"
KTTVNB_WANTED = re.compile(r"^(HCMC_TVHN|NABO_LULU|HOCM_TBTC|HOCM_CBTC|HOCM_TVHN)_", re.I)
ARTICLE_FIELDS = ["id", "title", "published", "attachments", "fetched_at"]


def _title_wanted(title: str) -> bool:
    t = strip_accents(title).upper()
    t = re.sub(r"\s+", " ", t)
    if not re.search(r"THUY VAN|TRIEU CUONG", t):
        return False
    return not re.search(r"HAI VAN|HAN VUA|HAN DAI|VAN HANH|THUY HAN|THANG \d|PHUC VU", t)


def parse_rss(xml_bytes: bytes) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    items = []
    for it in root.iter("item"):
        link = (it.findtext("link") or "").strip()
        m = re.search(r"/(\d+)-[^/]*$", link)
        if not m:
            continue
        try:
            pub = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(VN_TZ)
        except (TypeError, ValueError):
            pub = None
        items.append({"id": int(m.group(1)), "title": html.unescape(it.findtext("title") or "").strip(),
                      "link": link, "published": pub})
    return items


def parse_attachments(page_html: str) -> list[tuple[int, str]]:
    seen, out = set(), []
    for m in re.finditer(r"attachments/article/(\d+)/([^\"'<>\s?#]+\.pdf)", page_html, re.I):
        key = (int(m.group(1)), m.group(2))
        if key not in seen:
            seen.add(key)
            out.append(key)
    return out


def _bdate_from_name(name: str) -> date | None:
    m = re.search(r"_(20\d{6})", name)
    if m:
        try:
            return datetime.strptime(m.group(1), "%Y%m%d").date()
        except ValueError:
            return None
    return None


def fetch_kttvnb(since: date, until: date, session: PoliteSession, history: dict, log=print,
                 max_pages: int = 400) -> dict:
    source = "kttvnb"
    man = Manifest(source)
    art_path = raw_dir(source) / "articles.csv"
    done: dict[int, dict] = {}
    if art_path.exists():
        with art_path.open(newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                done[int(r["id"])] = r
    st = {"rss_pages": 0, "articles": 0, "ok": 0, "skip": 0, "missing": 0, "other_attachments": 0}
    stop_before = since - timedelta(days=1)
    # 1) attachments of already-seen articles that became wanted later (no RSS/article request needed)
    for aid_row in list(done.values()):
        for a in [x for x in aid_row["attachments"].split(";") if x]:
            aid, _, name = a.partition("/")
            bd = _bdate_from_name(name)
            if not KTTVNB_WANTED.match(name) or (bd and not (stop_before <= bd <= until)):
                continue
            purl = f"{KTTVNB}/attachments/article/{a}"
            if man.has_url(purl):
                continue
            res = fetch_pdf(session, man, source, purl, bd, a)
            if res in ("ok", "skip"):
                st[res] += 1
            else:
                st["missing"] += 1
    # 2) walk the RSS feed back to `since`
    n = 0
    while st["rss_pages"] < max_pages:
        url = KTTVNB_RSS.format(n=n)
        status, body = session.get(url)
        log_fetch(source, url, None, status, len(body))
        st["rss_pages"] += 1
        if status != 200:
            log(f"  [kttvnb] RSS {url} -> {status}; stopping")
            break
        try:
            items = parse_rss(body)
        except ET.ParseError:
            log(f"  [kttvnb] RSS parse error at limitstart={n}; stopping")
            break
        if not items:
            break
        for it in items:
            pub = it["published"]
            if pub and (pub.date() < stop_before or pub.date() > until + timedelta(days=1)):
                continue
            if not _title_wanted(it["title"]):
                continue
            prev = done.get(it["id"])
            if prev is not None:
                atts = [a for a in prev["attachments"].split(";") if a]
                # an article seen with no attachment yet is re-checked for 3 days after publication
                fresh = not atts and pub is not None and (now_vn().date() - pub.date()).days <= 3
                if not fresh and all(man.has_url(f"{KTTVNB}/attachments/article/{a}")
                                     for a in atts if KTTVNB_WANTED.match(a.split("/")[-1])):
                    st["skip"] += 1
                    continue
            aurl = KTTVNB_ARTICLE.format(id=it["id"])
            s2, page = session.get(aurl)
            log_fetch(source, aurl, pub.date() if pub else None, s2, len(page))
            st["articles"] += 1
            if s2 != 200:
                continue
            atts = parse_attachments(page.decode("utf-8", errors="replace"))
            row = {"id": it["id"], "title": it["title"], "published": iso(pub) if pub else "",
                   "attachments": ";".join(f"{a}/{nme}" for a, nme in atts), "fetched_at": iso(now_vn())}
            if prev is None or prev["attachments"] != row["attachments"]:  # later rows win on load
                _locked_append(art_path, ARTICLE_FIELDS, row)
            done[it["id"]] = row
            for aid, name in atts:
                if not KTTVNB_WANTED.match(name):
                    st["other_attachments"] += 1
                    continue
                purl = f"{KTTVNB}/attachments/article/{aid}/{name}"
                res = fetch_pdf(session, man, source, purl, _bdate_from_name(name), f"{aid}/{name}")
                if res in ("ok", "skip"):
                    st[res] += 1
                else:
                    st["missing"] += 1
        oldest = min((i["published"] for i in items if i["published"]), default=None)
        if oldest and oldest.date() < stop_before:
            break
        n += len(items)
    return st


SOURCES = ["kttv_tthv", "kttv_tvhn", "kttv_xman", "agia_tvhn", "kttvnb"]
