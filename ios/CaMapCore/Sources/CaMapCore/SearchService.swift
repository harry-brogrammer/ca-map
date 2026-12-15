import Foundation

public enum SearchService {
    private static let osmTypeLabels: [String: String] = [
        "city": "Thành phố",
        "town": "Thị trấn",
        "village": "Làng",
        "hamlet": "Ấp",
        "suburb": "Khu vực",
        "river": "Đường thủy",
        "canal": "Kênh",
        "stream": "Rạch",
        "marketplace": "Chợ",
    ]

    public static func searchLocalPlaces(query: String, limit: Int = 5) -> [SearchSuggestion] {
        let key = Geo.stripDiacritics(query)
        guard !key.isEmpty else { return [] }

        var results: [SearchSuggestion] = []
        var seen = Set<String>()

        for lm in PlacesData.landmarks3D {
            let k = Geo.stripDiacritics(lm.name)
            if k.contains(key) && !seen.contains(k) {
                seen.insert(k)
                results.append(SearchSuggestion(
                    id: "lm-\(lm.id)",
                    name: lm.name,
                    subtitle: lm.sub,
                    lat: lm.lat,
                    lng: lm.lng,
                    kind: .landmark,
                    isOsm: false
                ))
            }
        }

        for place in PlacesData.allPlaces {
            let k = Geo.stripDiacritics(place.name)
            if k.contains(key) && !seen.contains(k) {
                seen.insert(k)
                results.append(SearchSuggestion(
                    id: place.id,
                    name: place.name,
                    subtitle: place.subtitle,
                    lat: place.lat,
                    lng: place.lng,
                    kind: place.kind,
                    isOsm: false
                ))
            }
            if results.count >= limit { break }
        }

        return Array(results.prefix(limit))
    }

    private struct PhotonResponse: Decodable {
        let features: [PhotonFeature]?
    }

    private struct PhotonFeature: Decodable {
        let geometry: PhotonGeometry?
        let properties: PhotonProperties?
    }

    private struct PhotonGeometry: Decodable {
        let coordinates: [Double]?
    }

    private struct PhotonProperties: Decodable {
        let name: String?
        let housenumber: String?
        let street: String?
        let osm_value: String?
        let district: String?
        let city: String?
        let county: String?
        let state: String?
    }

    public static func searchPhotonPlaces(
        query: String,
        existingNames: Set<String>
    ) async throws -> [SearchSuggestion] {
        var components = URLComponents(string: "https://photon.komoot.io/api/")
        components?.queryItems = [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "limit", value: "7"),
            URLQueryItem(name: "lang", value: "default"),
            URLQueryItem(name: "lat", value: "10.2"),
            URLQueryItem(name: "lon", value: "105.8"),
            URLQueryItem(name: "bbox", value: "104.4,8.4,107.3,11.4"),
        ]
        guard let url = components?.url else { return [] }

        let (data, response) = try await URLSession.shared.data(from: url)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            return []
        }

        let decoded = try JSONDecoder().decode(PhotonResponse.self, from: data)
        var seen = existingNames
        var out: [SearchSuggestion] = []

        for (i, f) in (decoded.features ?? []).enumerated() {
            guard let coords = f.geometry?.coordinates, coords.count >= 2,
                  let p = f.properties else { continue }
            let streetFallback = [p.housenumber, p.street].compactMap { $0 }.joined(separator: " ")
            let name = (p.name?.isEmpty == false ? p.name : nil) ?? (streetFallback.isEmpty ? nil : streetFallback)
            guard let name else { continue }

            let norm = Geo.stripDiacritics(name)
            if seen.contains(norm) { continue }
            seen.insert(norm)

            let rawParts: [String?] = [
                p.osm_value.flatMap { osmTypeLabels[$0] },
                (p.street != nil && p.name != nil) ? p.street : nil,
                p.district,
                p.city ?? p.county,
                p.state,
            ]
            var uniqueParts: [String] = []
            for part in rawParts.compactMap({ $0 }) where !part.isEmpty && part != name {
                if !uniqueParts.contains(part) {
                    uniqueParts.append(part)
                }
            }

            out.append(SearchSuggestion(
                id: "osm-\(i)-\(String(format: "%.4f", coords[0]))-\(String(format: "%.4f", coords[1]))",
                name: name,
                subtitle: uniqueParts.isEmpty ? "OpenStreetMap" : uniqueParts.joined(separator: ", "),
                lat: coords[1],
                lng: coords[0],
                kind: .osm,
                isOsm: true
            ))
        }
        return out
    }
}
