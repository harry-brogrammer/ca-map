import Foundation

public enum RouteFailureReason: Sendable {
    case tooFar
    case disconnected
    case sluiceBlocked
}

public enum RouteComputeOutcome: Sendable {
    case success(route: RouteResult, message: String)
    case failure(reason: RouteFailureReason, message: String, blockedSluices: [Int] = [])
}

public enum TetScheduleOutcome: Sendable {
    case success(rows: [TetRow], daysUntilTet: Int)
    case failure(message: String)
}

public struct RouteOptions: Sendable {
    public let floodSeason: Bool
    public let highTide: Bool
    public let chots: [LatLng]

    public init(floodSeason: Bool = false, highTide: Bool = false, chots: [LatLng] = []) {
        self.floodSeason = floodSeason
        self.highTide = highTide
        self.chots = chots
    }
}

public enum RiverRouter {
    private struct PathSegment {
        let ei: Int
        let fromNode: Int
        let toNode: Int
        let customPts: [LngLat]?
        let customLen: Double?
    }

    private struct RawPath {
        let distanceMeters: Double
        let cost: Double?
        let segments: [PathSegment]
    }

    private struct HeapItem {
        let cost: Double
        let node: Int
    }

    public static func runDijkstra(
        graph: RiverGraphIndex,
        seeds: [(cost: Double, node: Int)],
        targetNode: Int,
        penalizedEdges: Set<Int>?,
        blockedEdges: Set<Int>?
    ) -> (dist: [Double], prev: [Int]) {
        let n = graph.raw.n.count
        var dist = Array(repeating: Double.infinity, count: n)
        var prev = Array(repeating: -1, count: n)
        var heap: [HeapItem] = []
        heap.reserveCapacity(1024)

        func push(_ item: HeapItem) {
            heap.append(item)
            var i = heap.count - 1
            while i > 0 {
                let p = (i - 1) >> 1
                if heap[p].cost <= heap[i].cost { break }
                heap.swapAt(p, i)
                i = p
            }
        }

        func pop() -> HeapItem {
            let top = heap[0]
            let last = heap.removeLast()
            if !heap.isEmpty {
                heap[0] = last
                var i = 0
                while true {
                    let l = 2 * i + 1
                    let r = l + 1
                    var m = i
                    if l < heap.count && heap[l].cost < heap[m].cost { m = l }
                    if r < heap.count && heap[r].cost < heap[m].cost { m = r }
                    if m == i { break }
                    heap.swapAt(m, i)
                    i = m
                }
            }
            return top
        }

        for (d0, u0) in seeds {
            if u0 >= 0 && u0 < n && d0 < dist[u0] {
                dist[u0] = d0
                push(HeapItem(cost: d0, node: u0))
            }
        }

        while !heap.isEmpty {
            let top = pop()
            let d = top.cost
            let u = top.node
            if d > dist[u] { continue }
            if u == targetNode { break }
            let neighbors = graph.adj[u]
            for ei in neighbors {
                if let blocked = blockedEdges, blocked.contains(ei) { continue }
                let e = graph.raw.e[ei]
                let v = e[0] == u ? e[1] : e[0]
                var w = Double(e[2])
                if let pen = penalizedEdges, pen.contains(ei) {
                    w = w * 30.0 + 20_000.0
                } else if e[3] < graph.raw.t.count && graph.raw.t[e[3]] == PlacesData.selfSwimLabel {
                    w = w * 4.0 + 1200.0
                }
                let nd = d + w
                if nd < dist[v] {
                    dist[v] = nd
                    prev[v] = ei
                    push(HeapItem(cost: nd, node: v))
                }
            }
        }

        return (dist, prev)
    }

