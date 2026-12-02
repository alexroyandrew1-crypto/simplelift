package com.simplelift.garmin;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.CapabilityClient;
import com.google.android.gms.wearable.CapabilityInfo;
import com.google.android.gms.wearable.DataClient;
import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.MessageClient;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.PutDataRequest;
import com.google.android.gms.wearable.Wearable;
import androidx.wear.remote.interactions.RemoteActivityHelper;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Phone side of the Wear OS data layer. Messages are instant while both apps
 * are open. A data item is the copy the other side reads after a restart or
 * when the radios come back in range. The server remains the fallback.
 */
public final class WearBridge {
    static final String TAG = "WearBridge";
    static final String PATH = "/simplelift/msg";
    static final String DATA = "/simplelift/live";
    static final String WATCH = "simplelift_wear";
    static final String PREFS = "simplelift_wear_bridge";
    static final String KEY_SEEN = "seenIds";
    static final int SEEN_MAX = 20;

    private final Context context;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final MessageClient.OnMessageReceivedListener messages;
    private final DataClient.OnDataChangedListener data;
    private final Listener listener;
    private final Runnable onStatus;
    private volatile boolean connected;

    WearBridge(Context context, Listener listener, Runnable onStatus) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        this.onStatus = onStatus;
        this.messages = event -> {
            if (event == null || !PATH.equals(event.getPath()) || event.getData() == null) return;
            connected = true;
            String json = new String(event.getData(), StandardCharsets.UTF_8);
            noteIncoming(json);
            listener.onJson(json);
            if (onStatus != null) onStatus.run();
        };
        this.data = this::onData;
    }

    boolean connected() { return connected; }

    void start() {
        try {
            Wearable.getMessageClient(context).addListener(messages);
            Wearable.getDataClient(context).addListener(data);
            Wearable.getCapabilityClient(context).addListener(this::onCapability, WATCH);
            refresh();
        } catch (Exception e) {
            Log.w(TAG, "listen", e);
        }
    }

    void refresh() {
        executor.execute(() -> {
            boolean up = false;
            try {
                CapabilityInfo info = Tasks.await(Wearable.getCapabilityClient(context)
                    .getCapability(WATCH, CapabilityClient.FILTER_REACHABLE));
                up = info.getNodes() != null && !info.getNodes().isEmpty();
            } catch (Exception e) {
                Log.w(TAG, "nodes", e);
            }
            if (up != connected) {
                connected = up;
                if (onStatus != null) onStatus.run();
                if (up) send("{\"t\":\"hello\",\"src\":\"p\"}");
            } else {
                connected = up;
            }
        });
    }

    void send(String json) {
        if (json == null || json.length() == 0) return;
        final String openId = newWorkoutId(json);
        executor.execute(() -> {
            try {
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                PutDataRequest request = PutDataRequest.create(DATA);
                request.setData(bytes);
                request.setUrgent();
                Tasks.await(Wearable.getDataClient(context).putDataItem(request));
                CapabilityInfo info = Tasks.await(Wearable.getCapabilityClient(context)
                    .getCapability(WATCH, CapabilityClient.FILTER_REACHABLE));
                Set<Node> nodes = info.getNodes();
                boolean up = nodes != null && !nodes.isEmpty();
                if (up != connected) {
                    connected = up;
                    if (onStatus != null) onStatus.run();
                }
                if (nodes == null) return;
                for (Node node : nodes) {
                    Tasks.await(Wearable.getMessageClient(context).sendMessage(node.getId(), PATH, bytes));
                }
                if (openId != null) for (Node node : nodes) openOnWatch(node, openId, json);
            } catch (Exception e) {
                Log.w(TAG, "send", e);
            }
        });
    }

    /**
     * Id of a workout the phone just started: a live snapshot from the phone (src p), not finished or
     * dropped, with an id this phone has not opened on the watch before. Watch-started ids are marked
     * seen when they arrive, so the watch is never re-launched for its own workout.
     */
    String newWorkoutId(String json) {
        try {
            JSONObject o = new JSONObject(json);
            if (!"snap".equals(o.optString("t")) || !"p".equals(o.optString("src"))) return null;
            if (o.optInt("fin") != 0 || o.optInt("drop") != 0) return null;
            String id = o.optString("id", "");
            if (id.length() == 0 || seen(id)) return null;
            markSeen(id);
            return id;
        } catch (Exception e) {
            return null;
        }
    }

    void noteIncoming(String json) {
        try {
            JSONObject o = new JSONObject(json);
            if ("snap".equals(o.optString("t")) && o.optString("id", "").length() > 0) markSeen(o.optString("id"));
        } catch (Exception e) {
            // not JSON: nothing to remember
        }
    }

    private SharedPreferences prefs() { return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    synchronized boolean seen(String id) {
        String all = prefs().getString(KEY_SEEN, "");
        for (String s : all.split("\\n")) if (s.equals(id)) return true;
        return false;
    }

    synchronized void markSeen(String id) {
        if (seen(id)) return;
        String all = prefs().getString(KEY_SEEN, "");
        String[] parts = all.length() == 0 ? new String[0] : all.split("\\n");
        StringBuilder out = new StringBuilder(id);
        for (int i = 0; i < parts.length && i < SEEN_MAX - 1; i++) out.append('\n').append(parts[i]);
        prefs().edit().putString(KEY_SEEN, out.toString()).apply();
    }

    /** Launch the watch app on that node. If that fails, ask the watch to show its "Open" notice. */
    private void openOnWatch(Node node, String id, String json) {
        Intent intent = new Intent(Intent.ACTION_VIEW)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setData(Uri.parse("simplelift://workout/open?id=" + Uri.encode(id)));
        try {
            new RemoteActivityHelper(context, executor).startRemoteActivity(intent, node.getId()).get(10, TimeUnit.SECONDS);
            return;
        } catch (Exception e) {
            Log.w(TAG, "remote start", e);
        }
        try {
            String name = "";
            try { name = new JSONObject(json).optString("name", ""); } catch (Exception ignored) { }
            JSONObject open = new JSONObject();
            open.put("t", "open");
            open.put("id", id);
            open.put("name", name);
            open.put("src", "p");
            Tasks.await(Wearable.getMessageClient(context).sendMessage(node.getId(), PATH, open.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            Log.w(TAG, "open notice", e);
        }
    }

    private void onCapability(CapabilityInfo info) {
        boolean up = info != null && info.getNodes() != null && !info.getNodes().isEmpty();
        connected = up;
        if (onStatus != null) onStatus.run();
        if (up) send("{\"t\":\"hello\",\"src\":\"p\"}");
    }

    private void onData(DataEventBuffer events) {
        for (DataEvent event : events) {
            if (event.getType() != DataEvent.TYPE_CHANGED) continue;
            Uri uri = event.getDataItem().getUri();
            if (uri == null || !DATA.equals(uri.getPath())) continue;
            byte[] raw = event.getDataItem().getData();
            if (raw == null || raw.length == 0) continue;
            connected = true;
            String json = new String(raw, StandardCharsets.UTF_8);
            noteIncoming(json);
            listener.onJson(json);
            if (onStatus != null) onStatus.run();
        }
    }

    interface Listener {
        void onJson(String json);
    }
}
