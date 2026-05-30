import { useToastStore } from "../../stores/toastStore";
import type { ToastType } from "../../stores/toastStore";

const colors: Record<ToastType, { bg: string; border: string; icon: string }> = {
  success: { bg: "#1a3a2a", border: "#42C97A", icon: "✓" },
  error: { bg: "#3a1a1a", border: "#FF5C5C", icon: "✕" },
  warning: { bg: "#3a2a1a", border: "#FFB020", icon: "!" },
  info: { bg: "#1a2a3a", border: "#3BA4FF", icon: "i" },
};

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: "fixed", bottom: 40, right: 16, zIndex: 9999,
      display: "flex", flexDirection: "column", gap: 8, pointerEvents: "none",
    }}>
      {toasts.map((t) => {
        const c = colors[t.type];
        return (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "10px 16px",
              borderRadius: 8,
              background: c.bg,
              border: `1px solid ${c.border}`,
              color: "#E7EDF3",
              fontSize: 13,
              minWidth: 200,
              maxWidth: 400,
              pointerEvents: "auto",
              cursor: "pointer",
              animation: "toast-in 0.2s ease",
              boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            }}
          >
            <span style={{
              width: 20, height: 20, borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              background: c.border, color: "#000",
              fontWeight: 700, fontSize: 11, flexShrink: 0,
            }}>
              {c.icon}
            </span>
            <span style={{ flex: 1 }}>{t.message}</span>
          </div>
        );
      })}
      <style>{`
        @keyframes toast-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
