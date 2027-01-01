package com.carnetsante.natif;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.security.MessageDigest;
import javax.crypto.Cipher;

@CapacitorPlugin(name = "CarnetNatif", permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class CarnetNatifPlugin extends Plugin {
    private static WeakReference<CarnetNatifPlugin> actif = new WeakReference<>(null);

    @Override
    public void load() {
        actif = new WeakReference<>(this);
        ouvrirCible(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        ouvrirCible(intent);
    }

    private void ouvrirCible(Intent i) {
        String cible = i == null ? null : i.getStringExtra("carnet.cible");
        if (cible == null) return;
        i.removeExtra("carnet.cible");
        notifyListeners("ouverture", new JSObject().put("cible", cible), true);
    }

    static void signalerReponse() {
        CarnetNatifPlugin p = actif.get();
        if (p != null) p.notifyListeners("action", new JSObject());
    }

    // ——— Secrets ———
    @PluginMethod
    public void secretLire(PluginCall call) {
        try {
            String v = Secrets.lire(getContext(), "js." + call.getString("cle"));
            call.resolve(new JSObject().put("valeur", v == null ? JSObject.NULL : v));
        } catch (Exception e) {
            call.reject("secret illisible");
        }
    }

    @PluginMethod
    public void secretEcrire(PluginCall call) {
        try {
            Secrets.ecrire(getContext(), "js." + call.getString("cle"), call.getString("valeur", ""));
            call.resolve();
        } catch (Exception e) {
            call.reject("secret non enregistre");
        }
    }

    @PluginMethod
    public void secretsEffacer(PluginCall call) {
        try {
            Rappels.toutRetirer(getContext());
            Secrets.effacer(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("effacement incomplet");
        }
    }

    // ——— Biométrie ———
    @PluginMethod
    public void biometrieDisponible(PluginCall call) {
        int r = BiometricManager.from(getContext()).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        call.resolve(new JSObject().put("disponible", r == BiometricManager.BIOMETRIC_SUCCESS));
    }

    private interface Suite {
        void faire(Cipher c) throws Exception;
    }

    private void authentifier(PluginCall call, Cipher c, Suite suite) {
        getActivity().runOnUiThread(() -> {
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(call.getString("titre", "")).setNegativeButtonText(call.getString("annuler", "PIN"))
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG).build();
            new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence m) {
                    call.reject("annule");
                }

                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult r) {
                    try {
                        suite.faire(r.getCryptoObject().getCipher());
                    } catch (Exception e) {
                        call.reject("biometrie refusee");
                    }
                }
            }).authenticate(info, new BiometricPrompt.CryptoObject(c));
        });
    }

    @PluginMethod
    public void biometrieEnregistrer(PluginCall call) {
        try {
            String valeur = call.getString("valeur", "");
            authentifier(call, Secrets.chiffreurBio(), (c) -> {
                Secrets.ecrireBrut(getContext(), "biometrie", Secrets.emballer(c, valeur));
                call.resolve();
            });
        } catch (Exception e) {
            call.reject("biometrie indisponible");
        }
    }

    @PluginMethod
    public void biometrieLire(PluginCall call) {
        try {
            String s = Secrets.lireBrut(getContext(), "biometrie");
            if (s == null) throw new IOException("absente");
            authentifier(call, Secrets.dechiffreurBio(s), (c) -> call.resolve(new JSObject().put("valeur", Secrets.deballer(c, s))));
        } catch (Exception e) {
            call.reject("biometrie indisponible");
        }
    }

    @PluginMethod
    public void biometrieRetirer(PluginCall call) {
        try {
            Secrets.retirerBio(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("biometrie indisponible");
        }
    }

    // ——— Fichiers ———
    @PluginMethod
    public void espaceLibre(PluginCall call) {
        call.resolve(new JSObject().put("octets", getContext().getFilesDir().getUsableSpace()));
    }

    /** La WebView y dépose chaque photo prise, en clair, et ne l'efface jamais. */
    @PluginMethod
    public void viderCaptures(PluginCall call) {
        File d = getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] l = d == null ? null : d.listFiles();
        if (l != null) for (File f : l) f.delete();
        call.resolve();
    }

    private File source(PluginCall call) throws IOException {
        File racine = getContext().getCacheDir().getCanonicalFile(), f = new File(racine, call.getString("chemin", "")).getCanonicalFile();
        if (!f.getPath().startsWith(racine.getPath() + File.separator) || !f.isFile()) throw new IOException("source invalide");
        return f;
    }

    /** Sélecteur du système : stockage de l'appareil, carte SD, Google Drive… sans autorisation ni compte à relier. */
    @PluginMethod
    public void enregistrerFichier(PluginCall call) {
        try {
            source(call);
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(call.getString("mime", "application/octet-stream")).putExtra(Intent.EXTRA_TITLE, call.getString("nom"));
            startActivityForResult(call, i, "fichierChoisi");
        } catch (Exception e) {
            call.reject("enregistrement impossible");
        }
    }

    @ActivityCallback
    private void fichierChoisi(PluginCall call, ActivityResult r) {
        if (call == null) return;
        Uri uri = r.getData() == null ? null : r.getData().getData();
        if (r.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.resolve(new JSObject().put("annule", true));
            return;
        }
        new Thread(() -> {
            ContentResolver cr = getContext().getContentResolver();
            try {
                File f = source(call);
                try (InputStream e = new FileInputStream(f); OutputStream s = cr.openOutputStream(uri, "w")) {
                    if (s == null) throw new IOException("destination fermee");
                    byte[] t = new byte[65536];
                    for (int n; (n = e.read(t)) > 0; ) s.write(t, 0, n);
                    s.flush();
                }
                call.resolve(relire(cr, uri, f.length()));
            } catch (Exception e) {
                try {
                    DocumentsContract.deleteDocument(cr, uri);
                } catch (Exception ignore) {}
                call.reject("copie interrompue");
            }
        }).start();
    }

    /** Relit la copie. Certains fournisseurs distants ne la rendent lisible qu'après un court délai. */
    private JSObject relire(ContentResolver cr, Uri uri, long attendue) throws Exception {
        for (int essai = 0; ; essai++) {
            long taille = 0;
            MessageDigest h = MessageDigest.getInstance("SHA-256");
            try (InputStream e = cr.openInputStream(uri)) {
                if (e == null) throw new IOException("copie illisible");
                byte[] t = new byte[65536];
                for (int n; (n = e.read(t)) > 0; taille += n) h.update(t, 0, n);
            } catch (IOException x) {
                if (essai >= 4) throw x;
            }
            if (taille == attendue || essai >= 4) {
                StringBuilder s = new StringBuilder();
                for (byte o : h.digest()) s.append(String.format("%02x", o));
                return new JSObject().put("annule", false).put("empreinte", s.toString()).put("taille", taille);
            }
            Thread.sleep(1500);
        }
    }

    // ——— Rappels ———
    private String permission() {
        if (NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) return "granted";
        if (Build.VERSION.SDK_INT < 33) return "denied";
        PermissionState e = getPermissionState("notifications");
        return e == PermissionState.PROMPT || e == PermissionState.PROMPT_WITH_RATIONALE ? "prompt" : "denied";
    }

    @PluginMethod
    public void notificationsEtat(PluginCall call) {
        call.resolve(new JSObject().put("permission", permission()).put("exactes", Rappels.exactes(getContext())));
    }

    @PluginMethod
    public void notificationsDemander(PluginCall call) {
        if ("prompt".equals(permission())) requestPermissionForAlias("notifications", call, "permissionRepondue");
        else permissionRepondue(call);
    }

    @PermissionCallback
    private void permissionRepondue(PluginCall call) {
        call.resolve(new JSObject().put("permission", permission()));
    }

    private void reglage(PluginCall call, Intent i) {
        try {
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("reglage indisponible");
        }
    }

    @PluginMethod
    public void reglagesNotifications(PluginCall call) {
        reglage(call, new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
    }

    @PluginMethod
    public void reglagesAlarmes(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31) call.resolve();
        else reglage(call, new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName())));
    }

    @PluginMethod
    public void planifier(PluginCall call) {
        try {
            Context c = getContext();
            Rappels.planifier(c, call.getArray("rappels", new JSArray()), call.getArray("vivants", new JSArray()), call.getObject("textes", new JSObject()));
            call.resolve();
        } catch (Exception e) {
            call.reject("plan non enregistre");
        }
    }

    @PluginMethod
    public void actionsEnAttente(PluginCall call) {
        call.resolve(new JSObject().put("actions", Rappels.reponses(getContext())));
    }

    @PluginMethod
    public void actionsAcquitter(PluginCall call) {
        try {
            Rappels.acquitter(getContext(), call.getInt("nombre", 0));
            call.resolve();
        } catch (Exception e) {
            call.reject("acquittement impossible");
        }
    }
}
