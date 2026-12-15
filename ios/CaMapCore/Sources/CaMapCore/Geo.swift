import Foundation

public enum Geo {
    public static func stripDiacritics(_ input: String) -> String {
        let folded = input
            .replacingOccurrences(of: "đ", with: "d")
            .replacingOccurrences(of: "Đ", with: "D")
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "vi_VN"))
        let components = folded.split { $0.isWhitespace }
        return components.joined(separator: " ")
    }

    public static func formatDistance(_ meters: Double) -> String {
        if meters >= 1000 {
            let km = meters / 1000.0
            let formatter = NumberFormatter()
            formatter.locale = Locale(identifier: "vi_VN")
            formatter.numberStyle = .decimal
            formatter.maximumFractionDigits = meters < 10_000 ? 1 : 0
            let text = formatter.string(from: NSNumber(value: km)) ?? String(format: "%.1f", km)
            return "\(text) km"
        }
        return "\(Int(meters.rounded())) m"
    }

    public static func formatDuration(_ hours: Double) -> String {
        if hours < 1 {
            return "\(max(1, Int((hours * 60).rounded()))) phút"
        }
        if hours < 48 {
            let wholeHours = Int(floor(hours))
            let mins = Int(((hours - Double(wholeHours)) * 60).rounded())
            return mins > 0 ? "\(wholeHours) giờ \(mins) phút" : "\(wholeHours) giờ"
        }
        return "\(Int((hours / 24).rounded())) ngày"
    }

    public static func distLngLat(_ a: LngLat, _ b: LngLat) -> Double {
        let lat1 = a.lat * .pi / 180.0
        let lat2 = b.lat * .pi / 180.0
        let x = ((b.lng - a.lng) * .pi / 180.0) * cos((lat1 + lat2) * 0.5)
        let y = lat2 - lat1
        return 6_371_000.0 * hypot(x, y)
    }

    /// Compass heading in degrees clockwise from North
    public static func compassHeading(from: LngLat, to: LngLat) -> Double {
        let k = cos(from.lat * .pi / 180.0)
        return atan2((to.lng - from.lng) * k, to.lat - from.lat) * 180.0 / .pi
    }

    public static func turnAngleAt(pts: [LngLat], index: Int) -> Double {
        guard index > 0, index < pts.count - 1 else { return 0 }
        let before = pts[max(0, index - 4)]
        let current = pts[index]
        let after = pts[min(pts.count - 1, index + 4)]
        let delta = compassHeading(from: current, to: after) - compassHeading(from: before, to: current)
        let mod = (delta + 540.0).truncatingRemainder(dividingBy: 360.0)
        let positiveMod = mod < 0 ? mod + 360.0 : mod
        return positiveMod - 180.0
    }

    public static func decodeDeltaGeometry(_ flat: [Int]) -> [LngLat] {
        var pts: [LngLat] = []
        pts.reserveCapacity(flat.count / 2)
        var latInt = 0
        var lngInt = 0
        var i = 0
        while i + 1 < flat.count {
            latInt += flat[i]
            lngInt += flat[i + 1]
            pts.append(LngLat(lng: Double(lngInt) / PlacesData.coordScale, lat: Double(latInt) / PlacesData.coordScale))
            i += 2
        }
        return pts
    }

    public static func nearestPlaceLabel(_ point: LatLng) -> String {
        var bestName: String?
        var bestDist = Double.infinity
        let target = LngLat(lng: point.lng, lat: point.lat)
        for place in PlacesData.allPlaces {
            let d = distLngLat(target, LngLat(lng: place.lng, lat: place.lat))
            if d < bestDist {
                bestDist = d
                bestName = place.name
            }
        }
        guard let bestName else { return "Điểm đã chấm" }
        if bestDist < 1500 { return bestName }
        if bestDist < 15_000 {
            return "Gần \(bestName.replacingOccurrences(of: "Chợ nổi", with: "chợ nổi"))"
        }
        return "Điểm đã chấm"
    }

    public struct SegmentProjection: Sendable {
        public let d: Double
        public let t: Double
        public let pt: LngLat
    }

    public static func projectOnSegment(c: LatLng, p: LngLat, q: LngLat) -> SegmentProjection {
        let kx = 111_320.0 * cos(c.lat * .pi / 180.0)
        let ky = 110_540.0
        let ax = (p.lng - c.lng) * kx
        let ay = (p.lat - c.lat) * ky
        let bx = (q.lng - c.lng) * kx
        let by = (q.lat - c.lat) * ky
        let dx = bx - ax
        let dy = by - ay
        let lenSq = dx * dx + dy * dy
        let rawT = lenSq > 0 ? -(ax * dx + ay * dy) / lenSq : 0
        let t = max(0.0, min(1.0, rawT))
        return SegmentProjection(
            d: hypot(ax + t * dx, ay + t * dy),
            t: t,
            pt: LngLat(lng: p.lng + (q.lng - p.lng) * t, lat: p.lat + (q.lat - p.lat) * t)
        )
    }
}
