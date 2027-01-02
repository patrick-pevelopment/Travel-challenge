import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  UIManager,
  View,
} from "react-native";
import type { WebView as WebViewType, WebViewMessageEvent } from "react-native-webview";
import { theme } from "../theme";
import type { FeedEventOut } from "../types/api";
import { useBackHandler } from "../utils/backNavigation";
import { formatCoordinates } from "../utils/exifGps";
import { PolaroidCard } from "./PolaroidCard";

let cachedNativeWebView: React.ComponentType<any> | null | undefined;

function getNativeWebViewComponent(): React.ComponentType<any> | null {
  if (Platform.OS === "web") return null;
  if (cachedNativeWebView !== undefined) return cachedNativeWebView;
  try {
    // Guard before requiring react-native-webview: its top-level module calls
    // TurboModuleRegistry.getEnforcing("RNCWebViewModule"), which crashes OTA
    // bundles running on older APK builds that do not include react-native-webview.
    const hasTurboModule = Boolean(TurboModuleRegistry.get?.("RNCWebViewModule"));
    const hasViewManager = Boolean(UIManager.getViewManagerConfig?.("RNCWebView"));
    if (!hasTurboModule && !hasViewManager) {
      cachedNativeWebView = null;
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require("react-native-webview");
    cachedNativeWebView = mod?.WebView || mod?.default || null;
    return cachedNativeWebView ?? null;
  } catch {
    cachedNativeWebView = null;
    return null;
  }
}

interface Props {
  events: FeedEventOut[];
  focusedEventId?: string | null;
  onClearFocus?: () => void;
  onToggleReaction: (eventId: string, emoji: string) => void;
  onOpenChapterRecap?: (chapterId: string) => void;
  onSwitchToList: () => void;
}

interface MapPinPayload {
  id: string;
  lat: number;
  lng: number;
  title: string;
  author: string;
  xp: number;
  photoUrl: string | null;
  frameColor: string;
  timestamp: string;
}

function buildLeafletHtml(pins: MapPinPayload[], initialFocusId: string | null): string {
  const safePinsJson = JSON.stringify(pins).replace(/</g, "\\u003c");
  const safeFocusJson = JSON.stringify(initialFocusId).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #F6F3EC;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .tq-pin-wrap {
      position: relative;
      width: 48px;
      height: 56px;
      display: flex;
      flex-direction: column;
      align-items: center;
      transition: transform 0.16s ease;
    }
    .tq-pin-wrap.selected {
      transform: scale(1.18);
      z-index: 1000 !important;
    }
    .tq-pin-circle {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: 3px solid #C84B31;
      background: #FFFDF9;
      box-shadow: 0 4px 12px rgba(24, 34, 47, 0.28);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      box-sizing: border-box;
    }
    .tq-pin-wrap.selected .tq-pin-circle {
      border-color: #1F6F5B;
      box-shadow: 0 0 0 4px rgba(31, 111, 91, 0.28), 0 6px 16px rgba(24, 34, 47, 0.34);
    }
    .tq-pin-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .tq-pin-tail {
      width: 0;
      height: 0;
      border-left: 7px solid transparent;
      border-right: 7px solid transparent;
      border-top: 10px solid #C84B31;
      margin-top: -2px;
    }
    .tq-pin-wrap.selected .tq-pin-tail {
      border-top-color: #1F6F5B;
    }
    .leaflet-control-attribution {
      font-size: 10px !important;
      background: rgba(246, 243, 236, 0.85) !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function() {
      const pins = ${safePinsJson};
      const initialFocusId = ${safeFocusJson};

      function postMsg(payload) {
        const str = JSON.stringify(payload);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(str);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(str, "*");
        }
      }

      if (typeof L === "undefined") {
        postMsg({ type: "error", message: "Leaflet konnte nicht geladen werden (keine Internetverbindung)." });
        return;
      }

      const map = L.map("map", {
        zoomControl: false,
        attributionControl: true
      });

      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        attribution: "&copy; OpenStreetMap &copy; CARTO",
        subdomains: "abcd",
        maxZoom: 19
      }).addTo(map);

      const markersById = {};
      const boundsPoints = [];
      let selectedId = null;

      function createPinIcon(pin, isSelected) {
        const inner = pin.photoUrl
          ? '<img src="' + pin.photoUrl.replace(/"/g, "&quot;") + '" alt="" />'
          : '<span>🎯</span>';
        return L.divIcon({
          className: "",
          html: '<div class="tq-pin-wrap' + (isSelected ? ' selected' : '') + '">'
            + '<div class="tq-pin-circle">' + inner + '</div>'
            + '<div class="tq-pin-tail"></div>'
            + '</div>',
          iconSize: [48, 56],
          iconAnchor: [24, 54]
        });
      }

      function setSelected(id) {
        if (selectedId && markersById[selectedId]) {
          const prev = markersById[selectedId];
          prev.marker.setIcon(createPinIcon(prev.pin, false));
          prev.marker.setZIndexOffset(0);
        }
        selectedId = id;
        if (id && markersById[id]) {
          const cur = markersById[id];
          cur.marker.setIcon(createPinIcon(cur.pin, true));
          cur.marker.setZIndexOffset(1000);
        }
      }

      // Route polyline in chronological order
      const routeCoords = pins.map(function(p) { return [p.lat, p.lng]; });
      const routeLine = routeCoords.length >= 2
        ? L.polyline(routeCoords, {
            color: "#C84B31",
            weight: 3,
            opacity: 0.65,
            dashArray: "7, 8"
          }).addTo(map)
        : null;

      pins.forEach(function(pin) {
        const marker = L.marker([pin.lat, pin.lng], {
          icon: createPinIcon(pin, false)
        }).addTo(map);

        marker.on("click", function(e) {
          if (e && e.originalEvent) {
            e.originalEvent.stopPropagation();
          }
          setSelected(pin.id);
          postMsg({ type: "select", eventId: pin.id });
        });

        markersById[pin.id] = { marker: marker, pin: pin };
        boundsPoints.push([pin.lat, pin.lng]);
      });

      map.on("click", function() {
        if (selectedId) {
          setSelected(null);
          postMsg({ type: "deselect" });
        }
      });

      window.fitAll = function() {
        if (boundsPoints.length === 1) {
          map.setView(boundsPoints[0], 14, { animate: true });
        } else if (boundsPoints.length > 1) {
          map.fitBounds(boundsPoints, { padding: [48, 48], maxZoom: 16, animate: true });
        }
      };

      window.focusEvent = function(eventId) {
        const entry = markersById[eventId];
        if (!entry) return;
        setSelected(eventId);
        map.setView([entry.pin.lat, entry.pin.lng], Math.max(map.getZoom() || 14, 15), { animate: true });
      };

      window.clearSelection = function() {
        setSelected(null);
      };

      window.setRouteVisible = function(visible) {
        if (!routeLine) return;
        if (visible) {
          if (!map.hasLayer(routeLine)) routeLine.addTo(map);
        } else {
          if (map.hasLayer(routeLine)) map.removeLayer(routeLine);
        }
      };

      if (initialFocusId && markersById[initialFocusId]) {
        const entry = markersById[initialFocusId];
        setSelected(initialFocusId);
        map.setView([entry.pin.lat, entry.pin.lng], 15);
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else if (boundsPoints.length > 1) {
        map.fitBounds(boundsPoints, { padding: [48, 48], maxZoom: 16 });
      } else {
        map.setView([35.6762, 139.6503], 5);
      }

      postMsg({ type: "ready" });
    })();
  </script>
