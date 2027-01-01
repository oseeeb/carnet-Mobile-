package com.carnetsante.natif;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class RecepteurAlarme extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Rappels.tirer(c);
    }
}
