"""Dựng mạng lưới đường sông cho caMap từ dữ liệu OpenStreetMap (waterway=river|canal).

Đầu vào: JSON của Overpass (`out tags geom`). Đầu ra: river.json gồm
- n: danh sách nút giao [lat, lon] (đã nhân 1e5, số nguyên)
- e: cạnh [a, b, độ dài mét, chỉ số tên, chỉ số hình]
- t: tên sông/kênh
- g: hình dạng từng cạnh (đã rút gọn), mã hóa delta số nguyên 1e5
Chạy: python3 build_graph.py rivers.json
"""
import json, math, sys
from collections import defaultdict

src = sys.argv[1]
data = json.load(open(src, encoding='utf-8'))
ways = [el for el in data['elements'] if el.get('type') == 'way' and el.get('geometry')]
Q = 1e5


def key(p):
    return (round(p['lat'] * Q), round(p['lon'] * Q))


def dist(a, b):
    la1, lo1, la2, lo2 = a[0] / Q, a[1] / Q, b[0] / Q, b[1] / Q
    x = math.radians(lo2 - lo1) * math.cos(math.radians((la1 + la2) / 2))
    y = math.radians(la2 - la1)
    return 6371000 * math.hypot(x, y)


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    best, idx = 0, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        # khoảng cách điểm tới đoạn, xấp xỉ phẳng theo mét
        ax, ay = 0, 0
        bx = (b[1] - a[1]) * 1.11 * math.cos(math.radians(a[0] / Q)); by = (b[0] - a[0]) * 1.11
        px = (p[1] - a[1]) * 1.11 * math.cos(math.radians(a[0] / Q)); py = (p[0] - a[0]) * 1.11
        L = bx * bx + by * by
        t = 0 if L == 0 else max(0, min(1, (px * bx + py * by) / L))
        d = math.hypot(px - t * bx, py - t * by)
        if d > best:
            best, idx = d, i
    if best > eps:
        return rdp(pts[:idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [a, b]


# Đếm số lần mỗi điểm xuất hiện để tìm nút giao
seen = defaultdict(int)
for w in ways:
    ks = [key(p) for p in w['geometry']]
    for i, k in enumerate(ks):
        seen[k] += 2 if i in (0, len(ks) - 1) else 1

# Nối đầu kênh lơ lửng: kênh trên OSM thường dừng ở bờ sông lớn, còn sông lớn
# vẽ bằng đường giữa dòng, cách bờ tới cả km. Mỗi đầu kênh chưa chạm gì thì nối
# vào điểm gần nhất của một đường thủy khác trong phạm vi NOI_M mét.
NOI_M = 1000
CELL = 1000  # ô lưới 0,01 độ, khoảng 1,1 km
grid = defaultdict(list)
for wi, w in enumerate(ways):
    for p in w['geometry']:
        k = key(p)
        grid[(k[0] // CELL, k[1] // CELL)].append((k, wi))
noi = []
for wi, w in enumerate(ways):
    g = w['geometry']
    for k in (key(g[0]), key(g[-1])):
        if seen[k] != 2:
            continue
        best, bk = NOI_M, None
        cx, cy = k[0] // CELL, k[1] // CELL
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for k2, wj in grid[(cx + dx, cy + dy)]:
                    if wj == wi:
                        continue
                    d = dist(k, k2)
                    if d < best:
                        best, bk = d, k2
        if bk is not None:
            seen[bk] += 2
            noi.append((k, bk, best))

names, name_idx = [], {}
nodes, node_idx = [], {}
edges, geoms = [], []


def nid(k):
    if k not in node_idx:
        node_idx[k] = len(nodes)
        nodes.append(list(k))
    return node_idx[k]


def nm(tags):
    n = tags.get('name:vi') or tags.get('name') or ''
    if not n:
        n = 'sông không tên' if tags.get('waterway') == 'river' else 'kênh không tên'
    if n not in name_idx:
        name_idx[n] = len(names)
        names.append(n)
    return name_idx[n]


for w in ways:
    ks = []
    for p in w['geometry']:
        k = key(p)
        if not ks or ks[-1] != k:
            ks.append(k)
    if len(ks) < 2:
        continue
    ni = nm(w.get('tags', {}))
    start = 0
    for i in range(1, len(ks)):
        if seen[ks[i]] >= 2 or i == len(ks) - 1:
            seg = ks[start:i + 1]
            L = sum(dist(seg[j], seg[j + 1]) for j in range(len(seg) - 1))
            if L > 0:
                simp = rdp(seg, 25)
                flat = []
                pv = (0, 0)
                for la, lo in simp:
                    flat += [la - pv[0], lo - pv[1]]
                    pv = (la, lo)
                edges.append([nid(seg[0]), nid(seg[-1]), round(L), ni, len(geoms)])
                geoms.append(flat)
            start = i

ni = nm({'name': 'đoạn cá tự lội'})
for a, b, d in noi:
    if d > 0:
        edges.append([nid(a), nid(b), round(d), ni, len(geoms)])
        geoms.append([a[0], a[1], b[0] - a[0], b[1] - a[1]])

# Đo độ liền mạch
par = list(range(len(nodes)))
def f(x):
    while par[x] != x:
        par[x] = par[par[x]]; x = par[x]
    return x
for e in edges:
    par[f(e[0])] = f(e[1])
from collections import Counter
cc = Counter(f(i) for i in range(len(nodes)))
lon = cc.most_common(3)
print(f'{len(noi)} đoạn nối, {len(cc)} cụm, cụm lớn nhất {lon[0][1] / len(nodes):.0%} số nút, kế tiếp {[c for _, c in lon[1:]]}')

out = {'n': nodes, 'e': edges, 't': names, 'g': geoms}
json.dump(out, open('river.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
tong = sum(e[2] for e in edges) / 1000
print(f'{len(ways)} way, {len(nodes)} nút, {len(edges)} cạnh, {len(names)} tên, {tong:,.0f} km')
