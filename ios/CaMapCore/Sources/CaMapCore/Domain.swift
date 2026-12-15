import Foundation

public struct LatLng: Codable, Hashable, Sendable {
    public let lat: Double
    public let lng: Double

    public init(lat: Double, lng: Double) {
        self.lat = lat
        self.lng = lng
    }
}

public struct LngLat: Hashable, Sendable {
    public let lng: Double
    public let lat: Double

    public init(lng: Double, lat: Double) {
        self.lng = lng
        self.lat = lat
    }
}

public struct RawRiverGraph: Decodable, Sendable {
    /// Nodes as [lat * 1e5, lng * 1e5]
    public let n: [[Int]]
    /// Edges as [node0, node1, lengthMeters, nameIndex, geomIndex]
    public let e: [[Int]]
    /// Waterway names table
    public let t: [String]
    /// Delta-encoded polylines [dLat, dLng, ...] scaled by 1e5
    public let g: [[Int]]

    public init(n: [[Int]], e: [[Int]], t: [String], g: [[Int]]) {
        self.n = n
        self.e = e
        self.t = t
        self.g = g
    }
}

public enum PlaceKind: String, Codable, Hashable, Sendable {
    case city
    case floatingMarket = "floating_market"
    case landmark
    case sluice
    case osm
    case pin
}

public struct PlaceItem: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let subtitle: String
    public let kind: PlaceKind
    public let lat: Double
    public let lng: Double

    public init(id: String, name: String, subtitle: String, kind: PlaceKind, lat: Double, lng: Double) {
        self.id = id
        self.name = name
        self.subtitle = subtitle
        self.kind = kind
        self.lat = lat
        self.lng = lng
    }

    public var coord: LatLng { LatLng(lat: lat, lng: lng) }
}

public enum LandmarkModelType: String, Hashable, Sendable {
    case landmark81
    case bitexco
    case caubason
    case caucantho
    case caumythuan
    case chonoi
}

public struct Landmark3D: Identifiable, Hashable, Sendable {
    public let id: String
    public let type: LandmarkModelType
    public let name: String
    public let sub: String
    public let lat: Double
    public let lng: Double
    public let viewZoom: Double
    public let viewBearing: Double

    public init(
        id: String,
        type: LandmarkModelType,
        name: String,
        sub: String,
        lat: Double,
        lng: Double,
        viewZoom: Double,
        viewBearing: Double
    ) {
        self.id = id
        self.type = type
        self.name = name
        self.sub = sub
        self.lat = lat
        self.lng = lng
        self.viewZoom = viewZoom
        self.viewBearing = viewBearing
    }

    public var coord: LatLng { LatLng(lat: lat, lng: lng) }
}

public struct SluiceGate: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let pts: [LatLng]

    public init(id: String, name: String, pts: [LatLng]) {
        self.id = id
        self.name = name
        self.pts = pts
    }

    public var primaryCoord: LatLng { pts[0] }
}

public enum TravelModeId: String, CaseIterable, Identifiable, Hashable, Sendable {
    case fish
    case boat
    case motorboat
    case motorbike

    public var id: String { rawValue }
}

public struct TravelMode: Identifiable, Hashable, Sendable {
    public let id: TravelModeId
    public let emoji: String
    public let label: String
    /// Meters per hour; 0 means unsupported
    public let speedMph: Double

    public init(id: TravelModeId, emoji: String, label: String, speedMph: Double) {
        self.id = id
        self.emoji = emoji
        self.label = label
        self.speedMph = speedMph
    }
}

public enum ManeuverIcon: String, Hashable, Sendable {
    case water
    case straight
    case right
    case left
    case uturn
    case arrive

    public var sfSymbol: String {
        switch self {
        case .water: return "water.waves"
        case .straight: return "arrow.up"
        case .right: return "arrow.turn.up.right"
        case .left: return "arrow.turn.up.left"
        case .uturn: return "arrow.uturn.down"
        case .arrive: return "flag.checkered"
        }
    }
}

public struct RouteStep: Identifiable, Hashable, Sendable {
    public let id: Int
    public let name: String
    public let meters: Double
    public let pointIndex: Int
    public let cumulativeMeters: Double
    public let icon: ManeuverIcon
    public let instructionPrefix: String
    public let isSelfSwim: Bool
    public let hasHyacinthWarning: Bool

    public init(
        id: Int,
        name: String,
        meters: Double,
        pointIndex: Int,
        cumulativeMeters: Double,
        icon: ManeuverIcon,
        instructionPrefix: String,
        isSelfSwim: Bool,
        hasHyacinthWarning: Bool
    ) {
        self.id = id
        self.name = name
        self.meters = meters
        self.pointIndex = pointIndex
        self.cumulativeMeters = cumulativeMeters
        self.icon = icon
        self.instructionPrefix = instructionPrefix
        self.isSelfSwim = isSelfSwim
        self.hasHyacinthWarning = hasHyacinthWarning
    }
}

