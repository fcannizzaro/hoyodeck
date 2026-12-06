import streamDeck from "@elgato/streamdeck";

type WebviewBindings = typeof import("@nativewindow/webview") & { pumpEvents?: () => void };

export function flushWebviewClose({ pumpEvents }: WebviewBindings): void {
  if (process.platform !== "darwin" || !pumpEvents) return;

  // The addon stops pumping after the last window closes. Run AppKit once more
  // after the native callback returns so the window server removes that window.
  setImmediate(() => {
    try {
      pumpEvents();
    } catch (error) {
      streamDeck.logger.error("[Webview] Failed to finish closing window:", error);
    }
  });
}
