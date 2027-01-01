package com.carnetsante.natif;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Plan de rappels : conservé chiffré, une seule alarme système à la fois (la prochaine).
 * Tout fonctionne application fermée et hors ligne.
 */
final class Rappels {
    private static final String TAG = "CarnetRappels";
    private static final String CANAL_PRISES = "prises", CANAL_INFOS = "infos";
    /** Au-delà, un rappel manqué (téléphone éteint) n'est plus affiché : la prise sera proposée à la confirmation groupée. */
    private static final long RETARD_MAX = 60 * 60000L, GARDE = 48 * 3600000L;
    private static final Object VERROU = new Object();

    private Rappels() {}

    // ——— Stockage ———
    private static JSONObject lire(Context c) {
        try {
            String s = Secrets.lire(c, "rappels");
            if (s != null) return new JSONObject(s);
        } catch (Exception e) {
            Log.w(TAG, "plan illisible");
        }
        return new JSONObject();
    }

    private static void ecrire(Context c, JSONObject o) {
        try {
            Secrets.ecrire(c, "rappels", o.toString());
        } catch (Exception e) {
            Log.w(TAG, "plan non enregistre");
        }
    }

    private static JSONArray liste(JSONObject o, String nom) {
        JSONArray a = o.optJSONArray(nom);
        return a == null ? new JSONArray() : a;
    }

    private static JSONObject objet(JSONObject o, String nom) {
        JSONObject a = o.optJSONObject(nom);
        return a == null ? new JSONObject() : a;
    }

    private static boolean estPrise(JSONObject r) {
        return !"aucune".equals(r.optString("actions"));
    }

    // ——— Plan ———
    static void planifier(Context c, JSONArray rappels, JSONArray vivants, JSONObject textes) throws JSONException {
        synchronized (VERROU) {
            JSONObject o = lire(c);
            long maintenant = System.currentTimeMillis();
            Set<String> actifs = new HashSet<>();
            for (int i = 0; i < vivants.length(); i++) actifs.add(vivants.getString(i));
            // Une réponse pas encore lue par l'application prime sur le plan qu'elle envoie.
            Set<String> repondus = new HashSet<>();
            JSONArray file = liste(o, "reponses");
            for (int i = 0; i < file.length(); i++) repondus.add(file.getJSONObject(i).getString("groupe"));
            JSONArray plan = new JSONArray();
            // Un rappel dû mais retardé par le système ne doit pas être perdu par un nouveau calcul du plan.
            JSONArray ancien = liste(o, "plan");
            for (int i = 0; i < ancien.length(); i++) {
                JSONObject r = ancien.getJSONObject(i);
                if (repondus.contains(r.getString("groupe")) || r.getLong("a") <= maintenant && (!estPrise(r) || actifs.contains(r.getString("groupe")))) plan.put(r);
            }
            for (int i = 0; i < rappels.length(); i++) if (!repondus.contains(rappels.getJSONObject(i).getString("groupe"))) plan.put(rappels.getJSONObject(i));
            o.put("plan", plan);
            o.put("textes", textes);
            ecrire(c, o);
            creerCanaux(c, textes);
            // Une prise déjà traitée dans l'application n'a plus de notification à l'écran.
            for (StatusBarNotification n : gestionnaire(c).getActiveNotifications())
                if (n.getTag() != null && CANAL_PRISES.equals(n.getNotification().getChannelId()) && !actifs.contains(n.getTag())) gestionnaire(c).cancel(n.getTag(), n.getId());
            tirer(c);
        }
    }

    /** Affiche ce qui est dû, puis pose l'alarme suivante. */
    static void tirer(Context c) {
        synchronized (VERROU) {
            JSONObject o = lire(c);
            long maintenant = System.currentTimeMillis(), suivant = Long.MAX_VALUE;
            JSONArray plan = liste(o, "plan"), reste = new JSONArray();
            Map<String, JSONObject> dus = new LinkedHashMap<>();
            boolean change = false;
            for (int i = 0; i < plan.length(); i++) {
                JSONObject r = plan.optJSONObject(i);
                if (r == null) continue;
                long a = r.optLong("a");
                if (a > maintenant + 1000) {
                    reste.put(r);
                    suivant = Math.min(suivant, a);
                } else {
                    change = true;
                    if (a >= maintenant - RETARD_MAX) dus.put(r.optString("groupe"), r);
                }
            }
            try {
                JSONObject affichees = objet(o, "affichees");
                List<String> vieux = new ArrayList<>();
                for (java.util.Iterator<String> it = affichees.keys(); it.hasNext(); ) {
                    String k = it.next();
                    if (affichees.getJSONObject(k).optLong("a") < maintenant - GARDE) vieux.add(k);
                }
                for (String k : vieux) affichees.remove(k);
                for (JSONObject r : dus.values()) {
                    if (estPrise(r)) affichees.put(r.getString("groupe"), r);
                    afficher(c, r, objet(o, "textes"), false);
                }
                if (change || !vieux.isEmpty()) {
                    o.put("plan", reste);
                    o.put("affichees", affichees);
                    ecrire(c, o);
                }
            } catch (JSONException e) {
                Log.w(TAG, "plan invalide");
            }
            alarme(c, suivant);
        }
    }

