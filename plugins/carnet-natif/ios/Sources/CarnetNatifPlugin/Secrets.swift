import Foundation
import LocalAuthentication
import Security

struct ErreurSecret: Error {}

/// Trousseau iOS, lié à cet appareil et exclu des sauvegardes iCloud.
enum Secrets {
    private static let service = "carnet.secrets", serviceBio = "carnet.biometrie"

    private static func requete(_ service: String, _ cle: String? = nil) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        if let cle { q[kSecAttrAccount as String] = cle }
        return q
    }

    static func lire(_ cle: String) throws -> String? {
        var q = requete(service, cle)
        q[kSecReturnData as String] = true
        var r: CFTypeRef?
        let s = SecItemCopyMatching(q as CFDictionary, &r)
        if s == errSecItemNotFound { return nil }
        guard s == errSecSuccess, let d = r as? Data else { throw ErreurSecret() }
        return String(data: d, encoding: .utf8)
    }

    static func ecrire(_ cle: String, _ valeur: String) throws {
        let q = requete(service, cle), d = Data(valeur.utf8)
        var s = SecItemUpdate(q as CFDictionary, [kSecValueData as String: d] as CFDictionary)
        if s == errSecItemNotFound {
            var n = q
            n[kSecValueData as String] = d
            n[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            s = SecItemAdd(n as CFDictionary, nil)
        }
        guard s == errSecSuccess else { throw ErreurSecret() }
    }

    static func effacer() {
        SecItemDelete(requete(service) as CFDictionary)
        retirerBio()
    }

    /// Lisible seulement après Face ID ou Touch ID ; invalidé si les visages ou empreintes enregistrés changent.
    static func ecrireBio(_ valeur: String) throws {
        retirerBio()
        guard let acces = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil) else { throw ErreurSecret() }
        var q = requete(serviceBio, "cle")
        q[kSecValueData as String] = Data(valeur.utf8)
        q[kSecAttrAccessControl as String] = acces
        guard SecItemAdd(q as CFDictionary, nil) == errSecSuccess else { throw ErreurSecret() }
    }

    static func lireBio(titre: String, annuler: String) throws -> String {
        let contexte = LAContext()
        contexte.localizedReason = titre
        contexte.localizedCancelTitle = annuler
        contexte.localizedFallbackTitle = ""
        var q = requete(serviceBio, "cle")
        q[kSecReturnData as String] = true
        q[kSecUseAuthenticationContext as String] = contexte
        var r: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess, let d = r as? Data, let v = String(data: d, encoding: .utf8) else { throw ErreurSecret() }
        return v
    }

    static func retirerBio() {
        SecItemDelete(requete(serviceBio) as CFDictionary)
    }
}
