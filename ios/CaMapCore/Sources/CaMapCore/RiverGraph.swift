import Foundation

public struct EdgeGeometryCache: Sendable {
    public let pts: [LngLat]
    public let minLat: Double
    public let maxLat: Double
    public let minLng: Double
    public let maxLng: Double
}

public struct EdgeSnap: Sendable {
    public let ei: Int
    public let d: Double
    public let pt: LngLat
    public let segIdx: Int
    public let t: Double
    public let distFrom0: Double
    public let distFrom1: Double
    public let total: Double
    public let n0: Int
    public let n1: Int
}

public struct EdgeSliceEnd: Sendable {
    public let pt: LngLat
    public let segIdx: Int
    public let distFrom0: Double

    public init(pt: LngLat, segIdx: Int, distFrom0: Double) {
        self.pt = pt
        self.segIdx = segIdx
        self.distFrom0 = distFrom0
    }

    public init(from snap: EdgeSnap) {
        self.pt = snap.pt
        self.segIdx = snap.segIdx
        self.distFrom0 = snap.distFrom0
    }
}

public struct MajorWaterwayPolyline: Identifiable, Sendable {
    public let id: Int
    public let points: [LngLat]
    public let isMajor: Bool
}

public final class RiverGraphIndex: @unchecked Sendable {
    public let raw: RawRiverGraph
    public let adj: [[Int]]
    public let grid: [String: [Int]]
    public let sluiceEdgeSets: [Set<Int>]
    public let allSluiceEdges: Set<Int>
    public let totalWaterwayMeters: Double
    public let majorWaterways: [MajorWaterwayPolyline]

    private let edgeGeometries: [EdgeGeometryCache]

    public init(raw: RawRiverGraph) {
        self.raw = raw

        var adj = Array(repeating: [Int](), count: raw.n.count)
        var edgeGeometries: [EdgeGeometryCache] = []
        edgeGeometries.reserveCapacity(raw.e.count)
        var totalMeters: Double = 0
        var majorLines: [MajorWaterwayPolyline] = []

        for i in 0..<raw.e.count {
            let edge = raw.e[i]
            let n0 = edge[0]
            let n1 = edge[1]
            if n0 < adj.count { adj[n0].append(i) }
            if n1 < adj.count { adj[n1].append(i) }

            let geomIdx = edge[4]
            let pts = geomIdx < raw.g.count ? Geo.decodeDeltaGeometry(raw.g[geomIdx]) : []
            var minLat = Double.infinity
            var maxLat = -Double.infinity
            var minLng = Double.infinity
            var maxLng = -Double.infinity
            for p in pts {
                if p.lat < minLat { minLat = p.lat }
                if p.lat > maxLat { maxLat = p.lat }
                if p.lng < minLng { minLng = p.lng }
                if p.lng > maxLng { maxLng = p.lng }
            }
            edgeGeometries.append(EdgeGeometryCache(pts: pts, minLat: minLat, maxLat: maxLat, minLng: minLng, maxLng: maxLng))

            let nameIdx = edge[3]
            let name = nameIdx < raw.t.count ? raw.t[nameIdx] : ""
            if name == PlacesData.selfSwimLabel { continue }

            totalMeters += Double(edge[2])
            let isMajor = (name.hasPrefix("Sông") || name.hasPrefix("sông")) && !name.contains("không tên")
            if isMajor && pts.count >= 2 {
                majorLines.append(MajorWaterwayPolyline(id: i, points: pts, isMajor: true))
            }
        }

        var grid: [String: [Int]] = [:]
        grid.reserveCapacity(raw.n.count / 4)
        for i in 0..<raw.n.count {
            let node = raw.n[i]
            let gx = Int(floor(Double(node[0]) / 2000.0))
            let gy = Int(floor(Double(node[1]) / 2000.0))
            let key = "\(gx),\(gy)"
            grid[key, default: []].append(i)
        }

        self.adj = adj
        self.edgeGeometries = edgeGeometries
        self.grid = grid
        self.totalWaterwayMeters = totalMeters
        self.majorWaterways = majorLines

        // Build sluice edge sets
        var sluiceSets: [Set<Int>] = []
        var allSluice = Set<Int>()
        for gate in PlacesData.sluiceGates {
            var merged = Set<Int>()
            for pt in gate.pts {
                let dLat = PlacesData.sluiceRadiusMeters / 110_540.0
                let dLng = PlacesData.sluiceRadiusMeters / (111_320.0 * cos(pt.lat * .pi / 180.0))
                for ei in 0..<raw.e.count {
                    let edge = raw.e[ei]
                    let nameIdx = edge[3]
                    if nameIdx < raw.t.count && raw.t[nameIdx] == PlacesData.selfSwimLabel { continue }
                    let g = edgeGeometries[ei]
                    if pt.lat < g.minLat - dLat || pt.lat > g.maxLat + dLat ||
                       pt.lng < g.minLng - dLng || pt.lng > g.maxLng + dLng {
                        continue
                    }
                    if g.pts.count >= 2 {
                        for k in 1..<g.pts.count {
                            if Geo.projectOnSegment(c: pt, p: g.pts[k - 1], q: g.pts[k]).d < PlacesData.sluiceRadiusMeters {
                                merged.insert(ei)
                                break
                            }
                        }
                    }
                }
            }
            sluiceSets.append(merged)
            allSluice.formUnion(merged)
        }
        self.sluiceEdgeSets = sluiceSets
        self.allSluiceEdges = allSluice
    }

