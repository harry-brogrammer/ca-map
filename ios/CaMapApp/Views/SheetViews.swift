import SwiftUI
import CaMapCore

struct BottomSheetContainer: View {
    @Bindable var vm: MapViewModel

    var body: some View {
        VStack(spacing: 0) {
            // Thủy Vương bar luôn hiển thị ở đầu sheet
            HStack(spacing: 8) {
                Text("👑")
                Text(vm.thuyVuongMessage)
                    .font(.caption)
                    .foregroundStyle(.primary)
                    .lineLimit(2)
                Spacer()
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(Color.blue.opacity(0.08))

            Divider()

            ScrollView {
                switch vm.sheetMode {
                case .explore:
                    ExploreSheetView(vm: vm)
                case .place(let place):
                    PlaceDetailSheetView(vm: vm, place: place)
                case .directions:
                    DirectionsSheetView(vm: vm)
                case .tet:
                    TetScheduleSheetView(vm: vm)
                }
            }
        }
    }
}

// MARK: - Explore

struct ExploreSheetView: View {
    @Bindable var vm: MapViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Text("Khám phá miền sông nước")
                    .font(.headline)
                Spacer()
                if let graph = vm.graph {
                    Text("\(Geo.formatDistance(graph.totalWaterwayMeters)) kênh rạch")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            VStack(alignment: .leading, spacing: 8) {
                Text("Chợ nổi miền Tây")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(PlacesData.floatingMarkets) { fm in
                            Button {
                                vm.selectSuggestion(SearchSuggestion(
                                    id: fm.id, name: fm.name, subtitle: fm.subtitle,
                                    lat: fm.lat, lng: fm.lng, kind: .floatingMarket, isOsm: false
                                ))
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("🛶 \(fm.name)")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                    Text(fm.subtitle)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(12)
                                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }
                }
            }

            VStack(alignment: .leading, spacing: 8) {
                Text("6 công trình ven sông")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    ForEach(PlacesData.landmarks3D) { lm in
                        Button {
                            vm.flyToLandmark(lm)
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(lm.name)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)
                                Text(lm.sub)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                        }
                    }
                }
            }
        }
        .padding(16)
    }
}

// MARK: - Place Detail

struct PlaceDetailSheetView: View {
    @Bindable var vm: MapViewModel
    let place: SearchSuggestion

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(place.name)
                        .font(.title3.weight(.bold))
                    Text(place.subtitle)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button {
                    vm.sheetMode = .explore
                    vm.sheetDetent = .height(130)
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.title3)
                        .foregroundStyle(.secondary)
                }
            }

            HStack(spacing: 10) {
                Button {
                    vm.setDestination(from: place)
                } label: {
                    Label("Chỉ đường tới đây", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.borderedProminent)

                Button {
                    vm.setOrigin(from: place)
                } label: {
                    Label("Đi từ đây", systemImage: "flag")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
            }
        }
        .padding(16)
    }
}

// MARK: - Directions

struct DirectionsSheetView: View {
    @Bindable var vm: MapViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Chỉ đường thủy")
                    .font(.headline)
                Spacer()
                Button("Xóa", role: .destructive) {
                    vm.clearRoute()
                }
                .font(.subheadline)
            }

            // Origin / Destination box
            HStack(spacing: 10) {
                VStack(spacing: 8) {
                    HStack {
                        Image(systemName: "circle.fill")
                            .font(.caption2)
                            .foregroundStyle(.green)
                        Text(vm.origin?.name ?? "Chạm bản đồ chọn điểm đi")
                            .font(.subheadline)
                            .foregroundStyle(vm.origin == nil ? .secondary : .primary)
                        Spacer()
                    }
                    Divider()
                    HStack {
                        Image(systemName: "mappin.circle.fill")
                            .font(.caption)
                            .foregroundStyle(.red)
                        Text(vm.destination?.name ?? "Chạm bản đồ chọn điểm đến")
                            .font(.subheadline)
                            .foregroundStyle(vm.destination == nil ? .secondary : .primary)
                        Spacer()
                    }
                }
                .padding(12)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))

                Button {
                    vm.swapEndpoints()
                } label: {
                    Image(systemName: "arrow.up.arrow.down")
                        .font(.subheadline.weight(.semibold))
                        .padding(10)
                        .background(Color(.secondarySystemBackground), in: Circle())
                }
            }

            // Travel mode selector
            HStack(spacing: 8) {
                ForEach(PlacesData.travelModes) { mode in
                    let selected = vm.travelModeId == mode.id
                    Button {
                        vm.selectTravelMode(mode.id)
                    } label: {
                        VStack(spacing: 3) {
                            Text(mode.emoji)
                                .font(.title3)
                            Text(mode.label)
                                .font(.caption2.weight(.semibold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(selected ? Color.blue.opacity(0.16) : Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(selected ? Color.blue : Color.clear, lineWidth: 1.5)
                        )
                    }
                    .foregroundStyle(.primary)
                }
            }

            // Route summary + Start button
            if let route = vm.currentRoute {
                let speed = max(1, vm.currentTravelMode.speedMph)
                let hours = route.distanceMeters / speed

                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Geo.formatDuration(hours))
                            .font(.title2.weight(.bold))
                            .foregroundStyle(.green)
                        Text("\(Geo.formatDistance(route.distanceMeters)) · \(route.steps.count) chặng")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button {
                        vm.startNavigation()
                    } label: {
                        Label("Bắt đầu", systemImage: "location.north.fill")
                            .font(.subheadline.weight(.bold))
                            .padding(.horizontal, 16)
                            .padding(.vertical, 10)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                }
                .padding(12)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))

                // Turn-by-turn steps
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(route.steps) { step in
                        HStack(spacing: 12) {
                            Image(systemName: step.icon.sfSymbol)
                                .font(.body.weight(.semibold))
                                .foregroundStyle(.blue)
                                .frame(width: 26)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(step.instructionPrefix) \(step.name)")
                                    .font(.subheadline)
                                HStack(spacing: 6) {
                                    Text(Geo.formatDistance(step.meters))
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                    if step.hasHyacinthWarning {
                                        Text("· Có thể gặp lục bình")
                                            .font(.caption)
                                            .foregroundStyle(.orange)
                                    }
                                }
                            }
                            Spacer()
                        }
                        .padding(.vertical, 10)
                        Divider().padding(.leading, 38)
                    }
                }
            }
        }
        .padding(16)
    }
}

// MARK: - Tet 2027 Schedule

struct TetScheduleSheetView: View {
    @Bindable var vm: MapViewModel

    private static let dateFormatter: DateFormatter = {
        let df = DateFormatter()
        df.locale = Locale(identifier: "vi_VN")
        df.dateFormat = "dd/MM HH:mm"
        return df
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Lịch về quê ăn Tết 2027")
                        .font(.headline)
                    Text("Còn \(vm.daysUntilTet) ngày tới Mùng 1 · \(vm.currentTravelMode.emoji) \(vm.currentTravelMode.label)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button("Đóng") {
                    vm.sheetMode = .explore
                    vm.sheetDetent = .height(130)
                }
                .font(.subheadline)
            }

            ForEach(vm.tetRows) { row in
                Button {
                    vm.routeToTetCity(row)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(row.name)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(.primary)
                            Text("\(Geo.formatDistance(row.distanceMeters)) · \(Geo.formatDuration(row.durationHours))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(row.isLate ? "Trễ rồi!" : "Đi trước")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(row.isLate ? .red : .green)
                            Text(Self.dateFormatter.string(from: row.departBefore))
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.primary)
                        }
                    }
                    .padding(12)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                }
            }
        }
        .padding(16)
    }
}
