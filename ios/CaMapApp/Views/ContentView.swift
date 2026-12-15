import MapKit
import SwiftUI
import CaMapCore

struct ContentView: View {
    @Bindable var vm: MapViewModel
    @State private var showLayersMenu = false

    var body: some View {
        ZStack {
            mapLayer

            VStack(spacing: 8) {
                if let hud = vm.navHud, hud.active {
                    NavigationHudBanner(hud: hud, mode: vm.currentTravelMode) {
                        vm.stopNavigation()
                    }
                    .padding(.horizontal, 12)
                    .padding(.top, 4)
                } else {
                    searchBarSection
                    categoryChipsSection
                }

                if vm.isPlacingChot {
                    HStack(spacing: 8) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundStyle(.orange)
                        Text("Chạm lên sông để cắm chốt cần thủ")
                            .font(.subheadline.weight(.medium))
                        Spacer()
                        Button("Hủy") { vm.isPlacingChot = false }
                            .font(.subheadline.weight(.semibold))
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.horizontal, 12)
                }

                Spacer()

                HStack(alignment: .bottom) {
                    Spacer()
                    mapControlsColumn
                }
                .padding(.trailing, 12)
                .padding(.bottom, 128)
            }

            if vm.isLoadingGraph {
                VStack(spacing: 10) {
                    ProgressView()
                    Text("Đang nạp bản đồ kênh rạch miền Nam...")
                        .font(.subheadline.weight(.medium))
                }
                .padding(18)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
            }
        }
        .sheet(isPresented: .constant(true)) {
            BottomSheetContainer(vm: vm)
                .presentationDetents([.height(130), .medium, .large], selection: $vm.sheetDetent)
                .presentationDragIndicator(.visible)
                .presentationBackgroundInteraction(.enabled)
                .interactiveDismissDisabled(true)
        }
        .confirmationDialog("Lớp bản đồ", isPresented: $showLayersMenu, titleVisibility: .visible) {
            ForEach(MapStyleOption.allCases) { option in
                Button(option.rawValue + (vm.mapStyleOption == option ? " ✓" : "")) {
                    vm.mapStyleOption = option
                }
            }
            Button(vm.showFloatingMarkets ? "Ẩn Chợ nổi" : "Hiện Chợ nổi") {
                vm.showFloatingMarkets.toggle()
            }
            Button(vm.showLandmarks ? "Ẩn Công trình 3D" : "Hiện Công trình 3D") {
                vm.showLandmarks.toggle()
            }
            Button(vm.showSluices ? "Ẩn Cống triều cường" : "Hiện Cống triều cường") {
                vm.showSluices.toggle()
            }
            Button(vm.showMajorRivers ? "Ẩn Mạng lưới sông chính" : "Hiện Mạng lưới sông chính") {
                vm.showMajorRivers.toggle()
            }
            Button("Đóng", role: .cancel) {}
        }
    }

    // MARK: - MapKit Native Layer

    private var mapLayer: some View {
        MapReader { proxy in
            Map(position: $vm.cameraPosition) {
                UserAnnotation()

                // Mạng lưới sông chính
                if vm.showMajorRivers, let graph = vm.graph {
                    ForEach(graph.majorWaterways) { line in
                        MapPolyline(coordinates: line.points.map {
                            CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng)
                        })
                        .stroke(Color.cyan.opacity(0.35), lineWidth: 2)
                    }
                }

                // Tuyến đường thủy đang chọn
                if let route = vm.currentRoute, route.points.count >= 2 {
                    let coords = route.points.map {
                        CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng)
                    }
                    MapPolyline(coordinates: coords)
                        .stroke(.white.opacity(0.9), lineWidth: 9)
                    MapPolyline(coordinates: coords)
                        .stroke(Color(red: 0.10, green: 0.45, blue: 0.91), lineWidth: 5.5)
                }

                // Chợ nổi
                if vm.showFloatingMarkets {
                    ForEach(PlacesData.floatingMarkets) { fm in
                        Annotation(fm.name, coordinate: CLLocationCoordinate2D(latitude: fm.lat, longitude: fm.lng)) {
                            Button {
                                vm.selectSuggestion(SearchSuggestion(
                                    id: fm.id, name: fm.name, subtitle: fm.subtitle,
                                    lat: fm.lat, lng: fm.lng, kind: .floatingMarket, isOsm: false
                                ))
                            } label: {
                                Text("🛶")
                                    .font(.caption)
                                    .padding(6)
                                    .background(.orange.gradient, in: Circle())
                                    .shadow(radius: 2)
                            }
                        }
                    }
                }

                // 6 công trình 3D
                if vm.showLandmarks {
                    ForEach(PlacesData.landmarks3D) { lm in
                        Annotation(lm.name, coordinate: CLLocationCoordinate2D(latitude: lm.lat, longitude: lm.lng)) {
                            Button {
                                vm.flyToLandmark(lm)
                            } label: {
                                Image(systemName: "building.2.fill")
                                    .font(.caption2)
                                    .foregroundStyle(.white)
                                    .padding(6)
                                    .background(.indigo.gradient, in: Circle())
                                    .shadow(radius: 2)
                            }
                        }
                    }
                }

                // 6 cống triều cường
                if vm.showSluices {
                    ForEach(PlacesData.sluiceGates) { gate in
                        Annotation("Cống \(gate.name)", coordinate: CLLocationCoordinate2D(
                            latitude: gate.primaryCoord.lat,
                            longitude: gate.primaryCoord.lng
                        )) {
                            Image(systemName: vm.highTide ? "lock.fill" : "water.waves")
                                .font(.caption2)
                                .foregroundStyle(.white)
                                .padding(5)
                                .background(vm.highTide ? Color.red : Color.teal, in: Circle())
                                .shadow(radius: 2)
                        }
                    }
                }

                // Chốt cần thủ (vòng tròn 250m + marker)
                ForEach(vm.chots) { chot in
                    let coord = CLLocationCoordinate2D(latitude: chot.coord.lat, longitude: chot.coord.lng)
                    MapCircle(center: coord, radius: PlacesData.chotRadiusMeters)
                        .foregroundStyle(.red.opacity(0.18))
                        .stroke(.red.opacity(0.8), lineWidth: 1.5)
                    Annotation("Chốt cần thủ", coordinate: coord) {
                        Text("🎣")
                            .font(.caption)
                            .padding(5)
                            .background(.red, in: Circle())
                            .shadow(radius: 2)
                    }
                }

                // Điểm đi / Điểm đến
                if let origin = vm.origin {
                    Marker(origin.name, systemImage: "figure.pool.swim", coordinate: CLLocationCoordinate2D(latitude: origin.lat, longitude: origin.lng))
                        .tint(.green)
                }
                if let dest = vm.destination {
                    Marker(dest.name, systemImage: "flag.fill", coordinate: CLLocationCoordinate2D(latitude: dest.lat, longitude: dest.lng))
                        .tint(.red)
                }

                // Phương tiện đang di chuyển khi dẫn đường
                if let pos = vm.navHud?.currentPosition {
                    Annotation("", coordinate: CLLocationCoordinate2D(latitude: pos.lat, longitude: pos.lng)) {
                        Text(vm.currentTravelMode.emoji)
                            .font(.title3)
                            .padding(6)
                            .background(.white, in: Circle())
                            .shadow(radius: 4)
                    }
                }

                // Nhãn chủ quyền Hoàng Sa / Trường Sa
                ForEach(PlacesData.sovereigntyLabels.filter(\.isMajor)) { label in
                    Annotation("", coordinate: CLLocationCoordinate2D(latitude: label.lat, longitude: label.lng)) {
                        Text(label.name)
                            .font(.caption2.weight(.semibold))
                            .multilineTextAlignment(.center)
                            .foregroundStyle(.blue.opacity(0.85))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 3)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 6))
                    }
                }
            }
            .mapStyle(vm.mapStyleOption.mapStyle)
            .mapControls {
                MapCompass()
                MapScaleView()
            }
            .onTapGesture { screenPoint in
                if let coord = proxy.convert(screenPoint, from: .local) {
                    vm.handleMapTap(at: coord)
                }
            }
            .ignoresSafeArea()
        }
    }

    // MARK: - Search Bar

    private var searchBarSection: some View {
        VStack(spacing: 4) {
            HStack(spacing: 10) {
                Text("🐟")
                    .font(.title3)
                TextField("Tìm sông, chợ nổi, tỉnh miền Tây...", text: Binding(
                    get: { vm.searchText },
                    set: { vm.updateSearchQuery($0) }
                ))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()

                if !vm.searchText.isEmpty {
                    Button {
                        vm.updateSearchQuery("")
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                    }
                } else {
                    Button {
                        vm.sheetMode = .directions
                        vm.sheetDetent = .medium
                    } label: {
                        Image(systemName: "arrow.triangle.turn.up.right.diamond.fill")
                            .foregroundStyle(.blue)
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .background(.regularMaterial, in: Capsule())
            .shadow(color: .black.opacity(0.12), radius: 8, y: 3)

            if !vm.searchSuggestions.isEmpty {
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(vm.searchSuggestions) { item in
                            Button {
                                vm.selectSuggestion(item)
                            } label: {
                                HStack(spacing: 10) {
                                    Image(systemName: item.isOsm ? "mappin.and.ellipse" : "water.waves")
                                        .foregroundStyle(item.isOsm ? Color.secondary : Color.blue)
                                        .frame(width: 22)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(item.name)
                                            .font(.subheadline.weight(.medium))
                                            .foregroundStyle(.primary)
                                        Text(item.subtitle)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                            .lineLimit(1)
                                    }
                                    Spacer()
                                }
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                            }
                            Divider().padding(.leading, 46)
                        }
                    }
                }
                .frame(maxHeight: 240)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .shadow(color: .black.opacity(0.12), radius: 8, y: 4)
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 4)
    }

    // MARK: - Category Chips

    private var categoryChipsSection: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chipButton(title: "Mùa nước nổi", icon: "drop.fill", active: vm.floodSeason, tint: .blue) {
                    vm.toggleFloodSeason()
                }
                chipButton(title: "Triều cường", icon: "exclamationmark.waves", active: vm.highTide, tint: .red) {
                    vm.toggleHighTide()
                }
                chipButton(
                    title: vm.chots.isEmpty ? "Báo chốt" : "Chốt (\(vm.chots.count))",
                    icon: "exclamationmark.triangle.fill",
                    active: vm.isPlacingChot || !vm.chots.isEmpty,
                    tint: .orange
                ) {
                    vm.isPlacingChot.toggle()
                }
                chipButton(title: "Tết 2027", icon: "calendar", active: vm.sheetMode == .tet, tint: .pink) {
                    vm.openTetSchedule()
                }
                if !vm.chots.isEmpty {
                    chipButton(title: "Xóa chốt", icon: "trash", active: false, tint: .secondary) {
                        vm.clearChots()
                    }
                }
            }
            .padding(.horizontal, 12)
        }
    }

    private func chipButton(
        title: String,
        icon: String,
        active: Bool,
        tint: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.caption)
                Text(title)
                    .font(.caption.weight(.semibold))
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .foregroundStyle(active ? .white : .primary)
            .background(active ? AnyShapeStyle(tint) : AnyShapeStyle(.regularMaterial), in: Capsule())
            .shadow(color: .black.opacity(0.08), radius: 4, y: 2)
        }
    }

    // MARK: - Right Map Controls

    private var mapControlsColumn: some View {
        VStack(spacing: 10) {
            controlButton(icon: "square.3.layers.3d") {
                showLayersMenu = true
            }
            controlButton(icon: vm.is3DPitch ? "view.2d" : "view.3d") {
                vm.toggle3DPitch()
            }
            controlButton(icon: "location.fill") {
                vm.locateUser()
            }
        }
    }

    private func controlButton(icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.primary)
                .frame(width: 42, height: 42)
                .background(.regularMaterial, in: Circle())
                .shadow(color: .black.opacity(0.14), radius: 5, y: 2)
        }
    }
}