    public static func load(from url: URL) throws -> RiverGraphIndex {
        let data = try Data(contentsOf: url)
        let raw = try JSONDecoder().decode(RawRiverGraph.self, from: data)
        return RiverGraphIndex(raw: raw)
    }

    public func getEdgeGeometry(_ ei: Int) -> EdgeGeometryCache {
        edgeGeometries[ei]
    }

    public func nearestNode(lat: Double, lng: Double) -> (index: Int, distance: Double)? {
        let cx = Int(floor((lat * PlacesData.coordScale) / 2000.0))
        let cy = Int(floor((lng * PlacesData.coordScale) / 2000.0))
        var best = -1
        var bestDist = Double.infinity
        let target = LngLat(lng: lng, lat: lat)

        for r in 0...6 {
            if best >= 0 { break }
            for x in (cx - r)...(cx + r) {
                for y in (cy - r)...(cy + r) {
                    guard let bucket = grid["\(x),\(y)"] else { continue }
                    for idx in bucket {
                        let node = raw.n[idx]
                        let d = Geo.distLngLat(
                            target,
                            LngLat(lng: Double(node[1]) / PlacesData.coordScale, lat: Double(node[0]) / PlacesData.coordScale)
                        )
                        if d < bestDist {
                            bestDist = d
                            best = idx
                        }
                    }
                }
            }
        }
        return best < 0 ? nil : (best, bestDist)
    }

