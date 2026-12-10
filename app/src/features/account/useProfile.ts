import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { getProfile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useRequest } from "@/lib/useRequest";

/** Loads the signed-in user's account, and refreshes whenever its screen comes back into view. */
export function useProfile() {
  const { status: sessionStatus } = useSession();
  const { data, status, error, retry } = useRequest(sessionStatus === "signedIn" ? getProfile : null, "Something went wrong loading your account.");
  const isFirstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      // The first focus happens as the screen opens, when the request above is already running.
      if (isFirstFocus.current) isFirstFocus.current = false;
      else retry();
    }, [retry]),
  );

  return { profile: data, status, errorMessage: error?.message ?? null, retry };
}
