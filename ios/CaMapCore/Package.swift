// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CaMapCore",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "CaMapCore",
            targets: ["CaMapCore"]
        )
    ],
    targets: [
        .target(
            name: "CaMapCore",
            path: "Sources/CaMapCore"
        ),
        .testTarget(
            name: "CaMapCoreTests",
            dependencies: ["CaMapCore"],
            path: "Tests/CaMapCoreTests"
        )
    ]
)
