"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CaptureStatus =
  | "idle"
  | "requesting"
  | "granted"
  | "denied"
  | "dismissed"
  | "unsupported";

interface UseCaptureResult {
  status: CaptureStatus;
  stream: MediaStream | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Acquire mic (+ camera unless audioOnly). */
  start: (audioOnly: boolean) => Promise<MediaStream | null>;
  /** Stop every track — camera light must go off immediately. */
  stop: () => void;
  errorMessage: string | null;
}

/**
 * M1 capture layer. Privacy-first by construction: we acquire the raw MediaStream
 * for live, on-device analysis only. We NEVER instantiate a MediaRecorder, so
 * nothing is ever recorded or uploaded. Teardown stops all tracks so the OS
 * camera/mic indicators turn off the instant a session ends.
 */
export function useCapture(): UseCaptureResult {
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus((s) => (s === "granted" ? "idle" : s));
  }, []);

  const start = useCallback(
    async (audioOnly: boolean): Promise<MediaStream | null> => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setStatus("unsupported");
        setErrorMessage("This browser does not support camera/mic capture.");
        return null;
      }

      setStatus("requesting");
      setErrorMessage(null);
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: !audioOnly,
          audio: true,
        });
        streamRef.current = media;
        setStream(media);
        if (!audioOnly && videoRef.current) {
          videoRef.current.srcObject = media;
        }
        setStatus("granted");
        return media;
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        // "dismissed" = user closed the prompt without choosing; browsers report
        // this as NotAllowedError without a permission record. We treat an
        // explicit block as "denied" and the rest as "dismissed".
        if (name === "NotAllowedError" || name === "SecurityError") {
          setStatus("denied");
          setErrorMessage(
            "Camera/microphone access was blocked. Enable it in your browser's site settings, or try audio-only mode.",
          );
        } else if (name === "NotFoundError" || name === "OverconstrainedError") {
          setStatus("denied");
          setErrorMessage("No camera or microphone was found on this device.");
        } else {
          setStatus("dismissed");
          setErrorMessage(
            "Permission was not granted. Click start and choose Allow to begin.",
          );
        }
        return null;
      }
    },
    [],
  );

  // Safety net: always stop tracks if the component unmounts mid-session.
  useEffect(() => stop, [stop]);

  return { status, stream, videoRef, start, stop, errorMessage };
}