public struct RouteResult: Hashable, Sendable {
    public let distanceMeters: Double
    public let points: [LngLat]
    public let cumulativeMeters: [Double]
    public let steps: [RouteStep]
    public let chotStraightCount: Int
    public let chotRemainingCount: Int
    public let detourMeters: Double
    public let bypassedSluiceIndices: [Int]
    public let passedSluiceIndices: [Int]

    public init(
        distanceMeters: Double,
        points: [LngLat],
        cumulativeMeters: [Double],
        steps: [RouteStep],
        chotStraightCount: Int,
        chotRemainingCount: Int,
        detourMeters: Double,
        bypassedSluiceIndices: [Int],
        passedSluiceIndices: [Int]
    ) {
        self.distanceMeters = distanceMeters
        self.points = points
        self.cumulativeMeters = cumulativeMeters
        self.steps = steps
        self.chotStraightCount = chotStraightCount
        self.chotRemainingCount = chotRemainingCount
        self.detourMeters = detourMeters
        self.bypassedSluiceIndices = bypassedSluiceIndices
        self.passedSluiceIndices = passedSluiceIndices
    }
}

public struct TetRow: Identifiable, Hashable, Sendable {
    public var id: String { name }
    public let name: String
    public let lat: Double
    public let lng: Double
    public let distanceMeters: Double
    public let durationHours: Double
    public let departBefore: Date
    public let isLate: Bool

    public init(
        name: String,
        lat: Double,
        lng: Double,
        distanceMeters: Double,
        durationHours: Double,
        departBefore: Date,
        isLate: Bool
    ) {
        self.name = name
        self.lat = lat
        self.lng = lng
        self.distanceMeters = distanceMeters
        self.durationHours = durationHours
        self.departBefore = departBefore
        self.isLate = isLate
    }
}

public struct SearchSuggestion: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let subtitle: String
    public let lat: Double
    public let lng: Double
    public let kind: PlaceKind
    public let isOsm: Bool

    public init(
        id: String,
        name: String,
        subtitle: String,
        lat: Double,
        lng: Double,
        kind: PlaceKind,
        isOsm: Bool
    ) {
        self.id = id
        self.name = name
        self.subtitle = subtitle
        self.lat = lat
        self.lng = lng
        self.kind = kind
        self.isOsm = isOsm
    }

    public var coord: LatLng { LatLng(lat: lat, lng: lng) }
}

public struct RoutePoint: Hashable, Sendable {
    public let lat: Double
    public let lng: Double
    public let name: String

    public init(lat: Double, lng: Double, name: String) {
        self.lat = lat
        self.lng = lng
        self.name = name
    }

    public var coord: LatLng { LatLng(lat: lat, lng: lng) }
}

public struct ChotPin: Identifiable, Hashable, Sendable {
    public let id: UUID
    public let coord: LatLng

    public init(id: UUID = UUID(), coord: LatLng) {
        self.id = id
        self.coord = coord
    }
}

public struct SovereigntyLabel: Identifiable, Hashable, Sendable {
    public var id: String { name }
    public let name: String
    public let lat: Double
    public let lng: Double
    public let isMajor: Bool

    public init(name: String, lat: Double, lng: Double, isMajor: Bool) {
        self.name = name
        self.lat = lat
        self.lng = lng
        self.isMajor = isMajor
    }
}

public struct NavHazard: Hashable, Sendable {
    public enum Kind: Sendable {
        case chot
        case sluice
    }
    public let kind: Kind
    public let distanceMeters: Double

    public init(kind: Kind, distanceMeters: Double) {
        self.kind = kind
        self.distanceMeters = distanceMeters
    }
}

public struct NavHudState: Hashable, Sendable {
    public let active: Bool
    public let nextIcon: ManeuverIcon
    public let nextDistanceMeters: Double
    public let nextStreet: String
    public let remainingMeters: Double
    public let remainingHours: Double
    public let speedKmh: Double
    public let currentPosition: LngLat?
    public let heading: Double
    public let hazard: NavHazard?

    public init(
        active: Bool,
        nextIcon: ManeuverIcon,
        nextDistanceMeters: Double,
        nextStreet: String,
        remainingMeters: Double,
        remainingHours: Double,
        speedKmh: Double,
        currentPosition: LngLat?,
        heading: Double,
        hazard: NavHazard?
    ) {
        self.active = active
        self.nextIcon = nextIcon
        self.nextDistanceMeters = nextDistanceMeters
        self.nextStreet = nextStreet
        self.remainingMeters = remainingMeters
        self.remainingHours = remainingHours
        self.speedKmh = speedKmh
        self.currentPosition = currentPosition
        self.heading = heading
        self.hazard = hazard
    }
}
