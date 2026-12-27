import SwiftUI
import Crew

struct Root: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController { MainKt.controller() }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

@main
struct CrewPreview: App {
    var body: some Scene { WindowGroup { Root().ignoresSafeArea(.keyboard) } }
}