    private static func findSnappedPath(
        graph: RiverGraphIndex,
        sA: EdgeSnap,
        sB: EdgeSnap,
        penalizedEdges: Set<Int>?,
        blockedEdges: Set<Int>?
    ) -> RawPath? {
        var bestDirect: RawPath? = nil
        let aBlocked = blockedEdges?.contains(sA.ei) ?? false
        let aPen = penalizedEdges?.contains(sA.ei) ?? false

        if sA.ei == sB.ei && !aBlocked {
            let len = max(1.0, abs(sB.distFrom0 - sA.distFrom0).rounded())
            let cost = aPen ? len * 30.0 + 20_000.0 : len
            let pts = graph.sliceEdge(sA.ei, from: EdgeSliceEnd(from: sA), to: EdgeSliceEnd(from: sB))
            bestDirect = RawPath(
                distanceMeters: len,
                cost: cost,
                segments: [PathSegment(ei: sA.ei, fromNode: sA.n0, toNode: sA.n1, customPts: pts, customLen: len)]
            )
            if !aPen { return bestDirect }
        }

        let costA0 = aPen ? sA.distFrom0 * 30.0 + 20_000.0 : sA.distFrom0
        let costA1 = aPen ? sA.distFrom1 * 30.0 + 20_000.0 : sA.distFrom1

        let seeds: [(Double, Int)] = aBlocked
            ? [(sA.distFrom0 <= sA.distFrom1 ? sA.distFrom0 : sA.distFrom1, sA.distFrom0 <= sA.distFrom1 ? sA.n0 : sA.n1)]
            : [(costA0, sA.n0), (costA1, sA.n1)]

        let (dist, prev) = runDijkstra(
            graph: graph,
            seeds: seeds,
            targetNode: -1,
            penalizedEdges: penalizedEdges,
            blockedEdges: blockedEdges
        )

        let endBlocked = blockedEdges?.contains(sB.ei) ?? false
        let endPen = penalizedEdges?.contains(sB.ei) ?? false
        let costB0 = endPen ? sB.distFrom0 * 30.0 + 20_000.0 : sB.distFrom0
        let costB1 = endPen ? sB.distFrom1 * 30.0 + 20_000.0 : sB.distFrom1

        let c0 = (!endBlocked || sB.distFrom0 <= sB.distFrom1) ? dist[sB.n0] + costB0 : Double.infinity
        let c1 = (!endBlocked || sB.distFrom1 < sB.distFrom0) ? dist[sB.n1] + costB1 : Double.infinity
        let bestCost = min(c0, c1)
        if !bestCost.isFinite { return bestDirect }
        if let direct = bestDirect, (direct.cost ?? Double.infinity) <= bestCost { return direct }

        let exitIdx = c0 <= c1 ? 0 : 1
        let exitNode = exitIdx == 0 ? sB.n0 : sB.n1
        let exitLen = (exitIdx == 0 ? sB.distFrom0 : sB.distFrom1).rounded()

        var mid: [PathSegment] = []
        var u = exitNode
        var totalLen = 0.0
        while prev[u] != -1 {
            let ei = prev[u]
            let e = graph.raw.e[ei]
            let from = e[0] == u ? e[1] : e[0]
            mid.append(PathSegment(ei: ei, fromNode: from, toNode: u, customPts: nil, customLen: nil))
            totalLen += Double(e[2])
            u = from
        }
        mid.reverse()

        var segments: [PathSegment] = []
        let entryIdx = u == sA.n0 ? 0 : 1
        let entryLen = (entryIdx == 0 ? sA.distFrom0 : sA.distFrom1).rounded()
        if entryLen > 2 {
            segments.append(PathSegment(
                ei: sA.ei,
                fromNode: sA.n0,
                toNode: u,
                customPts: graph.sliceEdge(sA.ei, from: EdgeSliceEnd(from: sA), to: graph.edgeEndSnap(sA.ei, endIdx: entryIdx)),
                customLen: entryLen
            ))
            totalLen += entryLen
        }
        segments.append(contentsOf: mid)
        if exitLen > 2 {
            segments.append(PathSegment(
                ei: sB.ei,
                fromNode: exitNode,
                toNode: sB.n1,
                customPts: graph.sliceEdge(sB.ei, from: graph.edgeEndSnap(sB.ei, endIdx: exitIdx), to: EdgeSliceEnd(from: sB)),
                customLen: exitLen
            ))
            totalLen += exitLen
        }

        return RawPath(distanceMeters: totalLen, cost: nil, segments: segments)
    }

