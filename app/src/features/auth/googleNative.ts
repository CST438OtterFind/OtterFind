import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import { ApiError } from "@/lib/api";

let configuredClientId: string | undefined;

/** Called only on Android. Returns an ID token for our backend, or null on cancellation. */
export async function signInWithGoogleNative(): Promise<string | null> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) throw new ApiError("Google sign-in is currently unavailable.", null);
  try {
    if (configuredClientId !== webClientId) {
      GoogleSignin.configure({ webClientId, offlineAccess: false });
      configuredClientId = webClientId;
    }
    if (!await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })) {
      throw new ApiError("Google Play Services is unavailable. Update it and try again.", null);
    }
    // A Google SDK login can succeed even when our API rejects the account (for example, 409).
    // Clear that SDK selection so every explicit attempt can choose a different Google account.
    await GoogleSignin.signOut();
    const response = await GoogleSignin.signIn();
    if (response.type === "cancelled") return null;
    const idToken = response.data.idToken;
    if (!idToken?.trim()) throw new ApiError("Google did not return an ID token. Check the Google sign-in configuration.", null);
    return idToken;
  } catch (caught) {
    if (caught instanceof ApiError) throw caught;
    if (isErrorWithCode(caught)) {
      if (caught.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (caught.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new ApiError("Google Play Services is unavailable. Update it and try again.", null);
      }
      if (caught.code === statusCodes.IN_PROGRESS) throw new ApiError("Google sign-in is already in progress.", null);
    }
    throw new ApiError("Couldn't start Google sign-in. Check the Android package, signing fingerprint and Web client ID.", null);
  }
}
