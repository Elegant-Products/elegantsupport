import { useState } from "react";
import { Play } from "lucide-react";
import { Button } from "./button";
import { Modal } from "./modal";

export interface VideoSource {
  youtubeId: string;
  /** The video's title, shown above the player. Already translated. */
  title: string;
}

function embedUrl(youtubeId: string): string {
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`;
}

/**
 * A YouTube video in a modal. The player only exists while the modal is open,
 * so closing it stops the video.
 */
export function VideoDialog({ video, open, onClose }: { video: VideoSource; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={video.title} width="wide">
      <div className="aspect-video w-full overflow-hidden rounded-control bg-black">
        <iframe
          src={embedUrl(video.youtubeId)}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="size-full border-0"
        />
      </div>
    </Modal>
  );
}

/** A small button that opens the video in a dialog. `label` is the button's own text. */
export function WatchVideoButton({ video, label }: { video: VideoSource; label: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="ghost"
        size="small"
        icon={<Play className="size-3.5" aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <VideoDialog video={video} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
