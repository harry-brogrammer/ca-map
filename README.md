# caMap

Bản đồ chỉ đi đường sông. Miền Tây và TP.HCM. Chấm điểm đi, điểm đến, con cá bơi chỉ đường, Thủy Vương đọc lộ trình.

- `index.html`: trang tĩnh, Leaflet + bản đồ nền vector OpenFreeMap (MapLibre), tìm đường bằng Dijkstra trên đồ thị sông kênh. Giao diện kiểu app bản đồ: ô tìm điểm đi/đến, 4 chế độ di chuyển, chỉ rẽ trái/phải, chợ nổi, mùa nước nổi.
- `og.png`: ảnh xem trước khi chia sẻ link.
- `river.json`: đồ thị sông kênh (waterway=river|canal, bbox 8.4–11.3 N, 104.4–107.2 E), dựng bằng `build_graph.py` từ dữ liệu Overpass (`out tags geom`).

```
python3 build_graph.py rivers.json
python3 -m http.server 8732
```

Dữ liệu sông kênh © OpenStreetMap contributors, ODbL. Không dùng để đi lại thật.
