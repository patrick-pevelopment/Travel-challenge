import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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

interface Props {
  visible: boolean;
  campaignId: string;
  quest: QuestOut | null;
  mode: "complete" | "edit";
  onClose: () => void;
  onSuccess: (res: QuestCompleteResponse | null, queuedOffline: boolean) => void;
}

export const CompleteQuestModal: React.FC<Props> = ({
  visible,
  campaignId,
  quest,
  mode,
  onClose,
  onSuccess,
}) => {
  const [note, setNote] = useState("");
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [compressedUri, setCompressedUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetAndClose = () => {
    setNote("");
    setOriginalUri(null);
    setCompressedUri(null);
    onClose();
  };

  const pickImage = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      Alert.alert("Berechtigung benötigt", "Bitte erlaube den Zugriff auf Kamera oder Galerie.");
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });

    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setOriginalUri(asset.uri);

    // Client-side compression: max 1200px width/height, JPEG 75% (fast upload in Japan!)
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
    setCompressedUri(manipulated.uri);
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
        });
        resetAndClose();
        onSuccess(res, false);
      } else {
        const res = await completeQuestApi(campaignId, quest.id, {
          note: note.trim() || undefined,
          polaroid_url: polaroidUrl,
          original_local_uri: originalUri || undefined,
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
    <Modal visible={visible} animationType="slide" transparent onRequestClose={resetAndClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.heading}>
            {mode === "edit" ? "Polaroid & Notiz bearbeiten" : "Quest abschließen"}
          </Text>
          <Text style={styles.questTitle}>{quest?.title}</Text>

          <View style={styles.photoRow}>
            <Pressable style={styles.photoBtn} onPress={() => pickImage(true)}>
              <Text style={styles.photoBtnText}>📸 Kamera</Text>
            </Pressable>
            <Pressable style={styles.photoBtn} onPress={() => pickImage(false)}>
              <Text style={styles.photoBtnText}>🖼️ Galerie</Text>
            </Pressable>
          </View>

          {compressedUri ? (
            <View style={styles.previewBox}>
              <Image source={{ uri: compressedUri }} style={styles.previewImg} />
              <Pressable
                style={styles.removePhoto}
                onPress={() => {
                  setCompressedUri(null);
                  setOriginalUri(null);
                }}
              >
                <Text style={styles.removePhotoText}>✕ Foto entfernen</Text>
              </Pressable>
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
