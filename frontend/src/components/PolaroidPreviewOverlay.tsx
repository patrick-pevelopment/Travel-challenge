import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { theme } from "../theme";

interface Props {
  imageUri: string;
  questTitle?: string;
  onAccept: () => void;
  onDiscard: () => void;
  onPickCamera: () => void;
  onPickGallery: () => void;
  disabled?: boolean;
}

export const PolaroidPreviewOverlay: React.FC<Props> = ({
  imageUri,
  questTitle,
  onAccept,
  onDiscard,
  onPickCamera,
  onPickGallery,
  disabled = false,
}) => {
  const { width, height } = useWindowDimensions();
  const [showReplaceOptions, setShowReplaceOptions] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const translateY = useRef(new Animated.Value(height * 0.72)).current;
  const scale = useRef(new Animated.Value(0.8)).current;
  const rotateVal = useRef(new Animated.Value(1)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  const photoOpacity = useRef(new Animated.Value(0.35)).current;
  const controlsOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setShowReplaceOptions(false);
    setIsClosing(false);

    translateY.setValue(height * 0.72);
    scale.setValue(0.8);
    rotateVal.setValue(1);
    cardOpacity.setValue(0);
    photoOpacity.setValue(0.35);
    controlsOpacity.setValue(0);

    const anim = Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        tension: 44,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.spring(rotateVal, {
        toValue: 0,
        tension: 40,
        friction: 7,
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(photoOpacity, {
        toValue: 1,
        duration: 460,
        delay: 120,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 240,
        delay: 240,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    anim.start();
    return () => anim.stop();
  }, [imageUri, height, translateY, scale, rotateVal, cardOpacity, photoOpacity, controlsOpacity]);

  const handleAccept = () => {
    if (disabled || isClosing) return;
    setIsClosing(true);
    setShowReplaceOptions(false);

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 36,
        duration: 190,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 0.9,
        duration: 190,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onAccept();
    });
  };

  const handleDiscard = () => {
    if (disabled || isClosing) return;
    setIsClosing(true);
    setShowReplaceOptions(false);

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: height * 0.55,
        duration: 210,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 0,
        duration: 190,
        useNativeDriver: true,
      }),
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onDiscard();
    });
  };

  const rotate = rotateVal.interpolate({
    inputRange: [0, 1],
    outputRange: ["-3.5deg", "10deg"],
  });

  const polaroidWidth = Math.min(width - 48, 340);

  return (
    <View style={styles.overlay}>
      <View style={styles.stage}>
        <Animated.View
          style={[
            styles.polaroidOuter,
            {
              width: polaroidWidth,
              opacity: cardOpacity,
              transform: [{ translateY }, { scale }, { rotate }],
            },
          ]}
        >
          <Pressable
            onPress={() => {
              if (!disabled && !isClosing) {
                setShowReplaceOptions((prev) => !prev);
              }
            }}
            style={({ pressed }) => [styles.polaroidCard, pressed && styles.polaroidPressed]}
            accessibilityRole="button"
            accessibilityLabel="Polaroid-Foto. Tippen zum Ändern oder Neuaufnehmen."
          >
            <View style={styles.photoFrame}>
              <Animated.Image
                source={{ uri: imageUri }}
                style={[styles.photo, { opacity: photoOpacity }]}
                resizeMode="cover"
              />
            </View>

            <View style={styles.chin}>
              {questTitle ? (
                <Text style={styles.caption} numberOfLines={2}>
                  {questTitle}
                </Text>
              ) : null}
              <Text style={styles.tapHint}>📷 Tippe auf das Foto zum Ändern</Text>
            </View>
          </Pressable>
        </Animated.View>

        <Animated.View style={[styles.actionsWrap, { opacity: controlsOpacity }]}>
          <Pressable
            style={styles.acceptBtn}
            onPress={handleAccept}
            disabled={disabled || isClosing}
          >
            <Text style={styles.acceptBtnText}>✓ Foto akzeptieren</Text>
          </Pressable>

          <Pressable
            style={styles.discardBtn}
            onPress={handleDiscard}
            disabled={disabled || isClosing}
          >
            <Text style={styles.discardBtnText}>Verwerfen</Text>
          </Pressable>
        </Animated.View>
      </View>

      {showReplaceOptions && (
        <Pressable
          style={styles.replaceBackdrop}
          onPress={() => setShowReplaceOptions(false)}
        >
          <Pressable style={styles.replaceSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.replaceTitle}>Foto ändern</Text>
            <Text style={styles.replaceSubtitle}>
              Möchtest du ein neues Foto aufnehmen oder ein anderes aus der Galerie wählen?
            </Text>

            <View style={styles.replaceButtons}>
              <Pressable
                style={styles.replaceOptionBtn}
                onPress={() => {
                  setShowReplaceOptions(false);
                  onPickCamera();
                }}
                disabled={disabled}
              >
                <Text style={styles.replaceOptionText}>📸 Neues Foto machen</Text>
              </Pressable>

              <Pressable
                style={styles.replaceOptionBtn}
                onPress={() => {
                  setShowReplaceOptions(false);
                  onPickGallery();
                }}
                disabled={disabled}
              >
                <Text style={styles.replaceOptionText}>🖼️ Anderes Bild wählen</Text>
              </Pressable>

              <Pressable
                style={styles.replaceCancelBtn}
                onPress={() => setShowReplaceOptions(false)}
              >
                <Text style={styles.replaceCancelText}>Abbrechen</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(24, 34, 47, 0.82)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  stage: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 28,
  },
  polaroidOuter: {
    shadowColor: "#000000",
    shadowOpacity: 0.36,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  polaroidCard: {
    backgroundColor: theme.colors.polaroidBg,
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E8E0D2",
  },
  polaroidPressed: {
    opacity: 0.96,
  },
  photoFrame: {
    width: "100%",
    aspectRatio: 4 / 3,
    backgroundColor: "#1F1D1B",
    borderRadius: 2,
    overflow: "hidden",
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  chin: {
    paddingTop: 14,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 6,
    minHeight: 54,
    justifyContent: "center",
  },
  caption: {
    fontSize: 16,
    fontWeight: "700",
    fontStyle: "italic",
    color: theme.colors.ink,
    textAlign: "center",
  },
  tapHint: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.inkMuted,
  },
  actionsWrap: {
    width: "100%",
    maxWidth: 320,
    alignItems: "center",
    gap: 10,
  },
  acceptBtn: {
    width: "100%",
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  acceptBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 15,
  },
  discardBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: theme.radius.pill,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
  },
  discardBtnText: {
    color: "#F6F3EC",
    fontWeight: "700",
    fontSize: 13.5,
  },
  replaceBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 34, 0.55)",
    justifyContent: "flex-end",
  },
  replaceSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  replaceTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  replaceSubtitle: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    marginBottom: 4,
  },
  replaceButtons: {
    gap: 10,
  },
  replaceOptionBtn: {
    backgroundColor: theme.colors.surfaceAlt,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    alignItems: "center",
  },
  replaceOptionText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  replaceCancelBtn: {
    paddingVertical: 12,
    alignItems: "center",
  },
  replaceCancelText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
});
