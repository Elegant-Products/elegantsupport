import { describe, expect, it } from "vitest";
import { youtubeIdOf } from "../src/shared/videos";

describe("youtubeIdOf", () => {
  it("reads the id from every kind of YouTube link", () => {
    const addresses = [
      "https://www.youtube.com/watch?v=FFMCvw1cy78&t=30s",
      "https://m.youtube.com/watch?v=FFMCvw1cy78",
      "https://youtu.be/FFMCvw1cy78?si=abc",
      "https://www.youtube.com/shorts/FFMCvw1cy78",
      "https://www.youtube-nocookie.com/embed/FFMCvw1cy78",
    ];
    for (const address of addresses) {
      expect(youtubeIdOf(address)).toBe("FFMCvw1cy78");
    }
  });

  it("is null for anything else", () => {
    const addresses = [
      "https://example.com/watch?v=FFMCvw1cy78",
      "https://youtube.com.example.com/watch?v=FFMCvw1cy78",
      "https://www.youtube.com/@elegantsupport",
      "https://www.youtube.com/watch?v=short",
      "javascript:alert(1)",
      "/files/picture.png",
      undefined,
    ];
    for (const address of addresses) {
      expect(youtubeIdOf(address)).toBeNull();
    }
  });
});
