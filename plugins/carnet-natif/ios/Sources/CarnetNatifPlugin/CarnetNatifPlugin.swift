import Capacitor
import CryptoKit
import Foundation
import LocalAuthentication
import UIKit
import UserNotifications

@objc(CarnetNatifPlugin)
public class CarnetNatifPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "CarnetNatifPlugin"
    public let jsName = "CarnetNatif"
    public let pluginMethods: [CAPPluginMethod] = [
        "secretLire", "secretEcrire", "secretsEffacer", "biometrieDisponible", "biometrieEnregistrer", "biometrieLire", "biometrieRetirer",
        "enregistrerFichier", "espaceLibre", "viderCaptures", "notificationsEtat", "notificationsDemander", "reglagesNotifications", "reglagesAlarmes",
        "planifier", "actionsEnAttente", "actionsAcquitter"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var appelFichier: CAPPluginCall?

    override public func load() {
        bridge?.notificationRouter.localNotificationHandler = Rappels.partage
        Rappels.partage.surOuverture = { [weak self] c in self?.notifyListeners("ouverture", data: ["cible": c], retainUntilConsumed: true) }
        Rappels.partage.surReponse = { [weak self] in self?.notifyListeners("action", data: [:]) }
    }

    // MARK: Secrets
    private func tenter(_ call: CAPPluginCall, _ f: () throws -> [String: Any]) {
        do { call.resolve(try f()) } catch { call.reject("operation refusee") }
    }

    @objc func secretLire(_ call: CAPPluginCall) {
        tenter(call) { ["valeur": try Secrets.lire(call.getString("cle") ?? "") ?? NSNull()] }
    }

    @objc func secretEcrire(_ call: CAPPluginCall) {
        tenter(call) { try Secrets.ecrire(call.getString("cle") ?? "", call.getString("valeur") ?? ""); return [:] }
    }

    @objc func secretsEffacer(_ call: CAPPluginCall) {
        Rappels.partage.toutRetirer()
        Secrets.effacer()
        call.resolve()
    }

    @objc func biometrieDisponible(_ call: CAPPluginCall) {
        call.resolve(["disponible": LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)])
    }

    @objc func biometrieEnregistrer(_ call: CAPPluginCall) {
        let valeur = call.getString("valeur") ?? "", contexte = LAContext()
        contexte.localizedCancelTitle = call.getString("annuler")
        contexte.localizedFallbackTitle = ""
        contexte.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: call.getString("titre") ?? " ") { ok, _ in
            guard ok else { call.reject("annule"); return }
            self.tenter(call) { try Secrets.ecrireBio(valeur); return [:] }
        }
    }

    @objc func biometrieLire(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            self.tenter(call) { ["valeur": try Secrets.lireBio(titre: call.getString("titre") ?? " ", annuler: call.getString("annuler") ?? "PIN")] }
        }
    }

    @objc func biometrieRetirer(_ call: CAPPluginCall) {
        Secrets.retirerBio()
        call.resolve()
    }

    // MARK: Fichiers
    @objc func espaceLibre(_ call: CAPPluginCall) {
        let v = try? URL(fileURLWithPath: NSHomeDirectory()).resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        call.resolve(["octets": v?.volumeAvailableCapacityForImportantUsage ?? 0])
    }

    @objc func viderCaptures(_ call: CAPPluginCall) {
        let tmp = FileManager.default.temporaryDirectory
        for f in (try? FileManager.default.contentsOfDirectory(at: tmp, includingPropertiesForKeys: nil)) ?? [] where ["jpg", "jpeg", "heic", "png"].contains(f.pathExtension.lowercased()) {
            try? FileManager.default.removeItem(at: f)
        }
        call.resolve()
    }

    /// App Fichiers : « Sur mon iPhone », iCloud Drive, Google Drive…
    @objc func enregistrerFichier(_ call: CAPPluginCall) {
        let racine = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].standardizedFileURL
        let source = racine.appendingPathComponent(call.getString("chemin") ?? "").standardizedFileURL
        guard source.path.hasPrefix(racine.path + "/"), FileManager.default.fileExists(atPath: source.path) else { call.reject("source invalide"); return }
        DispatchQueue.main.async {
            let p = UIDocumentPickerViewController(forExporting: [source], asCopy: true)
            p.delegate = self
            self.appelFichier = call
            self.bridge?.viewController?.present(p, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        appelFichier?.resolve(["annule": true])
        appelFichier = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = appelFichier else { return }
        appelFichier = nil
        guard let url = urls.first else { call.resolve(["annule": true]); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let ouvert = url.startAccessingSecurityScopedResource()
            defer { if ouvert { url.stopAccessingSecurityScopedResource() } }
            var erreur: NSError?, resultat: [String: Any]?
            NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &erreur) { u in
                guard let f = try? FileHandle(forReadingFrom: u) else { return }
                defer { try? f.close() }
                var h = SHA256(), taille = 0
                while let d = try? f.read(upToCount: 65536), !d.isEmpty { h.update(data: d); taille += d.count }
                resultat = ["annule": false, "empreinte": h.finalize().map { String(format: "%02x", $0) }.joined(), "taille": taille]
            }
            if let resultat { call.resolve(resultat) } else { call.reject("copie illisible") }
        }
    }

    // MARK: Rappels
    private func permission(_ f: @escaping (String) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            switch s.authorizationStatus {
            case .notDetermined: f("prompt")
            case .denied: f("denied")
            default: f("granted")
            }
        }
    }

    @objc func notificationsEtat(_ call: CAPPluginCall) {
        permission { call.resolve(["permission": $0, "exactes": true]) }
    }

    @objc func notificationsDemander(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in
            self.permission { call.resolve(["permission": $0]) }
        }
    }

    @objc func reglagesNotifications(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            call.resolve()
        }
    }

    @objc func reglagesAlarmes(_ call: CAPPluginCall) { call.resolve() }

    @objc func planifier(_ call: CAPPluginCall) {
        let rappels = (call.getArray("rappels") ?? []).compactMap { $0 as? [String: Any] }
        let vivants = Set((call.getArray("vivants") ?? []).compactMap { $0 as? String })
        let textes = (call.getObject("textes") ?? [:]).compactMapValues { $0 as? String }
        Rappels.partage.planifier(rappels, vivants: vivants, textes: textes) { call.resolve() }
    }

    @objc func actionsEnAttente(_ call: CAPPluginCall) { call.resolve(["actions": Rappels.partage.reponses()]) }

    @objc func actionsAcquitter(_ call: CAPPluginCall) {
        Rappels.partage.acquitter(call.getInt("nombre") ?? 0)
        call.resolve()
    }
}
