"use client";
import { Toaster } from "react-hot-toast";

/** Site-wide toast notifications, styled to the Ink & Volt theme. */
export default function Toasts() {
  return (
    <Toaster
      position="bottom-center"
      gutter={10}
      containerStyle={{ bottom: 96 }}
      toastOptions={{
        duration: 3500,
        style: {
          background: "#18181b",
          color: "#f4f3ee",
          border: "1px solid rgba(244,243,238,.12)",
          borderRadius: "12px",
          padding: "10px 14px",
          fontSize: "14px",
          boxShadow: "0 18px 40px -14px rgba(0,0,0,.9)",
        },
        success: { iconTheme: { primary: "#d4ff3f", secondary: "#0a0a0b" } },
        error: { iconTheme: { primary: "#f87171", secondary: "#0a0a0b" } },
        loading: { iconTheme: { primary: "#d4ff3f", secondary: "#18181b" } },
      }}
    />
  );
}
