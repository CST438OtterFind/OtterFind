import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Redirect, router } from "expo-router";
import { MessagesHeader } from "@/features/messages/MessagesHeader";
import { ApiError, deleteAccount, updateDisplayName } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useProfile } from "./useProfile";

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** Your account: change your display name, or delete the account and everything you posted (PRD-1). */
export function AccountScreen() {
  const { status: sessionStatus, signOut } = useSession();
  const { profile, errorMessage, retry } = useProfile();
  const [typedName, setTypedName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (sessionStatus === "signedOut") return <Redirect href="/" />;

  const name = typedName ?? profile?.displayName ?? "";

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setProblem(null);
    try {
      const updated = await updateDisplayName(name);
      setTypedName(updated.displayName);
      setSaved(true);
    } catch (caught) {
      const message = caught instanceof ApiError ? (caught.fieldErrors[0]?.message ?? caught.message) : null;
      setProblem(message ?? "Something went wrong saving your name.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setProblem(null);
    try {
      await deleteAccount();
      await signOut();
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "Something went wrong deleting your account.");
    }
  };

  return (
    <View style={styles.screen}>
      <MessagesHeader title="Account" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!profile && !errorMessage ? <ActivityIndicator color="#112E51" /> : null}
        {!profile && errorMessage ? (
          <>
            <Text role="alert" style={styles.error}>
              {errorMessage}
            </Text>
            <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </>
        ) : null}

        {profile ? (
          <>
            {profile.email ? <Text style={styles.detail}>{profile.email}</Text> : null}
            <Text style={styles.label}>Display name</Text>
            <TextInput accessibilityLabel="Display name" value={name} onChangeText={setTypedName} maxLength={60} style={styles.input} />
            <Pressable accessibilityRole="button" disabled={saving} onPress={() => void save()} style={styles.button}>
              <Text style={styles.buttonText}>{saving ? "Saving…" : "Save name"}</Text>
            </Pressable>
            {saved ? <Text style={styles.detail}>Saved.</Text> : null}

            {confirming ? (
              <View style={styles.confirm}>
                <Text style={styles.detail}>This removes your account, your posts and your messages. It can't be undone.</Text>
                <Pressable accessibilityRole="button" onPress={() => void remove()} style={styles.dangerButton}>
                  <Text style={styles.dangerButtonText}>Yes, delete my account</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setConfirming(false)} style={styles.button}>
                  <Text style={styles.buttonText}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={[styles.dangerButton, styles.confirm]}>
                <Text style={styles.dangerButtonText}>Delete account</Text>
              </Pressable>
            )}
            {problem ? (
              <Text role="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: "#FFFFFF", flex: 1 },
  content: { gap: 8, padding: 16 },
  label: { color: "#112E51", fontSize: 14, fontWeight: "600" },
  detail: { color: "#3C4A57", fontSize: 15 },
  input: { borderColor: "#6B7985", borderRadius: 8, borderWidth: 1, color: "#112E51", fontSize: 15, paddingHorizontal: 12, paddingVertical: 8 },
  button: { alignSelf: "flex-start", borderColor: "#112E51", borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  buttonText: { color: "#112E51", fontSize: 14, fontWeight: "600" },
  confirm: { gap: 8, marginTop: 24 },
  dangerButton: { alignSelf: "flex-start", borderColor: "#8A0B20", borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  dangerButtonText: { color: "#8A0B20", fontSize: 14, fontWeight: "600" },
  error: { backgroundColor: "#FBE9EC", borderRadius: 8, color: "#8A0B20", fontSize: 14, padding: 10 },
});
