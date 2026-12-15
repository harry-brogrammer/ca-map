import Foundation

public enum PlacesData {
    public static let selfSwimLabel = "đoạn cá tự lội"
    public static let coordScale: Double = 1e5

    public static let defaultGreeting =
        "Chọn điểm đi và điểm đến trên sông, hoặc tìm địa danh. Đường thủy thôi nha, đường bộ ta không rành."

    public static let chotRadiusMeters: Double = 250
    public static let sluiceRadiusMeters: Double = 60

    public static var tetMung1: Date {
        var comps = DateComponents()
        comps.year = 2027
        comps.month = 2
        comps.day = 6
        comps.hour = 0
        comps.minute = 0
        comps.second = 0
        comps.timeZone = TimeZone(identifier: "Asia/Ho_Chi_Minh")
        return Calendar(identifier: .gregorian).date(from: comps) ?? Date(timeIntervalSince1970: 1_801_846_800)
    }

    public static let cities: [PlaceItem] = [
        PlaceItem(id: "city-hcm", name: "TP.HCM", subtitle: "Thành phố trực thuộc Trung ương", kind: .city, lat: 10.776, lng: 106.700),
        PlaceItem(id: "city-ct", name: "Cần Thơ", subtitle: "Thành phố · Tây Đô", kind: .city, lat: 10.034, lng: 105.788),
        PlaceItem(id: "city-mt", name: "Mỹ Tho", subtitle: "Tiền Giang · Sông Tiền", kind: .city, lat: 10.360, lng: 106.365),
        PlaceItem(id: "city-lx", name: "Long Xuyên", subtitle: "An Giang · Sông Hậu", kind: .city, lat: 10.386, lng: 105.435),
        PlaceItem(id: "city-cd", name: "Châu Đốc", subtitle: "An Giang · Ngã ba sông", kind: .city, lat: 10.705, lng: 105.117),
        PlaceItem(id: "city-cm", name: "Cà Mau", subtitle: "Cà Mau · Đất Mũi", kind: .city, lat: 9.177, lng: 105.150),
        PlaceItem(id: "city-rg", name: "Rạch Giá", subtitle: "Kiên Giang · Ven biển Tây", kind: .city, lat: 10.012, lng: 105.081),
        PlaceItem(id: "city-vl", name: "Vĩnh Long", subtitle: "Vĩnh Long · Cổ Chiên", kind: .city, lat: 10.254, lng: 105.972),
        PlaceItem(id: "city-bt", name: "Bến Tre", subtitle: "Bến Tre · Xứ Dừa", kind: .city, lat: 10.243, lng: 106.376),
        PlaceItem(id: "city-tv", name: "Trà Vinh", subtitle: "Trà Vinh · Sông Cổ Chiên", kind: .city, lat: 9.935, lng: 106.345),
        PlaceItem(id: "city-st", name: "Sóc Trăng", subtitle: "Sóc Trăng · Kênh Maspéro", kind: .city, lat: 9.603, lng: 105.980),
        PlaceItem(id: "city-bl", name: "Bạc Liêu", subtitle: "Bạc Liêu · Kênh Xáng", kind: .city, lat: 9.285, lng: 105.724),
        PlaceItem(id: "city-sd", name: "Sa Đéc", subtitle: "Đồng Tháp · Làng hoa", kind: .city, lat: 10.292, lng: 105.758),
        PlaceItem(id: "city-ta", name: "Tân An", subtitle: "Long An · Sông Vàm Cỏ Tây", kind: .city, lat: 10.535, lng: 106.413),
        PlaceItem(id: "city-vt", name: "Vị Thanh", subtitle: "Hậu Giang · Kênh Xà No", kind: .city, lat: 9.784, lng: 105.470),
        PlaceItem(id: "city-ht", name: "Hà Tiên", subtitle: "Kiên Giang · Cửa biển", kind: .city, lat: 10.384, lng: 104.488),
        PlaceItem(id: "city-cl", name: "Cao Lãnh", subtitle: "Đồng Tháp · Sông Tiền", kind: .city, lat: 10.460, lng: 105.633),
        PlaceItem(id: "city-hn", name: "Hồng Ngự", subtitle: "Đồng Tháp · Đầu nguồn", kind: .city, lat: 10.807, lng: 105.342),
    ]

    public static let floatingMarkets: [PlaceItem] = [
        PlaceItem(id: "fm-cr", name: "Chợ nổi Cái Răng", subtitle: "Chợ nổi · Cần Thơ", kind: .floatingMarket, lat: 10.0045, lng: 105.7480),
        PlaceItem(id: "fm-pd", name: "Chợ nổi Phong Điền", subtitle: "Chợ nổi · Cần Thơ", kind: .floatingMarket, lat: 9.9985, lng: 105.6670),
        PlaceItem(id: "fm-cb", name: "Chợ nổi Cái Bè", subtitle: "Chợ nổi · Tiền Giang", kind: .floatingMarket, lat: 10.3360, lng: 106.0310),
        PlaceItem(id: "fm-n7", name: "Chợ nổi Ngã Bảy", subtitle: "Chợ nổi · Hậu Giang", kind: .floatingMarket, lat: 9.8150, lng: 105.8200),
        PlaceItem(id: "fm-n5", name: "Chợ nổi Ngã Năm", subtitle: "Chợ nổi · Sóc Trăng", kind: .floatingMarket, lat: 9.5640, lng: 105.5950),
        PlaceItem(id: "fm-lx", name: "Chợ nổi Long Xuyên", subtitle: "Chợ nổi · An Giang", kind: .floatingMarket, lat: 10.3800, lng: 105.4450),
    ]

