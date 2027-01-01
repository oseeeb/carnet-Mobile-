package com.carnetsante.natif;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.List;

public class RecepteurAction extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (i.getData() == null) return;
        List<String> p = i.getData().getPathSegments();
        if (p.size() == 3) Rappels.repondre(c, p.get(0), p.get(1), Integer.parseInt(p.get(2)));
    }
}
