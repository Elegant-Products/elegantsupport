/**
 * YouTube videos in articles. In Markdown a video is an image whose address is the video's:
 * ![How to add the widget](https://www.youtube.com/watch?v=FFMCvw1cy78). So articles stay plain
 * Markdown for the API, MCP and AI agents. The editor, the help centre and the widget all ask
 * youtubeIdOf which images are videos, and show those as the video's picture with a play button.
 */

const VIDEO_ID = /^[\w-]{11}$/;

/** Paths that hold the id in their second part, like /embed/FFMCvw1cy78. */
const ID_IN_PATH = ["embed", "shorts", "live"];

function videoIdIn(url: URL): string {
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const [firstPart = "", secondPart = ""] = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be") {
    return firstPart;
  }
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") {
    return "";
  }
  if (firstPart === "watch") {
    return url.searchParams.get("v") ?? "";
  }
  if (ID_IN_PATH.includes(firstPart)) {
    return secondPart;
  }
  return "";
}

/** The id of the YouTube video at this address, or null when it isn't one. */
export function youtubeIdOf(address: unknown): string | null {
  if (typeof address !== "string" || !/^https?:\/\//i.test(address) || !URL.canParse(address)) {
    return null;
  }
  const id = videoIdIn(new URL(address));
  return VIDEO_ID.test(id) ? id : null;
}

export function youtubeWatchUrl(youtubeId: string): string {
  return `https://www.youtube.com/watch?v=${youtubeId}`;
}

/** The player, which starts on its own: it only opens when someone clicks play. */
export function youtubePlayerUrl(youtubeId: string): string {
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`;
}

/** The video's picture, which every YouTube video has at this size. */
export function youtubePosterUrl(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}
