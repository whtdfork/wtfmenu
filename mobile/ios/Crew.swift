import SwiftUI
import Crew
import UserNotifications

final class LocalAlerts: NSObject, Alerts, UNUserNotificationCenterDelegate {
    static let shared = LocalAlerts()
    private let center = UNUserNotificationCenter.current()
    private var generation = 0
    func request(result: @escaping (KotlinBoolean) -> Void) {
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound]) { granted, error in
            DispatchQueue.main.async { result(KotlinBoolean(bool: granted && error == nil)) }
        }
    }
    func post(sample: Bool) -> Bool {
        let message = UNMutableNotificationContent()
        message.title = sample ? "Sample order" : "Order activity"
        message.body = "Open Wht D Fork to view the board."
        message.sound = .default
        let revision = generation
        center.add(UNNotificationRequest(identifier: "ticket", content: message, trigger: nil)) { error in
            DispatchQueue.main.async {
                if error != nil { print("Crew: local notification unavailable") }
                if self.generation != revision { self.clearDelivered() }
            }
        }
        return true
    }
    private func clearDelivered() {
        center.removeDeliveredNotifications(withIdentifiers: ["ticket"])
    }
    func clear() {
        generation += 1
        center.removePendingNotificationRequests(withIdentifiers: ["ticket"])
        clearDelivered()
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}

struct Root: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController { MainKt.controller(alerts: LocalAlerts.shared) }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

@main
struct CrewPreview: App {
    var body: some Scene { WindowGroup { Root().ignoresSafeArea(.keyboard) } }
}
