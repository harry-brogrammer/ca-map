export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

export type LngLatTuple = readonly [lng: number, lat: number];

export interface RawRiverGraph {
  /** Nodes as [lat * 1e5, lng * 1e5] */
  readonly n: ReadonlyArray<readonly [number, number]>;
  /** Edges as [node0, node1, lengthMeters, nameIndex, geomIndex] */
  readonly e: ReadonlyArray<readonly [number, number, number, number, number]>;
  /** Waterway names table */
  readonly t: readonly string[];
  /** Delta-encoded polylines [dLat, dLng, ...] scaled by 1e5 */
  readonly g: ReadonlyArray<readonly number[]>;
}

export type PlaceKind = 'city' | 'floating_market' | 'landmark' | 'sluice' | 'osm' | 'pin';

export interface PlaceItem {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly kind: PlaceKind;
  readonly lat: number;
  readonly lng: number;
}

export type LandmarkModelType =
  | 'landmark81'
  | 'bitexco'
  | 'caubason'
  | 'caucantho'
  | 'caumythuan'
  | 'chonoi';

export interface Landmark3D {
  readonly id: string;
  readonly type: LandmarkModelType;
  readonly name: string;
  readonly sub: string;
  readonly lat: number;
  readonly lng: number;
  readonly scale: number;
  readonly rotY: number;
  readonly viewZoom: number;
  readonly viewBearing: number;
}

export interface SluiceGate {
  readonly id: string;
  readonly name: string;
  readonly pts: ReadonlyArray<readonly [lat: number, lng: number]>;
  readonly rotY: number;
}

export type TravelModeId = 'fish' | 'boat' | 'motorboat' | 'motorbike';

export interface TravelMode {
  readonly id: TravelModeId;
  readonly emoji: string;
  readonly label: string;
  /** Meters per hour; 0 means unsupported */
  readonly speedMph: number;
}

export type ManeuverIcon = 'water' | 'straight' | 'right' | 'left' | 'uturn' | 'arrive';

export interface RouteStep {
  readonly name: string;
  readonly meters: number;
  readonly pointIndex: number;
  readonly cumulativeMeters: number;
  readonly icon: ManeuverIcon;
  readonly instructionPrefix: string;
  readonly isSelfSwim: boolean;
  readonly hasHyacinthWarning: boolean;
}

export interface RouteResult {
  readonly distanceMeters: number;
  readonly points: LngLatTuple[];
  readonly cumulativeMeters: number[];
  readonly steps: RouteStep[];
  readonly chotStraightCount: number;
  readonly chotRemainingCount: number;
  readonly detourMeters: number;
  readonly bypassedSluiceIndices: number[];
  readonly passedSluiceIndices: number[];
}

export interface TetRow {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
  readonly distanceMeters: number;
  readonly durationHours: number;
  readonly departBefore: Date;
  readonly isLate: boolean;
}

export interface SearchSuggestion {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly lat: number;
  readonly lng: number;
  readonly kind: PlaceKind;
  readonly isOsm: boolean;
}

export interface SelectedPlace {
  readonly name: string;
  readonly subtitle: string;
  readonly lat: number;
  readonly lng: number;
  readonly kind: PlaceKind;
  readonly landmarkId?: string;
}

export type PanelMode =
  | { readonly kind: 'collapsed' }
  | { readonly kind: 'explore' }
  | { readonly kind: 'directions' }
  | { readonly kind: 'landmarks' }
  | { readonly kind: 'tet' }
  | { readonly kind: 'place'; readonly place: SelectedPlace };

export type SheetDetent = 'peek' | 'half' | 'full';

export interface NavHudState {
  readonly active: boolean;
  readonly nextIcon: ManeuverIcon;
  readonly nextDistanceMeters: number;
  readonly nextStreet: string;
  readonly remainingMeters: number;
  readonly remainingHours: number;
  readonly speedKmh: number;
  readonly hazard: { readonly kind: 'chot' | 'sluice'; readonly distanceMeters: number } | null;
}

export interface RoutePoint {
  readonly lat: number;
  readonly lng: number;
  readonly name: string;
}

export type MapCameraCommand =
  | { readonly type: 'flyTo'; readonly lng: number; readonly lat: number; readonly zoom?: number; readonly pitch?: number; readonly bearing?: number; readonly duration?: number }
  | { readonly type: 'fitBounds'; readonly bounds: [[number, number], [number, number]]; readonly maxZoom?: number; readonly pitch?: number; readonly duration?: number }
  | { readonly type: 'zoomIn' }
  | { readonly type: 'zoomOut' }
  | { readonly type: 'resetNorth' }
  | { readonly type: 'setPitch'; readonly is3D: boolean };