</body>
</html>`;
}

export const QuestMapView: React.FC<Props> = ({
  events,
  focusedEventId,
  onClearFocus,
  onToggleReaction,
  onOpenChapterRecap,
  onSwitchToList,
}) => {
  const webViewRef = useRef<WebViewType | null>(null);
  const NativeWebView = useMemo(() => getNativeWebViewComponent(), []);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(focusedEventId || null);
  const [showRoute, setShowRoute] = useState(true);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);

  const geoEvents = useMemo(() => {
    return events
      .filter(
        (ev) =>
          ev.event_type === "quest_completed" &&
          typeof ev.completed_lat === "number" &&
          typeof ev.completed_lng === "number" &&
          Number.isFinite(ev.completed_lat) &&
          Number.isFinite(ev.completed_lng)
      )
      .sort((a, b) => new Date(a.synced_at).getTime() - new Date(b.synced_at).getTime());
  }, [events]);

  const eventsById = useMemo(() => {
    const map = new Map<string, FeedEventOut>();
    for (const ev of geoEvents) map.set(ev.id, ev);
    return map;
  }, [geoEvents]);

  const pinPayloads = useMemo<MapPinPayload[]>(
    () =>
      geoEvents.map((ev) => ({
        id: ev.id,
        lat: ev.completed_lat!,
        lng: ev.completed_lng!,
        title: ev.quest_title || "Quest abgeschlossen",
        author: ev.character_name,
        xp: ev.xp_awarded,
        photoUrl: ev.polaroid_url || null,
        frameColor: ev.frame_color || theme.colors.primary,
        timestamp: ev.synced_at,
      })),
    [geoEvents]
  );

  const html = useMemo(
    () => buildLeafletHtml(pinPayloads, focusedEventId || null),
    [pinPayloads, focusedEventId]
  );

  useEffect(() => {
    if (focusedEventId && eventsById.has(focusedEventId)) {
      setSelectedEventId(focusedEventId);
      webViewRef.current?.injectJavaScript(
        `window.focusEvent && window.focusEvent(${JSON.stringify(focusedEventId)}); true;`
      );
    }
  }, [focusedEventId, eventsById]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onWebMsg = (event: MessageEvent) => {
      if (typeof event.data !== "string") return;
      handleRawMessage(event.data);
    };
    window.addEventListener("message", onWebMsg);
    return () => window.removeEventListener("message", onWebMsg);
  }, []);

  const handleRawMessage = (raw: string) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === "ready") {
        setMapLoading(false);
        setMapError(null);
      } else if (msg.type === "error") {
        setMapLoading(false);
        setMapError(msg.message || "Karte konnte nicht geladen werden.");
      } else if (msg.type === "select" && typeof msg.eventId === "string") {
        setSelectedEventId(msg.eventId);
      } else if (msg.type === "deselect") {
        setSelectedEventId(null);
        onClearFocus?.();
      }
    } catch {
      // ignore malformed messages
    }
  };

  const handleWebViewMessage = (e: WebViewMessageEvent) => {
    handleRawMessage(e.nativeEvent.data);
  };

  const handleToggleRoute = () => {
    const next = !showRoute;
    setShowRoute(next);
    webViewRef.current?.injectJavaScript(
      `window.setRouteVisible && window.setRouteVisible(${next ? "true" : "false"}); true;`
    );
  };

  const handleFitAll = () => {
    webViewRef.current?.injectJavaScript(`window.fitAll && window.fitAll(); true;`);
  };

  const handleCloseSheet = () => {
    setSelectedEventId(null);
    onClearFocus?.();
    webViewRef.current?.injectJavaScript(`window.clearSelection && window.clearSelection(); true;`);
  };

  useBackHandler(() => {
    if (selectedEventId) {
      handleCloseSheet();
      return true;
    }
    return false;
  }, Boolean(selectedEventId));

  if (geoEvents.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>🗺️</Text>
          <Text style={styles.emptyTitle}>Noch keine Quests mit Foto-Standort</Text>
          <Text style={styles.emptyDesc}>
            Sobald jemand eine Quest mit einem Foto abschließt, das GPS-EXIF-Daten enthält, erscheinen die Orte automatisch als Pins auf eurer Reisekarte.
          </Text>
          <Pressable style={styles.backToListBtn} onPress={onSwitchToList}>
            <Text style={styles.backToListBtnText}>Zur Feed-Liste wechseln</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const selectedEvent = selectedEventId ? eventsById.get(selectedEventId) || null : null;

  if (Platform.OS !== "web" && !NativeWebView) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.fallbackContent}>
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>🗺️</Text>
          <Text style={styles.emptyTitle}>Interaktive Karte benötigt App-Update</Text>
          <Text style={styles.emptyDesc}>
            Deine installierte App-Version enthält noch kein natives WebView-Modul. Nach dem Installieren der nächsten APK erscheint hier die interaktive Reisekarte. Deine {geoEvents.length}{" "}
            {geoEvents.length === 1 ? "Quest-Ort" : "Quest-Orte"} kannst du schon jetzt direkt in Maps öffnen:
          </Text>
          <Pressable style={styles.backToListBtn} onPress={onSwitchToList}>
            <Text style={styles.backToListBtnText}>Zur Feed-Liste wechseln</Text>
          </Pressable>
        </View>

        {geoEvents.map((ev) => (
          <View key={ev.id} style={styles.fallbackPinCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fallbackPinTitle}>
                {ev.quest_title || "Quest abgeschlossen"}
              </Text>
              <Text style={styles.fallbackPinMeta}>
                {ev.character_name} · 📍 {formatCoordinates(ev.completed_lat!, ev.completed_lng!)}
              </Text>
            </View>
            <Pressable
              style={styles.openMapsBtn}
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps/search/?api=1&query=${ev.completed_lat},${ev.completed_lng}`
                ).catch(() => {})
              }
            >
              <Text style={styles.openMapsBtnText}>Maps ↗</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.mapWrap}>
        {Platform.OS === "web" ? (
          <iframe
            srcDoc={html}
            style={{ width: "100%", height: "100%", border: "none" }}
            title="Reisekarte"
          />
        ) : NativeWebView ? (
          <NativeWebView
            ref={webViewRef}
            originWhitelist={["*"]}
            source={{ html }}
            style={styles.webview}
            javaScriptEnabled
            domStorageEnabled
            onMessage={handleWebViewMessage}
            onLoadEnd={() => setMapLoading(false)}
            onError={() => {
              setMapLoading(false);
              setMapError("Kartenansicht konnte nicht geladen werden.");
            }}
          />
        ) : null}

        {/* Top Map Controls */}
        <View style={styles.topControls} pointerEvents="box-none">
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              📍 {geoEvents.length} {geoEvents.length === 1 ? "Quest-Ort" : "Quest-Orte"}
            </Text>
          </View>
          <View style={styles.controlBtns}>
            {geoEvents.length >= 2 ? (
              <Pressable
                style={[styles.controlBtn, showRoute && styles.controlBtnActive]}
                onPress={handleToggleRoute}
              >
                <Text style={[styles.controlBtnText, showRoute && styles.controlBtnTextActive]}>
                  Route
                </Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.controlBtn} onPress={handleFitAll}>
              <Text style={styles.controlBtnText}>Alle zeigen</Text>
            </Pressable>
          </View>
        </View>

        {mapLoading && Platform.OS !== "web" ? (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator color={theme.colors.primary} size="large" />
            <Text style={styles.loadingText}>Karte wird geladen…</Text>
          </View>
        ) : null}

        {mapError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{mapError}</Text>
          </View>
        ) : null}
      </View>

      {/* Selected Pin Detail Sheet */}
      {selectedEvent ? (
        <View style={styles.detailSheet}>
          <View style={styles.detailHeader}>
            <Text style={styles.detailCoords}>
              📍 {formatCoordinates(selectedEvent.completed_lat!, selectedEvent.completed_lng!)}
            </Text>
            <Pressable onPress={handleCloseSheet} style={styles.closeBtn} hitSlop={8}>
              <Text style={styles.closeBtnText}>✕ Schließen</Text>
            </Pressable>
          </View>
          <ScrollView
            style={styles.detailScroll}
            contentContainerStyle={styles.detailScrollContent}
          >
            <PolaroidCard
              event={selectedEvent}
              onToggleReaction={onToggleReaction}
              onOpenChapterRecap={onOpenChapterRecap}
            />
          </ScrollView>
        </View>
      ) : (
        <View style={styles.hintBar}>
          <Text style={styles.hintBarText}>
            Tippe auf einen Pin auf der Karte, um das Polaroid & Details anzuzeigen.
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  mapWrap: {
    flex: 1,
    position: "relative",
  },
  webview: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  topControls: {
    position: "absolute",
    top: 10,
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  countPill: {
    backgroundColor: "rgba(255, 253, 249, 0.94)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: "#18222F",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  countPillText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  controlBtns: {
    flexDirection: "row",
    gap: 6,
  },
  controlBtn: {
    backgroundColor: "rgba(255, 253, 249, 0.94)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: "#18222F",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  controlBtnActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  controlBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  controlBtnTextActive: {
    color: "#FFFFFF",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(246, 243, 236, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  loadingText: {
    color: theme.colors.inkMuted,
    fontWeight: "700",
    fontSize: 13,
  },
  errorBanner: {
    position: "absolute",
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: theme.colors.dangerSoft,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.danger,
  },
  errorText: {
    color: theme.colors.danger,
    fontWeight: "700",
    fontSize: 12.5,
    textAlign: "center",
  },
  hintBar: {
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  hintBarText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    fontWeight: "600",
  },
  detailSheet: {
    maxHeight: "54%",
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: "#18222F",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  detailCoords: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.accent,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
  },
  closeBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  detailScroll: {
    flexGrow: 0,
  },
  detailScrollContent: {
    padding: 12,
    paddingBottom: 18,
  },
  emptyWrap: {
    flex: 1,
    padding: 16,
    justifyContent: "center",
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 26,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyIcon: {
    fontSize: 44,
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
    textAlign: "center",
  },
  emptyDesc: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 20,
  },
  backToListBtn: {
    marginTop: 16,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
  },
  backToListBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13.5,
  },
  fallbackContent: {
    padding: 16,
    gap: 10,
    paddingBottom: 28,
  },
  fallbackPinCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  fallbackPinTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  fallbackPinMeta: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  openMapsBtn: {
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  openMapsBtnText: {
    color: theme.colors.accent,
    fontWeight: "800",
    fontSize: 12,
  },
});
