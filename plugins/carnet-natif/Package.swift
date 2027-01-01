// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CarnetNatif",
    platforms: [.iOS(.v16)],
    products: [.library(name: "CarnetNatif", targets: ["CarnetNatifPlugin"])],
    dependencies: [.package(name: "capacitor-ios", path: "../../ios/App/CapApp-SPM/symlinks/capacitor-ios")],
    targets: [
        .target(
            name: "CarnetNatifPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios")
            ],
            path: "ios/Sources/CarnetNatifPlugin")
    ]
)
