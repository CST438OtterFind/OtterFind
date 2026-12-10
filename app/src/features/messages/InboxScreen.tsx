import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "@/lib/session";
import { useNow } from "@/lib/useNow";
import { usePolling } from "@/lib/usePolling";
import { colors } from "./colors";
import { badgeText, inboxTime, initials, itemSummary, previewText, unreadLabel } from "./format";
import { MessagesHeader } from "./MessagesHeader";
import { SignInPrompt } from "./SignInPrompt";
import type { Conversation } from "./types";
import { INBOX_POLL_MS, useConversations } from "./useConversations";

/** The inbox (PRD-6): the signed-in user's conversations, most recent first. */
export function InboxScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const { status: session } = useSession();
  const { conversations, status, errorMessage, refreshing, load, refresh, poll } = useConversations();
  const [focused, setFocused] = useState(false);

  // Loads again each time the inbox comes back into view, so a message you just sent shows here.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      if (session === "signedIn") void load();
      return () => setFocused(false);
    }, [load, session]),
  );
  // Picks up new messages while the inbox is open.
  usePolling(poll, INBOX_POLL_MS, focused && session === "signedIn");

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const nothingYet = conversations.length === 0;

  if (session !== "signedIn") {
    return (
      <View style={styles.screen}>
        <MessagesHeader title="Messages" onBack={goBack} />
        {session === "signedOut" ? <SignInPrompt /> : null}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <MessagesHeader title="Messages" onBack={goBack} action={{ label: "Refresh", onPress: () => void refresh() }} />

      {status === "loading" && nothingYet ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.navy} accessibilityLabel="Loading your messages" />
        </View>
      ) : status === "error" && nothingYet ? (
        <View style={styles.center}>
          <Text accessibilityLiveRegion="polite" style={styles.errorText}>
            {errorMessage}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(conversation) => String(conversation.id)}
          renderItem={({ item }) => (
            <ConversationRow conversation={item} now={now} onPress={() => router.push(`/messages/${item.id}`)} />
          )}
          ListHeaderComponent={
            errorMessage ? (
              <Text accessibilityLiveRegion="polite" style={styles.banner}>
                {errorMessage}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={<EmptyInbox />}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 12 }]}
        />
      )}
    </View>
  );
}

type ConversationRowProps = {
  conversation: Conversation;
  now: number;
  onPress: () => void;
};

/** One conversation in the inbox: who it's with, the item, the newest message, and when. Unread ones are bold. */
function ConversationRow({ conversation, now, onPress }: ConversationRowProps) {
  const { item, otherParticipant, unreadCount } = conversation;
  const time = inboxTime(conversation.lastActivityAt, now);
  const preview = previewText(conversation);
  const unread = unreadCount > 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`${otherParticipant.displayName}, about ${item.title}`, unreadLabel(unreadCount), preview, time]
        .filter((part) => part.length > 0)
        .join(". ")}
      accessibilityHint="Opens the conversation"
      onPress={onPress}
      android_ripple={{ color: colors.pressed }}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials(otherParticipant.displayName)}</Text>
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text numberOfLines={1} style={[styles.name, unread && styles.unreadText]}>
            {otherParticipant.displayName}
          </Text>
          <Text style={[styles.time, unread && styles.unreadTime]}>{time}</Text>
          {unread ? (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>{badgeText(unreadCount)}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={styles.item}>
          {item.title} · {itemSummary(item)}
        </Text>
        <Text numberOfLines={1} style={[styles.preview, unread && styles.unreadPreview]}>
          {preview}
        </Text>
      </View>
    </Pressable>
  );
}

/** What the inbox shows before you've messaged anyone. */
function EmptyInbox() {
  return (
    <View style={styles.center}>
      <Text style={styles.emptyTitle}>No messages yet</Text>
      <Text style={styles.emptyText}>Message someone about their post, and the conversation shows up here.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  center: { alignItems: "center", flex: 1, gap: 12, justifyContent: "center", padding: 24 },
  list: { flexGrow: 1 },
  banner: {
    backgroundColor: colors.errorBackground,
    borderRadius: 8,
    color: colors.errorText,
    fontSize: 14,
    margin: 12,
    padding: 10,
  },
  errorText: { color: colors.errorText, fontSize: 15, textAlign: "center" },
  retry: { borderColor: colors.navy, borderRadius: 8, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: colors.navy, fontSize: 14, fontWeight: "600" },
  row: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowPressed: { backgroundColor: colors.pressed },
  avatar: {
    alignItems: "center",
    backgroundColor: colors.pressed,
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  avatarText: { color: colors.navy, fontSize: 15, fontWeight: "700" },
  rowBody: { flex: 1, gap: 2, minWidth: 0 },
  rowTop: { alignItems: "baseline", flexDirection: "row", gap: 8 },
  name: { color: colors.text, flex: 1, fontSize: 16, fontWeight: "600" },
  time: { color: colors.secondary, fontSize: 12 },
  item: { color: colors.secondary, fontSize: 13 },
  preview: { color: colors.secondary, fontSize: 14 },
  unreadText: { fontWeight: "800" },
  unreadTime: { color: colors.navy, fontWeight: "700" },
  unreadPreview: { color: colors.text, fontWeight: "600" },
  unreadBadge: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.navy,
    borderRadius: 10,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  unreadBadgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  emptyText: { color: colors.secondary, fontSize: 14, maxWidth: 320, textAlign: "center" },
});
