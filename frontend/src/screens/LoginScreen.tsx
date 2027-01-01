import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { devLogin, loginWithGoogle } from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { theme } from "../theme";

const ENABLE_DEV_LOGIN = process.env.EXPO_PUBLIC_ENABLE_DEV_LOGIN !== "false";

export const LoginScreen: React.FC = () => {
  const setSession = useAppStore((s) => s.setSession);
  const [loading, setLoading] = useState(false);
  const [devEmail, setDevEmail] = useState("patrick@travelquest.app");
  const [devName, setDevName] = useState("Patrick");

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      const { GoogleSignin } = await import("@react-native-google-signin/google-signin");
      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
      });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const signInResult = await GoogleSignin.signIn();
      const idToken = signInResult.data?.idToken;
      if (!idToken) {
        throw new Error("Kein Google ID-Token erhalten. Prüfe EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.");
      }
      const auth = await loginWithGoogle(idToken);
      await setSession(auth.access_token, auth.user);
    } catch (err: any) {
      Alert.alert(
        "Google-Anmeldung",
        err?.response?.data?.detail || err?.message || "Anmeldung fehlgeschlagen."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDevLogin = async () => {
    if (!devEmail.trim() || !devName.trim()) {
      Alert.alert("Hinweis", "Bitte E-Mail und Namen eingeben.");
      return;
    }
    setLoading(true);
    try {
      const auth = await devLogin(devEmail.trim(), devName.trim());
      await setSession(auth.access_token, auth.user);
    } catch (err: any) {
      Alert.alert(
        "Dev-Login fehlgeschlagen",
        err?.response?.data?.detail || "Backend nicht erreichbar. Läuft der FastAPI-Server?"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.container}
    >
      <View style={styles.hero}>
        <Text style={styles.logo}>⛩️</Text>
        <Text style={styles.title}>Travel Quest RPG</Text>
        <Text style={styles.subtitle}>
          Erinnerungen schaffen statt Foto-Spots abklappern.
        </Text>
      </View>

      <View style={styles.card}>
        <Pressable
          style={styles.googleBtn}
          onPress={handleGoogleSignIn}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.googleBtnText}>🔐 Mit Google anmelden</Text>
          )}
        </Pressable>

        {ENABLE_DEV_LOGIN && (
          <View style={styles.devBox}>
            <Text style={styles.devLabel}>Lokaler Entwickler-Login</Text>
            <TextInput
              style={styles.input}
              placeholder="Name (z. B. Patrick)"
              placeholderTextColor={theme.colors.inkMuted}
              value={devName}
              onChangeText={setDevName}
            />
            <TextInput
              style={styles.input}
              placeholder="E-Mail"
              placeholderTextColor={theme.colors.inkMuted}
              value={devEmail}
              onChangeText={setDevEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Pressable style={styles.devBtn} onPress={handleDevLogin} disabled={loading}>
              <Text style={styles.devBtnText}>Schnell-Login (Dev)</Text>
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg,
    justifyContent: "center",
    padding: 22,
  },
  hero: {
    alignItems: "center",
    marginBottom: 28,
  },
  logo: {
    fontSize: 60,
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: theme.colors.ink,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 6,
    maxWidth: 280,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 16,
  },
  googleBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 15,
    borderRadius: theme.radius.pill,
    alignItems: "center",
  },
  googleBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 15,
  },
  devBox: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 14,
    gap: 8,
  },
  devLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: theme.colors.bg,
    color: theme.colors.ink,
  },
  devBtn: {
    backgroundColor: theme.colors.ink,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    marginTop: 4,
  },
  devBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
