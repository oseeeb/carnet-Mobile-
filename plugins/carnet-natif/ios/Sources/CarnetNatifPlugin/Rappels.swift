import Capacitor
import Foundation
import UserNotifications

/// Rappels locaux et réponses données depuis les notifications, y compris application fermée.
public final class Rappels: NSObject, UNUserNotificationCenterDelegate, NotificationHandlerProtocol {
    public static let partage = Rappels()
    private let centre = UNUserNotificationCenter.current()
    private let verrou = NSLock()
    var surOuverture: ((String) -> Void)? { didSet { if let c = cibleEnAttente, let f = surOuverture { cibleEnAttente = nil; f(c) } } }
    var surReponse: (() -> Void)?
    private var cibleEnAttente: String?

    public func demarrer() { centre.delegate = self }

    // MARK: Journal des réponses, lisible après le premier déverrouillage du téléphone
    private var fichier: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("reponses.json")
    }

    func reponses() -> [[String: Any]] {
        verrou.lock(); defer { verrou.unlock() }
        return lireJournal()
    }

    private func lireJournal() -> [[String: Any]] {
        guard let d = try? Data(contentsOf: fichier), let j = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] else { return [] }
        return j
    }

    private func ecrireJournal(_ j: [[String: Any]]) {
        try? FileManager.default.createDirectory(at: fichier.deletingLastPathComponent(), withIntermediateDirectories: true)
        guard let d = try? JSONSerialization.data(withJSONObject: j) else { return }
        try? d.write(to: fichier, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var u = fichier, v = URLResourceValues()
        v.isExcludedFromBackup = true
        try? u.setResourceValues(v)
    }

    func acquitter(_ n: Int) {
        verrou.lock(); defer { verrou.unlock() }
        ecrireJournal(Array(lireJournal().dropFirst(n)))
    }

    func toutRetirer() {
        centre.removeAllPendingNotificationRequests()
        centre.removeAllDeliveredNotifications()
        verrou.lock(); defer { verrou.unlock() }
        try? FileManager.default.removeItem(at: fichier)
    }

    // MARK: Plan
    private func categories(_ t: [String: String]) {
        func action(_ id: String, _ titre: String) -> UNNotificationAction { UNNotificationAction(identifier: id, title: titre, options: []) }
        let plus = t["plusTard"] ?? "Plus tard"
        let pris = action("Prise", t["pris"] ?? "Pris"), saute = action("Sautée", t["saute"] ?? "Sauté")
        let reports = [(30, "m30"), (60, "h1"), (120, "h2")].map { action("Reportée.\($0.0)", "\(plus) : \(t[$0.1] ?? "\($0.0) min")") }
        let masque = t["canalPrises"] ?? ""
        centre.setNotificationCategories([
            UNNotificationCategory(identifier: "complet", actions: [pris] + reports + [saute], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: masque, options: []),
            UNNotificationCategory(identifier: "sansReport", actions: [pris, saute], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: masque, options: [])
        ])
    }

    func planifier(_ rappels: [[String: Any]], vivants: Set<String>, textes: [String: String], fin: @escaping () -> Void) {
        categories(textes)
        let repondus = Set(reponses().compactMap { $0["groupe"] as? String })
        centre.getDeliveredNotifications { livrees in
            let finies = livrees.filter { n in
                let c = n.request.content
                return ["complet", "sansReport"].contains(c.categoryIdentifier) && !vivants.contains(c.userInfo["groupe"] as? String ?? "")
            }
            self.centre.removeDeliveredNotifications(withIdentifiers: finies.map { $0.request.identifier })
            self.centre.getPendingNotificationRequests { attente in
                // Une réponse pas encore lue par l'application prime sur le plan qu'elle envoie.
                self.centre.removePendingNotificationRequests(withIdentifiers: attente.filter { !repondus.contains($0.content.userInfo["groupe"] as? String ?? "") }.map { $0.identifier })
                for r in rappels where !repondus.contains(r["groupe"] as? String ?? "") { self.ajouter(r, reporte: textes["reporte"] ?? "") }
                fin()
            }
        }
    }

    private func ajouter(_ r: [String: Any], reporte: String) {
        guard let id = r["id"] as? String, let groupe = r["groupe"] as? String, let a = (r["a"] as? NSNumber)?.doubleValue else { return }
        let c = UNMutableNotificationContent()
        c.title = r["titre"] as? String ?? ""
        c.body = r["texte"] as? String ?? ""
        c.sound = .default
        c.threadIdentifier = groupe
        c.userInfo = ["groupe": groupe, "cible": r["cible"] as? String ?? "", "reporte": reporte]
        if let actions = r["actions"] as? String, actions != "aucune" { c.categoryIdentifier = actions }
        programmer(id, c, Date(timeIntervalSince1970: a / 1000))
    }

    private func programmer(_ id: String, _ c: UNNotificationContent, _ quand: Date) {
        let d = quand.timeIntervalSinceNow
        guard d > 0 else { return }
        centre.add(UNNotificationRequest(identifier: id, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(1, d), repeats: false)))
    }

    // MARK: Réponses
    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    public func didReceive(response: UNNotificationResponse) {
        let contenu = response.notification.request.content
        guard let groupe = contenu.userInfo["groupe"] as? String else { return }
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            let cible = contenu.userInfo["cible"] as? String ?? ""
            if let f = surOuverture { f(cible) } else { cibleEnAttente = cible }
            return
        }
        let p = response.actionIdentifier.split(separator: ".")
        guard let action = p.first, ["Prise", "Sautée", "Reportée"].contains(String(action)) else { return }
        let minutes = p.count > 1 ? Int(p[1]) ?? 30 : 0
        verrou.lock()
        ecrireJournal(lireJournal() + [["groupe": groupe, "action": String(action), "minutes": minutes, "le": Int(Date().timeIntervalSince1970 * 1000)]])
        verrou.unlock()
        let ids = ["\(groupe)#1", "\(groupe)#2"]
        centre.removePendingNotificationRequests(withIdentifiers: ids)
        centre.removeDeliveredNotifications(withIdentifiers: ids)
        if minutes > 0, let c = contenu.mutableCopy() as? UNMutableNotificationContent {
            c.title = contenu.userInfo["reporte"] as? String ?? c.title
            c.categoryIdentifier = "sansReport"
            programmer("\(groupe)#2", c, Date().addingTimeInterval(Double(minutes) * 60))
        }
        surReponse?()
    }

    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler fin: @escaping (UNNotificationPresentationOptions) -> Void) {
        fin(willPresent(notification: notification))
    }

    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler fin: @escaping () -> Void) {
        didReceive(response: response)
        fin()
    }
}
