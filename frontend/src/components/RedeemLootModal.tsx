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
import {
  redeemInventoryItem,
  updateLootRedemptionApi,
  uploadPolaroid,
} from "../api/client";
import { theme } from "../theme";
import type { InventoryItemOut } from "../types/api";
import { PolaroidPreviewOverlay } from "./PolaroidPreviewOverlay";

interface Props {
  visible: boolean;
  campaignId: string;
  item: InventoryItemOut | null;
  mode: "redeem" | "edit";
  onClose: () => void;
  onSuccess: (item: InventoryItemOut) => void;
}

export const RedeemLootModal: React.FC<Props> = ({
  visible,
  campaignId,
  item,
  mode,
  onClose,
  onSuccess,
}) => {
  const [note, setNote] = useState("");
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [compressedUri, setCompressedUri] = useState<string | null>(null);
  const [existingPolaroidUrl, setExistingPolaroidUrl] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{
    originalUri: string;
    compressedUri: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);

  useEffect(() => {
    if (visible && item) {
      setNote(mode === "edit" ? item.redemption_note || "" : "");
      setExistingPolaroidUrl(
        mode === "edit"
          ? item.redemption_polaroid_url || item.redemption_original_local_uri || null
          : null
      );
      setOriginalUri(null);
      setCompressedUri(null);
      setPendingPhoto(null);
    }
  }, [visible, item?.id, mode, item?.redemption_note, item?.redemption_polaroid_url, item?.redemption_original_local_uri]);

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const resetAndClose = () => {
    setNote("");
    setOriginalUri(null);
    setCompressedUri(null);
    setExistingPolaroidUrl(null);
    setPendingPhoto(null);
    setPickingImage(false);
    onClose();
  };

  const pickImage = async (fromCamera: boolean) => {
    if (pickingImage) return;
    setPickingImage(true);

    try {
      await sleep(250);

      let perm = fromCamera
        ? await ImagePicker.getCameraPermissionsAsync()
        : await ImagePicker.getMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        perm = fromCamera
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (perm.granted) {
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
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];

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
    if (!item) return;
    setSubmitting(true);
    try {
      let polaroidUrl: string | undefined;
      if (compressedUri) {
        polaroidUrl = await uploadPolaroid(campaignId, compressedUri);
      }

      if (mode === "edit") {
        const res = await updateLootRedemptionApi(campaignId, item.id, {
          note: note.trim(),
          polaroid_url: polaroidUrl,
          original_local_uri: originalUri || undefined,
        });
        resetAndClose();
        onSuccess(res);
      } else {
        const res = await redeemInventoryItem(campaignId, item.id, {
          note: note.trim() || undefined,
          polaroid_url: polaroidUrl,
          original_local_uri: originalUri || undefined,
          client_completed_at: new Date().toISOString(),
        });
        resetAndClose();
        onSuccess(res);
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        (mode === "edit"
          ? "Einlösung konnte nicht aktualisiert werden."
          : "Loot konnte nicht eingelöst werden.");
      Alert.alert("Hinweis", msg);
    } finally {
      setSubmitting(false);
    }
  };

  const titleLabel = item
    ? `${item.loot_icon_snapshot ? `${item.loot_icon_snapshot} ` : "🎁 "}${item.loot_title_snapshot}`
    : "";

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
          questTitle={titleLabel}
          onAccept={() => {
            setOriginalUri(pendingPhoto.originalUri);
            setCompressedUri(pendingPhoto.compressedUri);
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
              {mode === "edit" ? "Loot-Einlösung bearbeiten" : "Loot bei der Gruppe einlösen"}
            </Text>
            <Text style={styles.lootTitle}>{titleLabel}</Text>
            {item?.loot_description_snapshot ? (
              <Text style={styles.lootDesc}>{item.loot_description_snapshot}</Text>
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
                        })
                      }
                    >
                      <Image source={{ uri: compressedUri }} style={styles.previewImg} />
                    </Pressable>
                    <Pressable
                      style={styles.removePhoto}
                      onPress={() => {
                        setCompressedUri(null);
                        setOriginalUri(null);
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
              <Text style={styles.hint}>
                Foto & Notiz sind optional – halte die Einlösung als Polaroid für den Reise-Feed fest!
              </Text>
            )}

            <TextInput
              style={styles.input}
              placeholder="Wie & wo wurde der Loot eingelöst? (optional)..."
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
                    {mode === "edit" ? "Speichern" : "🎁 Einlösung protokollieren"}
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
    color: theme.colors.gold,
    letterSpacing: 0.8,
  },
  lootTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  lootDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    lineHeight: 18,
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
    backgroundColor: theme.colors.gold,
    alignItems: "center",
  },
  submitText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
});
