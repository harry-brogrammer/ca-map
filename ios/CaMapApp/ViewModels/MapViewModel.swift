import CoreLocation
import Foundation
import MapKit
import Observation
import SwiftUI
import CaMapCore

enum SheetMode: Equatable {
    case explore
    case place(SearchSuggestion)
    case directions
    case tet
}

enum MapStyleOption: String, CaseIterable, Identifiable {
    case standard = "Tiêu chuẩn"
    case imagery = "Vệ tinh"
    case hybrid = "Kết hợp"

    var id: String { rawValue }

    var mapStyle: MapStyle {
        switch self {
        case .standard:
            return .standard(elevation: .realistic)
        case .imagery:
            return .imagery(elevation: .realistic)
        case .hybrid:
            return .hybrid(elevation: .realistic)
        }
    }
}

@MainActor
@Observable
final class MapViewModel: NSObject {
    // Graph state
    private(set) var graph: RiverGraphIndex?
    private(set) var isLoadingGraph = true
    private(set) var graphError: String?

    // Map camera & layers
    var cameraPosition: MapCameraPosition = .region(
        MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: 10.35, longitude: 106.05),
            span: MKCoordinateSpan(latitudeDelta: 1.4, longitudeDelta: 1.4)
        )
    )
    var mapStyleOption: MapStyleOption = .standard
    var is3DPitch = false
    var showFloatingMarkets = true
    var showLandmarks = true
    var showSluices = true
    var showMajorRivers = true

    // Routing state
    var origin: RoutePoint?
    var destination: RoutePoint?
    var travelModeId: TravelModeId = .fish
    var floodSeason = false
    var highTide = false
    var chots: [ChotPin] = []
    var isPlacingChot = false

    private(set) var currentRoute: RouteResult?
    private(set) var thuyVuongMessage: String = PlacesData.defaultGreeting
    private(set) var tetRows: [TetRow] = []
    private(set) var daysUntilTet: Int = 0

    // Search
    var searchText = ""
    private(set) var searchSuggestions: [SearchSuggestion] = []
    private(set) var isSearching = false
    private var searchTask: Task<Void, Never>?

    // Sheet
    var sheetMode: SheetMode = .explore
    var sheetDetent: PresentationDetent = .height(130)

    // Turn-by-turn navigation simulation
    private(set) var navHud: NavHudState?
    private var navTask: Task<Void, Never>?

    // Location
    private let locationManager = CLLocationManager()
    private(set) var userLocation: CLLocationCoordinate2D?

    var currentTravelMode: TravelMode {
        PlacesData.travelMode(travelModeId)
    }

    override init() {
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func loadGraphIfNeeded() async {
        guard graph == nil else { return }
        isLoadingGraph = true
        graphError = nil

        guard let url = Bundle.main.url(forResource: "river", withExtension: "json") else {
            graphError = "Không tìm thấy dữ liệu sông ngòi river.json trong app bundle."
            isLoadingGraph = false
            return
        }

        do {
            let loaded = try await Task.detached(priority: .userInitiated) {
                try RiverGraphIndex.load(from: url)
            }.value
            self.graph = loaded
            self.isLoadingGraph = false
        } catch {
            self.graphError = "Lỗi đọc dữ liệu sông ngòi: \(error.localizedDescription)"
            self.isLoadingGraph = false
        }
    }

    // MARK: - Search

    func updateSearchQuery(_ query: String) {
        searchText = query
        searchTask?.cancel()
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            searchSuggestions = []
            isSearching = false
            return
        }

        let local = SearchService.searchLocalPlaces(query: trimmed, limit: 6)
        searchSuggestions = local
        isSearching = true

        searchTask = Task {
            try? await Task.sleep(nanoseconds: 280_000_000)
            guard !Task.isCancelled else { return }
            let existing = Set(local.map { Geo.stripDiacritics($0.name) })
            if let remote = try? await SearchService.searchPhotonPlaces(query: trimmed, existingNames: existing),
               !Task.isCancelled {
                self.searchSuggestions = local + remote
            }
            self.isSearching = false
        }
    }

    func selectSuggestion(_ item: SearchSuggestion) {
        searchText = ""
        searchSuggestions = []
        sheetMode = .place(item)
        sheetDetent = .medium
        flyTo(lat: item.lat, lng: item.lng, distance: 3500, pitch: is3DPitch ? 55 : 0)
    }

    // MARK: - Map interaction

    func handleMapTap(at coord: CLLocationCoordinate2D) {
        if isPlacingChot {
            chots.append(ChotPin(coord: LatLng(lat: coord.latitude, lng: coord.longitude)))
            isPlacingChot = false
            thuyVuongMessage = "Đã cắm chốt cần thủ. Đang tính lại đường né chốt..."
            recomputeRoute()
            return
        }

        let label = Geo.nearestPlaceLabel(LatLng(lat: coord.latitude, lng: coord.longitude))
        let pt = RoutePoint(lat: coord.latitude, lng: coord.longitude, name: label)

        if origin == nil {
            origin = pt
            thuyVuongMessage = "Đã chọn điểm đi: \(label). Chấm tiếp điểm đến trên sông nha."
            sheetMode = .directions
            sheetDetent = .height(130)
        } else if destination == nil {
            destination = pt
            sheetMode = .directions
            sheetDetent = .medium
            recomputeRoute()
        } else {
            let suggestion = SearchSuggestion(
                id: "pin-\(coord.latitude)-\(coord.longitude)",
                name: label,
                subtitle: String(format: "%.4f, %.4f", coord.latitude, coord.longitude),
                lat: coord.latitude,
                lng: coord.longitude,
                kind: .pin,
                isOsm: false
            )
            sheetMode = .place(suggestion)
            sheetDetent = .medium
        }
    }

    func setOrigin(from place: SearchSuggestion) {
        origin = RoutePoint(lat: place.lat, lng: place.lng, name: place.name)
        sheetMode = .directions
        sheetDetent = .medium
        if destination != nil { recomputeRoute() }
    }

    func setDestination(from place: SearchSuggestion) {
        if origin == nil {
            if let userLoc = userLocation {
                origin = RoutePoint(lat: userLoc.latitude, lng: userLoc.longitude, name: "Vị trí của bạn")
            } else {
                let hcm = PlacesData.cities[0]
                origin = RoutePoint(lat: hcm.lat, lng: hcm.lng, name: hcm.name)
            }
        }
        destination = RoutePoint(lat: place.lat, lng: place.lng, name: place.name)
        sheetMode = .directions
        sheetDetent = .medium
        recomputeRoute()
    }

    func swapEndpoints() {
        let tmp = origin
        origin = destination
        destination = tmp
        recomputeRoute()
    }

    func clearRoute() {
        stopNavigation()
        origin = nil
        destination = nil
        currentRoute = nil
        thuyVuongMessage = PlacesData.defaultGreeting
        sheetMode = .explore
        sheetDetent = .height(130)
    }

    func clearChots() {
        chots.removeAll()
        if currentRoute != nil {
            recomputeRoute()
        }
    }

    func toggleFloodSeason() {
        floodSeason.toggle()
        if origin != nil && destination != nil { recomputeRoute() }
    }

    func toggleHighTide() {
        highTide.toggle()
        if origin != nil && destination != nil { recomputeRoute() }
    }

    func selectTravelMode(_ mode: TravelModeId) {
        travelModeId = mode
        if mode == .motorbike {
            thuyVuongMessage = "Xe máy không bơi được đâu bạn ơi. Chọn Cá bơi, Xuồng hoặc Ghe máy nha."
        } else if sheetMode == .tet {
            openTetSchedule()
        } else if currentRoute != nil {
            recomputeRoute()
        }
    }

    func recomputeRoute() {
        stopNavigation()
        guard let graph, let from = origin, let to = destination else { return }

        if travelModeId == .motorbike {
            currentRoute = nil
            thuyVuongMessage = "Xe máy chạy dưới sông là thành tàu ngầm. Chọn Cá bơi, Xuồng hoặc Ghe máy giùm ta."
            return
        }

        let options = RouteOptions(
            floodSeason: floodSeason,
            highTide: highTide,
            chots: chots.map(\.coord)
        )
        let outcome = RiverRouter.computeRiverRoute(
            graph: graph,
            from: from.coord,
            to: to.coord,
            options: options
        )

        switch outcome {
        case .success(let route, let message):
            currentRoute = route
            thuyVuongMessage = message
            fitCameraToRoute(route)
        case .failure(_, let message, _):
            currentRoute = nil
            thuyVuongMessage = message
        }
    }

    // MARK: - Tet 2027 Schedule

    func openTetSchedule() {
        guard let graph else { return }
        let start = origin ?? RoutePoint(lat: PlacesData.cities[0].lat, lng: PlacesData.cities[0].lng, name: PlacesData.cities[0].name)
        let speed = currentTravelMode.speedMph > 0 ? currentTravelMode.speedMph : 2000
        let options = RouteOptions(
            floodSeason: floodSeason,
            highTide: highTide,
            chots: chots.map(\.coord)
        )
        let outcome = RiverRouter.computeTetSchedule(graph: graph, origin: start, speedMph: speed, options: options)
        switch outcome {
        case .success(let rows, let days):
            tetRows = rows
            daysUntilTet = days
            sheetMode = .tet
            sheetDetent = .large
        case .failure(let msg):
            thuyVuongMessage = msg
        }
    }

    func routeToTetCity(_ row: TetRow) {
        if origin == nil {
            let hcm = PlacesData.cities[0]
            origin = RoutePoint(lat: hcm.lat, lng: hcm.lng, name: hcm.name)
        }
        destination = RoutePoint(lat: row.lat, lng: row.lng, name: row.name)
        sheetMode = .directions
        sheetDetent = .medium
        recomputeRoute()
    }

    // MARK: - Navigation simulation

    func startNavigation() {
        guard let route = currentRoute, !route.points.isEmpty else { return }
        stopNavigation()

        let speedMph = max(2000, currentTravelMode.speedMph)
        let totalMeters = route.cumulativeMeters.last ?? route.distanceMeters
        let simMultiplier = 60.0 // Tua nhanh 60x để xem dẫn đường trực quan

        sheetDetent = .height(110)

        navTask = Task {
            var traveled = 0.0
            let tickSeconds = 0.1
            let stepMeters = (speedMph / 3600.0) * tickSeconds * simMultiplier

            while !Task.isCancelled && traveled < totalMeters {
                let idx = findPointIndex(cumulative: route.cumulativeMeters, distance: traveled)
                let pos = route.points[min(idx, route.points.count - 1)]
                let nextIdx = min(idx + 1, route.points.count - 1)
                let heading = idx < nextIdx ? Geo.compassHeading(from: pos, to: route.points[nextIdx]) : 0

                let nextStep = route.steps.first { $0.cumulativeMeters > traveled } ?? route.steps.last
                let distToNext = max(0, (nextStep?.cumulativeMeters ?? totalMeters) - traveled)
                let remaining = max(0, totalMeters - traveled)

                var hazard: NavHazard? = nil
                for chot in chots {
                    let d = Geo.distLngLat(pos, LngLat(lng: chot.coord.lng, lat: chot.coord.lat))
                    if d < 600 {
                        hazard = NavHazard(kind: .chot, distanceMeters: d)
                        break
                    }
                }

                self.navHud = NavHudState(
                    active: true,
                    nextIcon: nextStep?.icon ?? .arrive,
                    nextDistanceMeters: distToNext,
                    nextStreet: nextStep?.name ?? (destination?.name ?? "Đích đến"),
                    remainingMeters: remaining,
                    remainingHours: remaining / speedMph,
                    speedKmh: speedMph / 1000.0,
                    currentPosition: pos,
                    heading: heading,
                    hazard: hazard
                )

                withAnimation(.linear(duration: tickSeconds)) {
                    self.cameraPosition = .camera(
                        MapCamera(
                            centerCoordinate: CLLocationCoordinate2D(latitude: pos.lat, longitude: pos.lng),
                            distance: 1400,
                            heading: heading,
                            pitch: 55
                        )
                    )
                }

                try? await Task.sleep(nanoseconds: UInt64(tickSeconds * 1_000_000_000))
                traveled += stepMeters
            }

            if !Task.isCancelled {
                self.thuyVuongMessage = "Đã tới \(destination?.name ?? "nơi"). Chuyến đi thuận buồm xuôi gió!"
                self.stopNavigation()
            }
        }
    }

    func stopNavigation() {
        navTask?.cancel()
        navTask = nil
        navHud = nil
    }

    private func findPointIndex(cumulative: [Double], distance: Double) -> Int {
        var lo = 0
        var hi = cumulative.count - 1
        while lo < hi {
            let mid = (lo + hi) / 2
            if cumulative[mid] < distance {
                lo = mid + 1
            } else {
                hi = mid
            }
        }
        return lo
    }

    // MARK: - Camera helpers

    func flyTo(lat: Double, lng: Double, distance: Double = 4000, heading: Double = 0, pitch: Double = 0) {
        withAnimation(.easeInOut(duration: 0.7)) {
            cameraPosition = .camera(
                MapCamera(
                    centerCoordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng),
                    distance: distance,
                    heading: heading,
                    pitch: pitch
                )
            )
        }
    }

    func flyToLandmark(_ lm: Landmark3D) {
        is3DPitch = true
        flyTo(lat: lm.lat, lng: lm.lng, distance: 1200, heading: lm.viewBearing, pitch: 60)
        sheetMode = .place(SearchSuggestion(
            id: "lm-\(lm.id)",
            name: lm.name,
            subtitle: lm.sub,
            lat: lm.lat,
            lng: lm.lng,
            kind: .landmark,
            isOsm: false
        ))
        sheetDetent = .medium
    }

    func toggle3DPitch() {
        is3DPitch.toggle()
        let center = origin?.coord ?? LatLng(lat: 10.776, lng: 106.700)
        flyTo(lat: center.lat, lng: center.lng, distance: is3DPitch ? 2500 : 12_000, pitch: is3DPitch ? 60 : 0)
    }

    func locateUser() {
        locationManager.requestWhenInUseAuthorization()
        locationManager.requestLocation()
        if let loc = userLocation {
            flyTo(lat: loc.latitude, lng: loc.longitude, distance: 3000)
        }
    }

    private func fitCameraToRoute(_ route: RouteResult) {
        guard !route.points.isEmpty else { return }
        var minLat = Double.infinity, maxLat = -Double.infinity
        var minLng = Double.infinity, maxLng = -Double.infinity
        for p in route.points {
            if p.lat < minLat { minLat = p.lat }
            if p.lat > maxLat { maxLat = p.lat }
            if p.lng < minLng { minLng = p.lng }
            if p.lng > maxLng { maxLng = p.lng }
        }
        let center = CLLocationCoordinate2D(latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2)
        let span = MKCoordinateSpan(
            latitudeDelta: max(0.02, (maxLat - minLat) * 1.45),
            longitudeDelta: max(0.02, (maxLng - minLng) * 1.45)
        )
        withAnimation(.easeInOut(duration: 0.7)) {
            cameraPosition = .region(MKCoordinateRegion(center: center, span: span))
        }
    }
}

extension MapViewModel: CLLocationManagerDelegate {
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last?.coordinate else { return }
        Task { @MainActor in
            self.userLocation = loc
            self.flyTo(lat: loc.latitude, lng: loc.longitude, distance: 3000)
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Ignore silently if permission denied or unavailable
    }
}
