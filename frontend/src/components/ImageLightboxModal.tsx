import React from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../theme";

interface Props {
  visible: boolean;
  imageUri: string | null;
  title?: string | null;
  subtitle?: string | null;
  note?: string | null;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<Props> = ({
  visible,
  imageUri,
  title,
  subtitle,
  note,
  onClose,
}) => {
  if (!imageUri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={12}>
          <Text style={styles.closeText}>✕ Schließen</Text>
        </Pressable>

        <Pressable style={styles.imageArea} onPress={onClose}>
          <Image source={{ uri: imageUri }} style={styles.fullImage} resizeMode="contain" />
        </Pressable>

        {(title || subtitle || note) && (
          <View style={styles.captionBox}>
            {title ? <Text style={styles.title}>{title}</Text> : null}
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {note ? <Text style={styles.note}>„{note}“</Text> : null}
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(12, 17, 24, 0.94)",
    justifyContent: "space-between",
    paddingVertical: 42,
    paddingHorizontal: 16,
  },
  closeBtn: {
    alignSelf: "flex-end",
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  closeText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
  imageArea: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 12,
  },
  fullImage: {
    width: "100%",
    height: "100%",
  },
  captionBox: {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: theme.radius.md,
    padding: 12,
    gap: 4,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  subtitle: {
    color: "rgba(255, 255, 255, 0.72)",
    fontSize: 12.5,
    fontWeight: "600",
  },
  note: {
    color: "#F3EFE8",
    fontSize: 14,
    fontStyle: "italic",
    marginTop: 2,
  },
});
