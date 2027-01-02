import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { completeQuestApi, updateCompletionApi, uploadPolaroid } from "../api/client";
import { enqueueOfflineCompletion } from "../offline/db";
import { theme } from "../theme";
import type { QuestCompleteResponse, QuestOut } from "../types/api";
import { extractGpsFromExif, formatCoordinates, type ExifGpsCoords } from "../utils/exifGps";
import { PolaroidPreviewOverlay } from "./PolaroidPreviewOverlay";

interface Props {
  visible: boolean;
  campaignId: string;
  quest: QuestOut | null;
  mode: "complete" | "edit";
  initialNote?: string | null;
  initialPolaroidUrl?: string | null;
  onClose: () => void;
  onSuccess: (res: QuestCompleteResponse | null, queuedOffline: boolean) => void;
}

export const CompleteQuestModal: React.FC<Props> = ({
  visible,
  campaignId,
  quest,
  mode,
  initialNote,
  initialPolaroidUrl,
  onClose,
  onSuccess,
}) => {
  const [note, setNote] = useState("");
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [compressedUri, setCompressedUri] = useState<string | null>(null);
  const [photoCoords, setPhotoCoords] = useState<ExifGpsCoords | null>(null);
  const [existingPolaroidUrl, setExistingPolaroidUrl] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{
    originalUri: string;
    compressedUri: string;
    coords: ExifGpsCoords | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);

  useEffect(() => {
    if (visible && quest) {
      setNote(mode === "edit" ? initialNote || "" : "");
      setExistingPolaroidUrl(mode === "edit" ? initialPolaroidUrl || null : null);
      setOriginalUri(null);
      setCompressedUri(null);
      setPhotoCoords(null);
      setPendingPhoto(null);
    }
  }, [visible, quest?.id, mode, initialNote, initialPolaroidUrl]);

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const resetAndClose = () => {
    setNote("");
    setOriginalUri(null);
    setCompressedUri(null);
    setPhotoCoords(null);
    setExistingPolaroidUrl(null);
    setPendingPhoto(null);
    setPickingImage(false);
    onClose();
  };

  const pickImage = async (fromCamera: boolean) => {
    if (pickingImage) return;
    setPickingImage(true);

    try {
      // Temporarily hide the RN <Modal> so its native dialog window doesn't block
      // the system camera / picker Activity on Android or UIImagePickerController on iOS.
      await sleep(250);

      let perm = fromCamera
        ? await ImagePicker.getCameraPermissionsAsync()
        : await ImagePicker.getMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        perm = fromCamera
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (perm.granted) {
          // Give the OS permission dialog a moment to finish dismissing before launching the intent.
          await sleep(200);
        }
      }

      if (!perm.granted) {
        const buttons = perm.canAskAgain
          ? [{ text: "OK" }]
          : [
              { text: "Abbrechen", style: "cancel" as const },
              { text: "Einstellungen", onPress: () => Linking.openSettings() },
            ];
        Alert.alert(
          "Berechtigung benötigt",
          fromCamera
            ? "Bitte erlaube den Zugriff auf die Kamera in den App-Einstellungen."
            : "Bitte erlaube den Zugriff auf deine Galerie in den App-Einstellungen.",
          buttons
        );
        return;
      }

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9, exif: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9, exif: true });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const extractedCoords = extractGpsFromExif(
        asset.exif as Record<string, unknown> | null | undefined
      );

      // Client-side compression: max 1200px width/height, JPEG 75% (fast mobile upload)
      const resizeAction =
        asset.width && asset.height && Math.max(asset.width, asset.height) > 1200
          ? asset.width >= asset.height
            ? [{ resize: { width: 1200 } }]
            : [{ resize: { height: 1200 } }]
          : [];

      const manipulated = await ImageManipulator.manipulateAsync(asset.uri, resizeAction, {
        compress: 0.75,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      setPendingPhoto({
        originalUri: asset.uri,
        compressedUri: manipulated.uri,
        coords: extractedCoords,
      });
    } catch (err: any) {
      const detail = err?.message || "Unbekannter Fehler beim Öffnen der Kamera/Galerie.";
      Alert.alert(
        fromCamera ? "Kamera konnte nicht geöffnet werden" : "Galerie konnte nicht geöffnet werden",
        detail
      );
    } finally {
      setPickingImage(false);
    }
  };

  const handleSubmit = async () => {
    if (!quest) return;
    setSubmitting(true);
    try {
      let polaroidUrl: string | undefined;
      if (compressedUri) {
        polaroidUrl = await uploadPolaroid(campaignId, compressedUri);
      }

      if (mode === "edit") {
        const res = await updateCompletionApi(campaignId, quest.id, {
          note: note.trim() || undefined,
          polaroid_url: polaroidUrl,
          original_local_uri: originalUri || undefined,
          completed_lat: photoCoords?.lat,
          completed_lng: photoCoords?.lng,
        });
        resetAndClose();
        onSuccess(res, false);
      } else {
        const res = await completeQuestApi(campaignId, quest.id, {
          note: note.trim() || undefined,
          polaroid_url: polaroidUrl,
          original_local_uri: originalUri || undefined,
          completed_lat: photoCoords?.lat,
          completed_lng: photoCoords?.lng,
        });
        resetAndClose();
        onSuccess(res, false);
      }
    } catch (err: any) {
      // If network error during completion, queue offline in SQLite!
      const isNetworkErr = !err?.response;
      if (mode === "complete" && isNetworkErr) {
        await enqueueOfflineCompletion({
          campaignId,
          questId: quest.id,
          note: note.trim() || undefined,
          compressedLocalUri: compressedUri || undefined,
          originalLocalUri: originalUri || undefined,
          completedLat: photoCoords?.lat,
          completedLng: photoCoords?.lng,
        });
        resetAndClose();
        onSuccess(null, true);
      } else {
        const msg = err?.response?.data?.detail || "Quest konnte nicht abgeschlossen werden.";
        Alert.alert("Hinweis", msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible && !pickingImage}
      animationType={pendingPhoto ? "fade" : "slide"}
      transparent
      onRequestClose={pendingPhoto ? () => setPendingPhoto(null) : resetAndClose}
    >
      {pendingPhoto ? (
        <PolaroidPreviewOverlay
          key={pendingPhoto.compressedUri}
          imageUri={pendingPhoto.compressedUri}
          questTitle={quest?.title}
          onAccept={() => {
            setOriginalUri(pendingPhoto.originalUri);
            setCompressedUri(pendingPhoto.compressedUri);
            setPhotoCoords(pendingPhoto.coords);
            setPendingPhoto(null);
          }}
          onDiscard={() => setPendingPhoto(null)}
          onPickCamera={() => pickImage(true)}
          onPickGallery={() => pickImage(false)}
          disabled={pickingImage || submitting}
        />
      ) : (
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.heading}>
              {mode === "edit" ? "Polaroid & Notiz bearbeiten" : "Quest abschließen"}
            </Text>
            <Text style={styles.questTitle}>{quest?.title}</Text>
            {mode === "complete" && quest && (quest.target_count || 1) > 1 ? (
              <Text style={styles.hint}>
                🎯 Ziel erreicht: {quest.target_count} / {quest.target_count}
                {quest.progress_unit ? ` ${quest.progress_unit}` : ""} – jetzt abschließen & XP sichern!
              </Text>
            ) : null}

            <View style={styles.photoRow}>
              <Pressable
                style={styles.photoBtn}
                onPress={() => pickImage(true)}
                disabled={pickingImage || submitting}
              >
                <Text style={styles.photoBtnText}>Kamera</Text>
              </Pressable>
              <Pressable
                style={styles.photoBtn}
                onPress={() => pickImage(false)}
                disabled={pickingImage || submitting}
              >
                <Text style={styles.photoBtnText}>Galerie</Text>
              </Pressable>
            </View>

            {compressedUri || existingPolaroidUrl ? (
              <View style={styles.previewBox}>
                {compressedUri ? (
                  <>
                    <Pressable
                      onPress={() =>
                        setPendingPhoto({
                          originalUri: originalUri || compressedUri,
                          compressedUri,
                          coords: photoCoords,
                        })
                      }
                    >
                      <Image source={{ uri: compressedUri }} style={styles.previewImg} />
                    </Pressable>
                    {photoCoords ? (
                      <View style={styles.gpsBadgeRow}>
                        <Text style={styles.gpsBadgeText}>
                          📍 Foto-Standort erkannt ({formatCoordinates(photoCoords.lat, photoCoords.lng)})
                        </Text>
                        <Pressable onPress={() => setPhotoCoords(null)} hitSlop={8}>
                          <Text style={styles.gpsClearText}>Entfernen</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Text style={styles.gpsMissingText}>
                        ℹ️ Keine GPS-Daten in den Foto-EXIF-Infos gefunden
                      </Text>
                    )}
                    <Pressable
                      style={styles.removePhoto}
                      onPress={() => {
                        setCompressedUri(null);
                        setOriginalUri(null);
                        setPhotoCoords(null);
                      }}
                    >
                      <Text style={styles.removePhotoText}>✕ Foto entfernen</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Image
                      source={{ uri: existingPolaroidUrl || undefined }}
                      style={styles.previewImg}
                      resizeMode="cover"
                    />
                    <View style={styles.removePhoto}>
                      <Text style={styles.existingPhotoHint}>
                        Aktuelles Polaroid – oben neues Foto wählen zum Ersetzen
                      </Text>
                    </View>
                  </>
                )}
              </View>
            ) : (
              <Text style={styles.hint}>Foto & Notiz sind komplett optional – Erinnerungen statt Pflicht!</Text>
            )}

            <TextInput
              style={styles.input}
              placeholder="Kurze Notiz / Erinnerung (optional)..."
              placeholderTextColor={theme.colors.inkMuted}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
            />

            <View style={styles.actions}>
              <Pressable style={styles.cancelBtn} onPress={resetAndClose} disabled={submitting}>
                <Text style={styles.cancelText}>Abbrechen</Text>
              </Pressable>
              <Pressable style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitText}>
                    {mode === "edit" ? "Speichern" : `Abschließen (+${quest?.potential_xp_for_me ?? quest?.base_xp ?? 0} XP)`}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
  },
  heading: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    color: theme.colors.primary,
    letterSpacing: 0.8,
  },
  questTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  photoRow: {
    flexDirection: "row",
    gap: 10,
  },
  photoBtn: {
    flex: 1,
    backgroundColor: theme.colors.surfaceAlt,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    alignItems: "center",
  },
  photoBtnText: {
    fontWeight: "700",
    color: theme.colors.ink,
  },
  previewBox: {
    borderRadius: theme.radius.md,
    overflow: "hidden",
    backgroundColor: theme.colors.polaroidBg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  previewImg: {
    width: "100%",
    height: 180,
  },
  removePhoto: {
    padding: 8,
    alignItems: "center",
  },
  removePhotoText: {
    color: theme.colors.danger,
    fontWeight: "700",
    fontSize: 12,
  },
  gpsBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: theme.colors.accentSoft,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  gpsBadgeText: {
    flex: 1,
    color: theme.colors.accent,
    fontWeight: "700",
    fontSize: 12,
  },
  gpsClearText: {
    color: theme.colors.inkMuted,
    fontWeight: "700",
    fontSize: 11.5,
  },
  gpsMissingText: {
    paddingHorizontal: 10,
    paddingTop: 6,
    color: theme.colors.inkMuted,
    fontSize: 11.5,
  },
  existingPhotoHint: {
    color: theme.colors.inkMuted,
    fontWeight: "600",
    fontSize: 12,
  },
  hint: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 12,
    minHeight: 74,
    textAlignVertical: "top",
    color: theme.colors.ink,
    backgroundColor: theme.colors.bg,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
  },
  cancelText: {
    color: theme.colors.ink,
    fontWeight: "700",
  },
  submitBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
  },
  submitText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
});
