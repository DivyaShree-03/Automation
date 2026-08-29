const tones: Record<string, string> = {
  connected: "success",
  ai_active: "success",
  completed: "success",
  sent: "success",
  checkpoint: "warning",
  connecting: "warning",
  awaiting_clarification: "warning",
  pending: "warning",
  processing: "warning",
  human_owned: "danger",
  failed: "danger",
  disconnected: "neutral",
  not_sent: "neutral",
  ignored: "neutral",
};

export function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`status-badge ${tones[value] || "neutral"}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}