    public static func sluiceNames(_ indices: [Int]) -> String {
        indices
            .compactMap { $0 < PlacesData.sluiceGates.count ? PlacesData.sluiceGates[$0].name : nil }
            .joined(separator: ", ")
    }

    public static func computeRiverRoute(
        graph: RiverGraphIndex,
        from: LatLng,
        to: LatLng,
        options: RouteOptions = RouteOptions()
    ) -> RouteComputeOutcome {
        let maxRadius: Double = options.floodSeason ? 10_000 : 3000
        let snapA = graph.snapToEdge(lat: from.lat, lng: from.lng, maxRadiusMeters: maxRadius)
        let snapB = graph.snapToEdge(lat: to.lat, lng: to.lng, maxRadiusMeters: maxRadius)

        guard let sA = snapA, let sB = snapB, sA.d <= maxRadius, sB.d <= maxRadius else {
            let furthest = max(snapA?.d ?? Double.infinity, snapB?.d ?? Double.infinity)
            let msg = furthest.isFinite
                ? "Điểm này cách sông \(Geo.formatDistance(furthest)). Đoạn đó caMap không phục vụ. Bạn tự lội."
                : "Chỗ này không có sông. Ta không tới được, ta là vua dưới nước."
            return .failure(reason: .tooFar, message: msg)
        }

        guard let openPath = findSnappedPath(graph: graph, sA: sA, sB: sB, penalizedEdges: nil, blockedEdges: nil) else {
            return .failure(
                reason: .disconnected,
                message: "Không có đường sông nào nối hai điểm này. Ta đề nghị chờ mùa nước nổi."
            )
        }

        func sluicesOnPath(_ path: RawPath) -> [Int] {
            (0..<PlacesData.sluiceGates.count).filter { j in
                path.segments.contains { graph.sluiceEdgeSets[j].contains($0.ei) }
            }
        }

        let openSluices = sluicesOnPath(openPath)
        let blockedEdges: Set<Int>? = options.highTide ? graph.allSluiceEdges : nil
        let tidePath: RawPath? = (options.highTide && !openSluices.isEmpty)
            ? findSnappedPath(graph: graph, sA: sA, sB: sB, penalizedEdges: nil, blockedEdges: blockedEdges)
            : openPath

        guard let validTidePath = tidePath else {
            return .failure(
                reason: .sluiceBlocked,
                message: "Triều cường, cống \(sluiceNames(openSluices)) đang đóng. Không có đường vòng. Chờ triều xuống rồi đi, cá cũng phải chờ.",
                blockedSluices: openSluices
            )
        }

        let chotEdgeSets = options.chots.map { graph.edgesNearPoint($0, radiusMeters: PlacesData.chotRadiusMeters) }
        var allChotEdges = Set<Int>()
        for set in chotEdgeSets { allChotEdges.formUnion(set) }

        let finalPath: RawPath
        if !options.chots.isEmpty {
            finalPath = findSnappedPath(graph: graph, sA: sA, sB: sB, penalizedEdges: allChotEdges, blockedEdges: blockedEdges) ?? validTidePath
        } else {
            finalPath = validTidePath
        }

        func countChotsOn(_ path: RawPath) -> Int {
            chotEdgeSets.filter { set in path.segments.contains { set.contains($0.ei) } }.count
        }

        let chotStraightCount = options.chots.isEmpty ? 0 : countChotsOn(validTidePath)
        let chotRemainingCount = options.chots.isEmpty ? 0 : countChotsOn(finalPath)

        var points: [LngLat] = []
        var rawSteps: [(name: String, meters: Double, pointIndex: Int)] = []

        for seg in finalPath.segments {
            let e = graph.raw.e[seg.ei]
            var geom = seg.customPts ?? graph.getEdgeGeometry(seg.ei).pts
            if seg.customPts == nil && e[0] != seg.fromNode {
                geom.reverse()
            }
            let lenM = seg.customLen ?? Double(e[2])
            let startIdx = points.isEmpty ? 0 : points.count - 1
            if !points.isEmpty && !geom.isEmpty {
                geom.removeFirst()
            }
            points.append(contentsOf: geom)

            let name = e[3] < graph.raw.t.count ? graph.raw.t[e[3]] : "Kênh không tên"
            if let last = rawSteps.last, last.name == name {
                rawSteps[rawSteps.count - 1].meters += lenM
            } else {
                rawSteps.append((name: name, meters: lenM, pointIndex: startIdx))
            }
        }

        var mergedSteps: [(name: String, meters: Double, pointIndex: Int)] = []
        for st in rawSteps {
            if st.meters < 300 && !mergedSteps.isEmpty {
                mergedSteps[mergedSteps.count - 1].meters += st.meters
            } else {
                mergedSteps.append(st)
            }
        }

        var cumulativeMeters: [Double] = [0]
        if points.count >= 2 {
            cumulativeMeters.reserveCapacity(points.count)
            for i in 1..<points.count {
                cumulativeMeters.append(cumulativeMeters[i - 1] + Geo.distLngLat(points[i - 1], points[i]))
            }
        }

        let steps: [RouteStep] = mergedSteps.enumerated().map { idx, s in
            let isSelfSwim = s.name == PlacesData.selfSwimLabel
            var icon: ManeuverIcon = .straight
            var prefix = "Bơi thẳng vào"

            if idx == 0 {
                icon = .water
                prefix = isSelfSwim ? "Xuống nước, tự lội qua bờ" : "Xuống nước, bơi theo"
            } else if isSelfSwim {
                icon = .water
                prefix = "Tự lội qua bờ. Cá cũng vậy"
            } else {
                let angle = Geo.turnAngleAt(pts: points, index: s.pointIndex)
                let unnamed = s.name.contains("không tên")
                if abs(angle) < 25 {
                    icon = .straight
                    prefix = unnamed ? "Đi thẳng vô" : "Bơi thẳng vào"
                } else if abs(angle) > 150 {
                    icon = .uturn
                    prefix = "Quay đầu vào"
                } else if angle > 0 {
                    icon = .right
                    prefix = unnamed ? "Quẹo phải vô" : "Rẽ phải vào"
                } else {
                    icon = .left
                    prefix = unnamed ? "Quẹo trái vô" : "Rẽ trái vào"
                }
            }

            let cumM = s.pointIndex < cumulativeMeters.count ? cumulativeMeters[s.pointIndex] : 0
            return RouteStep(
                id: idx,
                name: s.name,
                meters: s.meters,
                pointIndex: s.pointIndex,
                cumulativeMeters: cumM,
                icon: icon,
                instructionPrefix: prefix,
                isSelfSwim: isSelfSwim,
                hasHyacinthWarning: s.meters > 10_000 && !isSelfSwim
            )
        }

        let bypassedSluices = options.highTide ? openSluices : []
        let passedSluices = sluicesOnPath(finalPath)
        let detourMeters = max(0, finalPath.distanceMeters - validTidePath.distanceMeters)

        let route = RouteResult(
            distanceMeters: finalPath.distanceMeters,
            points: points,
            cumulativeMeters: cumulativeMeters,
            steps: steps,
            chotStraightCount: chotStraightCount,
            chotRemainingCount: chotRemainingCount,
            detourMeters: detourMeters,
            bypassedSluiceIndices: bypassedSluices,
            passedSluiceIndices: passedSluices
        )

        let commentary: String
        if chotStraightCount > 0 {
            if chotRemainingCount == 0 {
                commentary = "Né được \(chotStraightCount) chốt cần thủ, đi vòng thêm \(Geo.formatDistance(detourMeters)). Không ai thấy cá."
            } else if chotRemainingCount < chotStraightCount {
                commentary = "Né được \(chotStraightCount - chotRemainingCount) chốt. Còn \(chotRemainingCount) chốt không có đường vòng, bơi lẹ qua."
            } else {
                commentary = "Đường này phải đi ngang \(chotRemainingCount) chốt, không có đường vòng. Bơi lẹ, đừng ngó mồi."
            }
        } else if !bypassedSluices.isEmpty {
            let extra = max(0, validTidePath.distanceMeters - openPath.distanceMeters)
            commentary = "Triều cường, cống \(sluiceNames(bypassedSluices)) đóng. Ta đi vòng thêm \(Geo.formatDistance(extra)). Hai bên cống nước chênh cả 2 m, cá nhảy không nổi."
        } else if !passedSluices.isEmpty {
            commentary = "Đường này qua cống ngăn triều \(sluiceNames(passedSluices)). Bật Triều cường để coi đường vòng khi cống đóng."
        } else if finalPath.distanceMeters > 100_000 {
            commentary = "Đường xa \(Geo.formatDistance(finalPath.distanceMeters)). Cá bơi mất \(Geo.formatDuration(finalPath.distanceMeters / 2000)). Ta khuyên đi ghe."
        } else if finalPath.segments.count > 40 {
            commentary = "Đường này nhiều kênh nhỏ. Hỏi thăm bà con hai bên bờ cho chắc."
        } else {
            commentary = "Đường thủy đã sẵn sàng. Không kẹt xe, không đèn đỏ. Bấm Bắt đầu để dẫn đường từng khúc cua."
        }

        let maxSnap = max(sA.d, sB.d)
        let fullMessage = maxSnap > 3000
            ? "Mùa nước nổi nên ta cho bạn lội \(Geo.formatDistance(maxSnap)) ra sông. \(commentary)"
            : commentary

        return .success(route: route, message: fullMessage)
    }

