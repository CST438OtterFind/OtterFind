import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { CodeChallengeMethod, fetchDiscoveryAsync, makeRedirectUri, ResponseType, useAuthRequest, type DiscoveryDocument } from "expo-auth-session";
import * as Crypto from "expo-crypto";
import { ApiError, exchangeGoogleCode, exchangeGoogleIdToken } from "@/lib/api";
import { useSession } from "@/lib/session";

/** Appendix I §4.3: web uses code + PKCE; Android uses a native Google ID token. */
export function useGoogleLogin() {
  const { signIn } = useSession();
  const [state, setState] = useState(() => Crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<DiscoveryDocument | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const clientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const redirectUri = makeRedirectUri({ scheme: "otterfind", path: "auth" });

  useEffect(() => {
    if (!clientId || Platform.OS !== "web") return;
    let active = true;
    fetchDiscoveryAsync("https://accounts.google.com")
      .then((value) => { if (active) setDiscovery(value); })
      .catch(() => { if (active) setDiscoveryError("Can't prepare Google sign-in. Reload the page to try again."); });
    return () => { active = false; };
  }, [clientId]);

  const [request, , promptAsync] = useAuthRequest(
    {
      clientId: clientId || "unconfigured",
      scopes: ["openid", "email", "profile"],
      responseType: ResponseType.Code,
      usePKCE: true,
      codeChallengeMethod: CodeChallengeMethod.S256,
      state,
      redirectUri,
    },
    discovery,
  );
  const supported = Platform.OS === "web" || Platform.OS === "android";
  const ready = !!clientId && (Platform.OS === "android" ||
    (Platform.OS === "web" && !!discovery && !!request?.codeVerifier && request.state === state));

  const signInWithGoogle = async () => {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      if (Platform.OS === "android") {
        // Do not initialize the native library in web builds or route through browser callbacks.
        const { signInWithGoogleNative } = require("./googleNative") as typeof import("./googleNative");
        const idToken = await signInWithGoogleNative();
        if (!idToken) {
          setError("Google sign-in was cancelled. You can try again.");
          return;
        }
        const session = await exchangeGoogleIdToken(idToken);
        await signIn(session.token);
        return;
      }
      if (!request) return;
      // Open the popup directly from the click, after asynchronous request preparation has completed.
      const response = await promptAsync();
      if (response.type === "cancel" || response.type === "dismiss") {
        setError("Google sign-in was cancelled. You can try again.");
      } else if (response.type === "success" && response.params.code && response.params.state === request.state) {
        const session = await exchangeGoogleCode({ code: response.params.code, codeVerifier: request.codeVerifier!, redirectUri });
        await signIn(session.token);
      } else {
        setError("Google sign-in could not be verified. Please try again.");
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : Platform.OS === "web"
        ? "Couldn't finish Google sign-in. Allow popups and try again."
        : "Couldn't finish Google sign-in. Please try again.");
    } finally {
      if (Platform.OS === "web") setState(Crypto.randomUUID());
      inFlight.current = false;
      setBusy(false);
    }
  };

  const unavailable = supported && !clientId ? "Google sign-in is currently unavailable." : null;
  return { ready, busy, error: error ?? discoveryError ?? unavailable, signInWithGoogle };
}
