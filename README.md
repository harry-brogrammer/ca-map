# caMap

Bản đồ chỉ đi đường sông. Miền Tây và TP.HCM. Chấm điểm đi, điểm đến, con cá bơi chỉ đường, Thủy Vương đọc lộ trình.

- `index.html`: trang tĩnh, Leaflet + bản đồ nền vector OpenFreeMap (MapLibre), tìm đường bằng Dijkstra trên đồ thị sông kênh. Giao diện kiểu app bản đồ: ô tìm điểm đi/đến, 4 chế độ di chuyển, chỉ rẽ trái/phải, chợ nổi, mùa nước nổi.
- Tìm điểm: địa danh có sẵn (thành phố, chợ nổi) trước, rồi địa chỉ thật từ Photon (photon.komoot.io, dữ liệu OSM) trong khung miền Tây và TP.HCM.
- Báo chốt: người dùng chấm chỗ có cần thủ; tuyến tránh các khúc sông trong 250 m quanh chốt (cạnh gần chốt bị tính xa gấp 30 lần cộng 20 km), chốt nằm trong link chia sẻ (`chot=lat,lng_lat,lng`).
- Về quê ăn Tết: một lần Dijkstra từ điểm đi (mặc định TP.HCM) tới các thành phố, tính ngày phải xuất phát để kịp mùng 1 Tết (6/2/2027) theo chế độ đang chọn.
- `og.png`: ảnh xem trước khi chia sẻ link.
- `river.json`: đồ thị sông kênh (waterway=river|canal, bbox 8.4–11.3 N, 104.4–107.2 E), dựng bằng `build_graph.py` từ dữ liệu Overpass (`out tags geom`).

```
python3 build_graph.py rivers.json
python3 -m http.server 8732
```

Dữ liệu sông kênh © OpenStreetMap contributors, ODbL. Không dùng để đi lại thật.