    public static func computeTetSchedule(
        graph: RiverGraphIndex,
        origin: RoutePoint,
        speedMph: Double,
        options: RouteOptions = RouteOptions(),
        now: Date = Date()
    ) -> TetScheduleOutcome {
        guard speedMph > 0 else {
            return .failure(message: "Phương tiện này không đi đường thủy được. Chọn Cá bơi, Xuồng hoặc Ghe máy nha.")
        }
        let maxRadius: Double = options.floodSeason ? 10_000 : 3000
        guard let startNode = graph.nearestNode(lat: origin.lat, lng: origin.lng),
              startNode.distance <= maxRadius else {
            return .failure(message: "Điểm đi xa sông quá. Chấm lại điểm đi gần sông giùm ta.")
        }

        var chotEdges = Set<Int>()
        for c in options.chots {
            chotEdges.formUnion(graph.edgesNearPoint(c, radiusMeters: PlacesData.chotRadiusMeters))
        }
        let blockedEdges: Set<Int>? = options.highTide ? graph.allSluiceEdges : nil
        let (dist, _) = runDijkstra(
            graph: graph,
            seeds: [(0, startNode.index)],
            targetNode: -1,
            penalizedEdges: chotEdges.isEmpty ? nil : chotEdges,
            blockedEdges: blockedEdges
        )

        let tetDate = PlacesData.tetMung1
        let daysUntilTet = Int(ceil(tetDate.timeIntervalSince(now) / 86_400.0))
        var rows: [TetRow] = []

        for city in PlacesData.cities {
            if city.name == origin.name { continue }
            guard let endNode = graph.nearestNode(lat: city.lat, lng: city.lng),
                  endNode.distance <= maxRadius else { continue }
            let m = dist[endNode.index]
            guard m.isFinite && m > 2000 else { continue }
            let durationHours = m / speedMph
            let departBefore = tetDate.addingTimeInterval(-durationHours * 3600.0)
            rows.append(TetRow(
                name: city.name,
                lat: city.lat,
                lng: city.lng,
                distanceMeters: m,
                durationHours: durationHours,
                departBefore: departBefore,
                isLate: departBefore < now
            ))
        }

        rows.sort { $0.distanceMeters < $1.distanceMeters }
        return .success(rows: rows, daysUntilTet: daysUntilTet)
    }
}