    static boolean exactes(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    private static void alarme(Context c, long quand) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 1, new Intent(c, RecepteurAlarme.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (quand == Long.MAX_VALUE) {
            am.cancel(p);
            return;
        }
        try {
            if (exactes(c)) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, p);
                return;
            }
        } catch (SecurityException e) {
            Log.w(TAG, "alarme exacte refusee");
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, p);
    }

    // ——— Notifications ———
    private static NotificationManager gestionnaire(Context c) {
        return c.getSystemService(NotificationManager.class);
    }

    private static void creerCanaux(Context c, JSONObject t) {
        gestionnaire(c).createNotificationChannel(new NotificationChannel(CANAL_PRISES, t.optString("canalPrises", "Prises"), NotificationManager.IMPORTANCE_HIGH));
        gestionnaire(c).createNotificationChannel(new NotificationChannel(CANAL_INFOS, t.optString("canalInfos", "Informations"), NotificationManager.IMPORTANCE_DEFAULT));
    }

    private static PendingIntent reponse(Context c, String groupe, String action, int minutes) {
        Intent i = new Intent(c, RecepteurAction.class).setData(new Uri.Builder().scheme("carnet").authority("prise").appendPath(groupe).appendPath(action).appendPath(String.valueOf(minutes)).build());
        return PendingIntent.getBroadcast(c, 2, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void afficher(Context c, JSONObject r, JSONObject t, boolean choixReport) throws JSONException {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        creerCanaux(c, t);
        String groupe = r.getString("groupe"), canal = estPrise(r) ? CANAL_PRISES : CANAL_INFOS;
        Intent ouvrir = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (ouvrir == null) return;
        ouvrir.putExtra("carnet.cible", r.optString("cible")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int couleur = 0xff246b62;
        // Sur un écran verrouillé qui masque les contenus, ni nom ni médicament n'apparaissent.
        NotificationCompat.Builder publique = new NotificationCompat.Builder(c, canal).setSmallIcon(R.drawable.ic_notification_carnet).setColor(couleur).setContentTitle(r.optString("titre"));
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, canal)
            .setSmallIcon(R.drawable.ic_notification_carnet).setColor(couleur)
            .setContentTitle(r.optString("titre")).setContentText(r.optString("texte"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(r.optString("texte")))
            .setPriority(estPrise(r) ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(publique.build())
            .setAutoCancel(true).setOnlyAlertOnce(choixReport).setWhen(r.optLong("a")).setShowWhen(true)
            .setContentIntent(PendingIntent.getActivity(c, groupe.hashCode(), ouvrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        if (choixReport) {
            b.addAction(0, t.optString("m30", "30 min"), reponse(c, groupe, "Reportée", 30));
            b.addAction(0, t.optString("h1", "1 h"), reponse(c, groupe, "Reportée", 60));
            b.addAction(0, t.optString("h2", "2 h"), reponse(c, groupe, "Reportée", 120));
        } else if (estPrise(r)) {
            b.addAction(0, t.optString("pris", "Pris"), reponse(c, groupe, "Prise", 0));
            if ("complet".equals(r.optString("actions"))) b.addAction(0, t.optString("plusTard", "Plus tard"), reponse(c, groupe, "choix", 0));
            b.addAction(0, t.optString("saute", "Sauté"), reponse(c, groupe, "Sautée", 0));
        }
        NotificationManagerCompat.from(c).notify(groupe, 1, b.build());
    }

    /** Réponse donnée depuis la notification, sans ouvrir l'application (US-34). */
    static void repondre(Context c, String groupe, String action, int minutes) {
        synchronized (VERROU) {
            JSONObject o = lire(c);
            try {
                JSONObject affichees = objet(o, "affichees"), r = affichees.optJSONObject(groupe), t = objet(o, "textes");
                if ("choix".equals(action)) {
                    if (r != null) afficher(c, r, t, true);
                    return;
                }
                long maintenant = System.currentTimeMillis();
                JSONArray plan = liste(o, "plan"), reste = new JSONArray(), file = liste(o, "reponses");
                for (int i = 0; i < plan.length(); i++) if (!groupe.equals(plan.getJSONObject(i).optString("groupe"))) reste.put(plan.getJSONObject(i));
                if ("Reportée".equals(action) && r != null)
                    reste.put(new JSONObject(r.toString()).put("id", groupe + "#2").put("a", maintenant + minutes * 60000L).put("titre", t.optString("reporte")).put("actions", "sansReport"));
                file.put(new JSONObject().put("groupe", groupe).put("action", action).put("minutes", minutes).put("le", maintenant));
                affichees.remove(groupe);
                o.put("plan", reste).put("reponses", file).put("affichees", affichees);
                ecrire(c, o);
            } catch (JSONException e) {
                Log.w(TAG, "reponse invalide");
            }
            gestionnaire(c).cancel(groupe, 1);
            tirer(c);
        }
        CarnetNatifPlugin.signalerReponse();
    }

    static JSONArray reponses(Context c) {
        synchronized (VERROU) {
            return liste(lire(c), "reponses");
        }
    }

    static void acquitter(Context c, int nombre) throws JSONException {
        synchronized (VERROU) {
            JSONObject o = lire(c);
            JSONArray file = liste(o, "reponses"), reste = new JSONArray();
            for (int i = nombre; i < file.length(); i++) reste.put(file.get(i));
            o.put("reponses", reste);
            ecrire(c, o);
        }
    }

    static void toutRetirer(Context c) {
        synchronized (VERROU) {
            gestionnaire(c).cancelAll();
            alarme(c, Long.MAX_VALUE);
        }
    }
}
