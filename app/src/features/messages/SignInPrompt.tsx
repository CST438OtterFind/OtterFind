import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "./colors";

/** What the messaging pages show when nobody is signed in, since every message belongs to an account. */
export function SignInPrompt() {
  const router = useRouter();

  return (
    <View style={styles.center}>
      <Text style={styles.title}>Sign in to see your messages</Text>
      <Text style={styles.text}>Your conversations about lost and found posts show up here once you sign in.</Text>
      <Pressable accessibilityRole="button" onPress={() => router.replace("/")} style={styles.button}>
        <Text style={styles.buttonText}>Go to sign-in</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", flex: 1, gap: 12, justifyContent: "center", padding: 24 },
  title: { color: colors.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  text: { color: colors.secondary, fontSize: 14, maxWidth: 320, textAlign: "center" },
  button: { borderColor: colors.navy, borderRadius: 8, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  buttonText: { color: colors.navy, fontSize: 14, fontWeight: "600" },
});
