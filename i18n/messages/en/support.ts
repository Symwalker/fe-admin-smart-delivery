const support = {
  title: "Support",
  inboxDescription: "Your support conversations with the platform.",
  selectThread: "Select a conversation to read messages.",
  noThreads: "No support threads yet.",
  startChatHint: "Need help? Start a conversation with our support team.",
  startChat: "Start chat",
  startingChat: "Starting…",
  startChatError: "Could not start the chat. Please try again.",
  replyPlaceholder: "Type a message…",
  send: "Send",
  sending: "Sending…",
  unread: "Unread",
  you: "You",
  loading: "Loading conversations…",
  loadingMessages: "Loading messages…",
  error: "Failed to load. Please try again.",
  connected: "Connected",
  disconnected: "Reconnecting…",
  noMessages: "No messages yet. Start the conversation.",
} as const;

export default support;
export type SupportMessages = typeof support;
