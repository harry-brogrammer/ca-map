import SwiftUI

@main
struct CaMapApp: App {
    @State private var viewModel = MapViewModel()

    var body: some Scene {
        WindowGroup {
            ContentView(vm: viewModel)
                .task {
                    await viewModel.loadGraphIfNeeded()
                }
        }
    }
}
