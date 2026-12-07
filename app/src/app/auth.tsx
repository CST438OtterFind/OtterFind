import { Link, Redirect } from "expo-router";
import { Platform, StyleSheet, Text, View } from "react-native";

import { useGitHubLoginSession } from "@/features/auth/GitHubLoginProvider";
import { useSession } from "@/lib/session";

/** The popup lands here; _layout.tsx completes AuthSession and returns the result to the original window. */
export default function AuthCallback() {
  const { status } = useSession();
  const github = useGitHubLoginSession();
  const native = Platform.OS !== "web";
  const pending = status === "loading" || github.busy;
  // Android's browser hands the code to AuthSession while the router opens this screen.
  // Wait for the pending exchange to save the JWT, then return to the signed-in home page.
  if (native && status === "signedIn") return <Redirect href="/" />;
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>{!native || pending ? "Completing sign-in…" : "Sign-in not completed"}</Text>
      <Text style={styles.message}>{Platform.OS === "web"
        ? "This window should close automatically. If it stays open, return to the original OtterFind tab."
        : pending ? "Finishing GitHub sign-in. Please wait…"
        : "Return to the home page and try signing in again."}</Text>
      {native && github.error ? <Text role="alert" style={styles.error}>{github.error}</Text> : null}
      <Link href="/" style={styles.link}>Return to OtterFind</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 16, backgroundColor: "#F5F8F5" },
  title: { fontSize: 24, fontWeight: "700", color: "#17231D" },
  message: { maxWidth: 420, textAlign: "center", color: "#56645C", fontSize: 16, lineHeight: 24 },
  error: { color: "#8A0B20", textAlign: "center", fontSize: 16 },
  link: { color: "#0B5D43", fontSize: 16, textDecorationLine: "underline" },
});
