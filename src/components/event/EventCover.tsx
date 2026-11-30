import { eventCoverKind } from "@/lib/event/media";

type Props = {
  url: string | null;
  title: string;
  className?: string;
  controls?: boolean;
};

/** Render an uploaded/external image, GIF, or direct video cover. */
export function EventCover({ url, title, className, controls = false }: Props) {
  const kind = eventCoverKind(url);
  if (!url || !kind) return null;

  if (kind === "video") {
    return (
      <video
        className={className}
        controls={controls}
        muted={!controls}
        loop={!controls}
        playsInline
        preload="metadata"
        aria-label={`${title} cover video`}
      >
        <source src={url} />
      </video>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={`${title} image`} className={className} loading="lazy" />
  );
}