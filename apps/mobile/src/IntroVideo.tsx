"use client";

import { useEffect, useRef } from "react";

type IntroVideoProps = {
  src: string;
  poster?: string;
  className?: string;
  /** Decorative media is hidden from assistive technology by default. */
  ariaHidden?: boolean;
};

/**
 * Small, decorative brand animation used inside a page section.
 *
 * The video is muted and inline so mobile browsers can autoplay it. Motion is
 * paused when the visitor has asked for reduced motion; the poster remains
 * visible in that case so the section keeps its visual balance.
 */
export function IntroVideo({
  src,
  poster,
  className,
  ariaHidden = true,
}: IntroVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || typeof window === "undefined") return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    function syncPlayback() {
      if (!video) return;

      if (motionQuery.matches) {
        video.pause();
        return;
      }

      void video.play().catch(() => {
        // Autoplay can be blocked by the browser. The poster stays visible and
        // the page remains fully usable, so there is nothing else to do here.
      });
    }

    syncPlayback();
    motionQuery.addEventListener?.("change", syncPlayback);

    return () => {
      motionQuery.removeEventListener?.("change", syncPlayback);
    };
  }, []);

  return (
    <video
      ref={videoRef}
      className={className}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="metadata"
      disablePictureInPicture
      tabIndex={-1}
      aria-hidden={ariaHidden}
    />
  );
}