    public static let allPlaces: [PlaceItem] = cities + floatingMarkets

    public static let travelModes: [TravelMode] = [
        TravelMode(id: .fish, emoji: "🐟", label: "Cá bơi", speedMph: 2000),
        TravelMode(id: .boat, emoji: "🛶", label: "Xuồng", speedMph: 5000),
        TravelMode(id: .motorboat, emoji: "🚤", label: "Ghe máy", speedMph: 15000),
        TravelMode(id: .motorbike, emoji: "🛵", label: "Xe máy", speedMph: 0),
    ]

    public static func travelMode(_ id: TravelModeId) -> TravelMode {
        travelModes.first { $0.id == id } ?? travelModes[0]
    }

    public static let landmarks3D: [Landmark3D] = [
        Landmark3D(id: "lm81", type: .landmark81, name: "Landmark 81", sub: "Ven sông Sài Gòn · 461m", lat: 10.79477, lng: 106.72191, viewZoom: 15.6, viewBearing: -35),
        Landmark3D(id: "bitexco", type: .bitexco, name: "Tháp Bitexco", sub: "Bến Bạch Đằng · Quận 1", lat: 10.77167, lng: 106.70444, viewZoom: 15.8, viewBearing: 28),
        Landmark3D(id: "bason", type: .caubason, name: "Cầu Ba Son", sub: "Cầu dây văng sông Sài Gòn · 1.020m", lat: 10.78079, lng: 106.70878, viewZoom: 15.4, viewBearing: -25),
        Landmark3D(id: "cantho", type: .caucantho, name: "Cầu Cần Thơ", sub: "Vượt sông Hậu · 2.750m", lat: 10.03287, lng: 105.81021, viewZoom: 14.3, viewBearing: 35),
        Landmark3D(id: "mythuan", type: .caumythuan, name: "Cầu Mỹ Thuận", sub: "Vượt sông Tiền · 1.535m", lat: 10.27765, lng: 105.90993, viewZoom: 14.6, viewBearing: -25),
        Landmark3D(id: "cairang", type: .chonoi, name: "Chợ nổi Cái Răng", sub: "Cụm ghe bầu 3D · Cần Thơ", lat: 10.0045, lng: 105.7480, viewZoom: 16.0, viewBearing: 15),
    ]

    public static let sluiceGates: [SluiceGate] = [
        SluiceGate(id: "ben-nghe", name: "Bến Nghé", pts: [LatLng(lat: 10.76779, lng: 106.70340)]),
        SluiceGate(id: "tan-thuan", name: "Tân Thuận", pts: [LatLng(lat: 10.75654, lng: 106.72119)]),
        SluiceGate(id: "phu-xuan", name: "Phú Xuân", pts: [LatLng(lat: 10.70337, lng: 106.74070)]),
        SluiceGate(id: "muong-chuoi", name: "Mương Chuối", pts: [LatLng(lat: 10.66800, lng: 106.72891)]),
        SluiceGate(id: "cay-kho", name: "Cây Khô", pts: [
            LatLng(lat: 10.67343, lng: 106.67979),
            LatLng(lat: 10.67268, lng: 106.68098),
        ]),
        SluiceGate(id: "phu-dinh", name: "Phú Định", pts: [LatLng(lat: 10.71096, lng: 106.62173)]),
    ]

    public static let sovereigntyLabels: [SovereigntyLabel] = [
        SovereigntyLabel(name: "Quần đảo Hoàng Sa\n(Việt Nam)", lat: 16.35, lng: 112.05, isMajor: true),
        SovereigntyLabel(name: "Quần đảo Trường Sa\n(Việt Nam)", lat: 9.9, lng: 113.6, isMajor: true),
        SovereigntyLabel(name: "Đảo Phú Lâm", lat: 16.834, lng: 112.335, isMajor: false),
        SovereigntyLabel(name: "Đảo Hoàng Sa", lat: 16.533, lng: 111.607, isMajor: false),
        SovereigntyLabel(name: "Đảo Trường Sa Lớn", lat: 8.646, lng: 111.920, isMajor: false),
        SovereigntyLabel(name: "Đảo Song Tử Tây", lat: 11.430, lng: 114.333, isMajor: false),
        SovereigntyLabel(name: "Đảo Thị Tứ", lat: 11.054, lng: 114.284, isMajor: false),
        SovereigntyLabel(name: "Đảo Ba Bình", lat: 10.377, lng: 114.365, isMajor: false),
        SovereigntyLabel(name: "Đảo Nam Yết", lat: 10.180, lng: 114.362, isMajor: false),
        SovereigntyLabel(name: "Đảo Sinh Tồn", lat: 9.885, lng: 114.329, isMajor: false),
    ]
}
