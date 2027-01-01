# Carnet Santé

Carnet de santé personnel et familial pour Android et iOS. Il fonctionne sans internet et sans compte en ligne. Toutes les données sont chiffrées sur le téléphone.

**Installer sur Android :** ouvrez la dernière version dans [Releases](../../releases/latest) depuis le téléphone, téléchargez l'APK et installez-le (Android 8.0 ou plus récent).

## Choix techniques

| Sujet | Choix | Raison |
|---|---|---|
| Applications | Capacitor 9, un seul code pour Android et iOS | La maquette est en HTML et CSS : sa feuille de style est reprise telle quelle |
| Interface | TypeScript et lit-html | Léger (environ 100 Ko compressés), adapté aux téléphones d'entrée de gamme |
| Fonctions du téléphone | Module `plugins/carnet-natif` (Java et Swift) | Clés matérielles, biométrie, rappels avec réponse depuis la notification, sélecteur de fichiers |
| Chiffrement | AES-256-GCM, PBKDF2, clé liée à l'Android Keystore ou au trousseau iOS | Une copie des fichiers est inutilisable sans le téléphone et le PIN |

```
src/domaine      règles métier, sans dépendance à l'écran
src/donnees      coffre chiffré, photos, sauvegarde, référentiels
src/ui           écrans ; maquette.css vient de la maquette, app.css contient les ajouts
src/i18n         le texte français sert de clé, en.ts contient l'anglais
plugins/         module natif
docs/            maquette et base de référentiels d'origine
```

## Développer

Node 24 est nécessaire, ainsi qu'Android Studio (JDK 21) ou Xcode pour les versions natives.

```bash
npm install
npm run dev          # dans le navigateur, sans les fonctions natives
npm test             # règles métier, chiffrement, sauvegarde, traductions, QR
npm run build && npm run test:e2e   # parcours complet dans Chromium
npm run android      # ou : npm run ios
```

Le fichier `src/donnees/referentiels.json` est produit par `python3 scripts/generer_referentiels.py` à partir de `docs/specs/referentiels.db`.

## Intégration continue

- **Vérifications** (chaque pull request) : tests, parcours dans Chromium, compilation Android, parcours réel sur émulateur avec rappel reçu application fermée, compilation iOS.
- **Publication** (chaque fusion dans `main`) : APK signé dans une nouvelle Release `v1.0.N`, puis fichiers iOS non signés.

### Signature de production

Sans configuration, l'APK est signé avec `android/app/signature-test.jks`. Cette clé est publique et réservée aux essais : l'application porte alors l'identifiant `com.carnetsante.mobile.test`. Pour la production, créez une clé, gardez-la en lieu sûr et ajoutez ces secrets au dépôt :

`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`

La publication produit alors aussi un fichier AAB pour Google Play. L'application de production est distincte de celle de test : pour passer de l'une à l'autre, utilisez la sauvegarde puis la restauration.

Pour installer sur un iPhone, il faut un compte Apple Developer et une signature dans Xcode.

## Limites connues

- **Calendrier vaccinal** : le référentiel fourni ne couvre que le Cameroun. Pour les autres pays, les doses se saisissent librement, sans échéance.
- **Google Drive** : la sauvegarde passe par le sélecteur de fichiers du téléphone. L'envoi, la reprise et l'option Wi-Fi dépendent de l'application Google Drive.
- **Adultes** : les vaccins du nourrisson non renseignés apparaissent « En retard », comme dans les spécifications et la maquette.
- **Mesure d'usage anonyme** : non implémentée. L'application n'envoie aucune donnée.
- **PIN oublié** : sans sauvegarde ni phrase de récupération, le carnet est perdu. C'est voulu.
- **MED068** : ses colonnes sont décalées dans la base fournie. Le nom est corrigé à l'import, sans dosage proposé.