    public func snapToEdge(lat: Double, lng: Double, maxRadiusMeters: Double) -> EdgeSnap? {
        let target = LatLng(lat: lat, lng: lng)
        let dLat = maxRadiusMeters / 110_540.0
        let dLng = maxRadiusMeters / (111_320.0 * cos(lat * .pi / 180.0))

        var bestEi = -1
        var bestD = Double.infinity
        var bestPt = LngLat(lng: lng, lat: lat)
        var bestSegIdx = 0
        var bestT = 0.0
        var bestDistFrom0 = 0.0

        for ei in 0..<raw.e.count {
            let edge = raw.e[ei]
            let nameIdx = edge[3]
            if nameIdx < raw.t.count && raw.t[nameIdx] == PlacesData.selfSwimLabel { continue }
            let g = edgeGeometries[ei]
            if lat < g.minLat - dLat || lat > g.maxLat + dLat ||
               lng < g.minLng - dLng || lng > g.maxLng + dLng {
                continue
            }
            let pts = g.pts
            guard pts.count >= 2 else { continue }
            var acc = 0.0
            for i in 1..<pts.count {
                let pPrev = pts[i - 1]
                let pCurr = pts[i]
                let segLen = Geo.distLngLat(pPrev, pCurr)
                let proj = Geo.projectOnSegment(c: target, p: pPrev, q: pCurr)
                if proj.d < bestD {
                    bestEi = ei
                    bestD = proj.d
                    bestPt = proj.pt
                    bestSegIdx = i - 1
                    bestT = proj.t
                    bestDistFrom0 = acc + segLen * proj.t
                }
                acc += segLen
            }
        }

        guard bestEi >= 0 else { return nil }
        let edge = raw.e[bestEi]
        let pts = edgeGeometries[bestEi].pts
        var total = 0.0
        for i in 1..<pts.count {
            total += Geo.distLngLat(pts[i - 1], pts[i])
        }
        return EdgeSnap(
            ei: bestEi,
            d: bestD,
            pt: bestPt,
            segIdx: bestSegIdx,
            t: bestT,
            distFrom0: bestDistFrom0,
            distFrom1: max(0.0, total - bestDistFrom0),
            total: total,
            n0: edge[0],
            n1: edge[1]
        )
    }

    public func edgesNearPoint(_ point: LatLng, radiusMeters: Double) -> Set<Int> {
        var result = Set<Int>()
        let dLat = radiusMeters / 110_540.0
        let dLng = radiusMeters / (111_320.0 * cos(point.lat * .pi / 180.0))

        for ei in 0..<raw.e.count {
            let edge = raw.e[ei]
            let nameIdx = edge[3]
            if nameIdx < raw.t.count && raw.t[nameIdx] == PlacesData.selfSwimLabel { continue }
            let g = edgeGeometries[ei]
            if point.lat < g.minLat - dLat || point.lat > g.maxLat + dLat ||
               point.lng < g.minLng - dLng || point.lng > g.maxLng + dLng {
                continue
            }
            let pts = g.pts
            guard pts.count >= 2 else { continue }
            for i in 1..<pts.count {
                if Geo.projectOnSegment(c: point, p: pts[i - 1], q: pts[i]).d < radiusMeters {
                    result.insert(ei)
                    break
                }
            }
        }
        return result
    }

    public func sliceEdge(_ ei: Int, from fromSnap: EdgeSliceEnd, to toSnap: EdgeSliceEnd) -> [LngLat] {
        let pts = edgeGeometries[ei].pts
        let forward = fromSnap.distFrom0 <= toSnap.distFrom0
        let a = forward ? fromSnap : toSnap
        let b = forward ? toSnap : fromSnap
        var out: [LngLat] = [a.pt]
        if a.segIdx + 1 <= b.segIdx {
            for i in (a.segIdx + 1)...b.segIdx {
                if i < pts.count {
                    out.append(pts[i])
                }
            }
        }
        out.append(b.pt)
        return forward ? out : out.reversed()
    }

    public func edgeEndSnap(_ ei: Int, endIdx: Int) -> EdgeSliceEnd {
        let pts = edgeGeometries[ei].pts
        guard !pts.isEmpty else {
            return EdgeSliceEnd(pt: LngLat(lng: 0, lat: 0), segIdx: 0, distFrom0: 0)
        }
        if endIdx == 0 {
            return EdgeSliceEnd(pt: pts[0], segIdx: 0, distFrom0: 0)
        }
        var total = 0.0
        for i in 1..<pts.count {
            total += Geo.distLngLat(pts[i - 1], pts[i])
        }
        return EdgeSliceEnd(pt: pts[pts.count - 1], segIdx: max(0, pts.count - 2), distFrom0: total)
    }
}
