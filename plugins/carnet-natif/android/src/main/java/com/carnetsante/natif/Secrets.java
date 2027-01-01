package com.carnetsante.natif;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Petites valeurs chiffrées par une clé AES qui ne quitte jamais l'Android Keystore. */
final class Secrets {
    private static final String MAGASIN = "AndroidKeyStore", ALIAS = "carnet.secrets";
    static final String ALIAS_BIO = "carnet.biometrie";

    private Secrets() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("carnet.secrets", Context.MODE_PRIVATE);
    }

    private static KeyStore magasin() throws GeneralSecurityException {
        try {
            KeyStore k = KeyStore.getInstance(MAGASIN);
            k.load(null);
            return k;
        } catch (java.io.IOException e) {
            throw new GeneralSecurityException(e);
        }
    }

    private static synchronized SecretKey cle(boolean creer) throws GeneralSecurityException {
        SecretKey k = (SecretKey) magasin().getKey(ALIAS, null);
        if (k != null) return k;
        if (!creer) throw new GeneralSecurityException("cle absente");
        return generer(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT));
    }

    private static SecretKey generer(KeyGenParameterSpec.Builder b) throws GeneralSecurityException {
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, MAGASIN);
        g.init(b.setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }

    static String emballer(Cipher c, String clair) throws GeneralSecurityException {
        byte[] o = c.doFinal(clair.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + "." + Base64.encodeToString(o, Base64.NO_WRAP);
    }

    static GCMParameterSpec vecteur(String emballe) {
        return new GCMParameterSpec(128, Base64.decode(emballe.split("\\.")[0], Base64.NO_WRAP));
    }

    static String deballer(Cipher c, String emballe) throws GeneralSecurityException {
        return new String(c.doFinal(Base64.decode(emballe.split("\\.")[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    static void ecrire(Context ctx, String nom, String valeur) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, cle(true));
        if (!ecrireBrut(ctx, nom, emballer(c, valeur))) throw new GeneralSecurityException("ecriture impossible");
    }

    /** Nul si la valeur n'existe pas. Lève une exception si la clé matérielle a disparu. */
    static String lire(Context ctx, String nom) throws GeneralSecurityException {
        String s = lireBrut(ctx, nom);
        if (s == null) return null;
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, cle(false), vecteur(s));
        return deballer(c, s);
    }

    static String lireBrut(Context ctx, String nom) {
        return prefs(ctx).getString(nom, null);
    }

    static boolean ecrireBrut(Context ctx, String nom, String valeur) {
        return prefs(ctx).edit().putString(nom, valeur).commit();
    }

    static void effacer(Context ctx) throws GeneralSecurityException {
        prefs(ctx).edit().clear().commit();
        magasin().deleteEntry(ALIAS);
        magasin().deleteEntry(ALIAS_BIO);
    }

    // ——— Biométrie : la clé n'est utilisable qu'après une authentification, et meurt si une empreinte est ajoutée. ———
    static Cipher chiffreurBio() throws GeneralSecurityException {
        magasin().deleteEntry(ALIAS_BIO);
        SecretKey k = generer(new KeyGenParameterSpec.Builder(ALIAS_BIO, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true));
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, k);
        return c;
    }

    static Cipher dechiffreurBio(String emballe) throws GeneralSecurityException {
        SecretKey k = (SecretKey) magasin().getKey(ALIAS_BIO, null);
        if (k == null) throw new GeneralSecurityException("cle absente");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, k, vecteur(emballe));
        return c;
    }

    static void retirerBio(Context ctx) throws GeneralSecurityException {
        prefs(ctx).edit().remove("biometrie").commit();
        magasin().deleteEntry(ALIAS_BIO);
    }
}