// MARK: - Turn-by-Turn Navigation HUD (Google Maps Green)

struct NavigationHudBanner: View {
    let hud: NavHudState
    let mode: TravelMode
    let onStop: () -> Void

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 12) {
                Image(systemName: hud.nextIcon.sfSymbol)
                    .font(.title.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(width: 40)

                VStack(alignment: .leading, spacing: 2) {
                    Text(Geo.formatDistance(hud.nextDistanceMeters))
                        .font(.title3.weight(.bold))
                        .foregroundStyle(.white)
                    Text(hud.nextStreet)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.92))
                        .lineLimit(1)
                }

                Spacer()

                Button(action: onStop) {
                    Text("Dừng")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.red, in: Capsule())
                }
            }

            HStack {
                Text("\(mode.emoji) Còn \(Geo.formatDistance(hud.remainingMeters)) · \(Geo.formatDuration(hud.remainingHours))")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.92))
                Spacer()
                if let hazard = hud.hazard {
                    Text("⚠️ Chốt cần thủ cách \(Geo.formatDistance(hazard.distanceMeters))")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.yellow)
                }
            }
        }
        .padding(14)
        .background(Color(red: 0.05, green: 0.49, blue: 0.28), in: RoundedRectangle(cornerRadius: 18))
        .shadow(color: .black.opacity(0.22), radius: 10, y: 4)
    }
}
