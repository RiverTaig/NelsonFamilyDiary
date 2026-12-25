import { heicTo } from "heic-to/next";

self.addEventListener("message", async (event: MessageEvent<File>) => {
  try {
    const blob = await heicTo({
      blob: event.data,
      type: "image/jpeg",
      quality: 0.92,
    });
    self.postMessage({ blob });
  } catch {
    self.postMessage({ error: "HEIC conversion failed" });
  }
});
