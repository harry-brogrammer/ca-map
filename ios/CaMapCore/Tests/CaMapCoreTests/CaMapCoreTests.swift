import XCTest
@testable import CaMapCore

final class CaMapCoreTests: XCTestCase {
    func testStripDiacriticsAndFormat() {
        XCTAssertEqual(Geo.stripDiacritics("Chợ nổi Cái Răng"), "cho noi cai rang")
        XCTAssertEqual(Geo.stripDiacritics("Đồng Tháp"), "dong thap")
        XCTAssertEqual(Geo.formatDistance(450), "450 m")
        XCTAssertEqual(Geo.formatDuration(0.5), "30 phút")
        XCTAssertEqual(Geo.formatDuration(2.5), "2 giờ 30 phút")
        XCTAssertEqual(Geo.formatDuration(72), "3 ngày")
    }

    func testLocalSearch() {
        let results = SearchService.searchLocalPlaces(query: "cai rang")
        XCTAssertFalse(results.isEmpty)
        XCTAssertTrue(results.contains { $0.name.contains("Cái Răng") })
    }

    func testRealRiverGraphRouting() throws {
        let riverURL = URL(fileURLWithPath: "/Users/cd/Desktop/pets/ca-map/public/river.json")
        guard FileManager.default.fileExists(atPath: riverURL.path) else {
            throw XCTSkip("river.json not found at \(riverURL.path)")
        }

        let graph = try RiverGraphIndex.load(from: riverURL)
        XCTAssertGreaterThan(graph.raw.n.count, 1000)
        XCTAssertGreaterThan(graph.totalWaterwayMeters, 1_000_000)

        let hcm = PlacesData.cities[0]
        let canTho = PlacesData.cities[1]

        let outcome = RiverRouter.computeRiverRoute(
            graph: graph,
            from: hcm.coord,
            to: canTho.coord
        )

        switch outcome {
        case .success(let route, let message):
            XCTAssertGreaterThan(route.distanceMeters, 100_000)
            XCTAssertGreaterThan(route.points.count, 10)
            XCTAssertFalse(route.steps.isEmpty)
            XCTAssertFalse(message.isEmpty)
        case .failure(_, let msg, _):
            XCTFail("Expected route from HCM to Can Tho, got failure: \(msg)")
        }

        let tet = RiverRouter.computeTetSchedule(
            graph: graph,
            origin: RoutePoint(lat: hcm.lat, lng: hcm.lng, name: hcm.name),
            speedMph: 2000
        )
        switch tet {
        case .success(let rows, _):
            XCTAssertGreaterThan(rows.count, 10)
        case .failure(let msg):
            XCTFail("Expected Tet schedule, got failure: \(msg)")
        }
    }
}
