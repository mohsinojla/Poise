"use client";

import { useCallback, useEffect, useRef } from "react";
import type { SignalEvent } from "@/lib/types";

// M4 — on-device vision. MediaPipe Tasks WASM runs entirely in the browser;
// the video frames are processed locally and never uploaded. Three signals:
//
//   eyeContact: 0 = looking at camera, 1 = looking away (head yaw/pitch).
//   posture:    0 = upright, 1 = shoulders uneven or head dropped.
//   gesture:    normalised wrist-variance over recent frames (frozen → fidgety).
//
// All signals are treated as soft cues — never hard failures. The detector
// intentionally uses landmark geometry (not a trained classifier), which
// degrades gracefully with diverse lighting, glasses, and head coverings.

const INFERENCE_FPS = 12; // cap at 12 fps to save CPU
const FRAME_INTERVAL_MS = Math.round(1000 / INFERENCE_FPS);
const YAW_THRESHOLD = 0.25; // |yaw| above this = not looking at camera
const PITCH_THRESHOLD = 0.2; // |pitch| above this = looking down/up
const GESTURE_HISTORY = 15; // frames to track wrist variance

// MediaPipe CDN for WASM assets — the npm package expects an asset URL.
const MEDIAPIPE_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";

interface UseVisionOptions {
  onEvent: (event: SignalEvent) => void;
  getElapsedMs: () => number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

interface UseVisionResult {
  startVision: () => void;
  stopVision: () => void;
}

export function useVision({
  onEvent,
  getElapsedMs,
  videoRef,
}: UseVisionOptions): UseVisionResult {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Lazy-loaded to avoid pulling WASM on every page load.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const faceLandmarkerRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const poseLandmarkerRef = useRef<any>(null);
  const wristHistoryRef = useRef<{ x: number; y: number }[]>([]);
  const onEventRef = useRef(onEvent);
  const getElapsedMsRef = useRef(getElapsedMs);
  useEffect(() => {
    onEventRef.current = onEvent;
    getElapsedMsRef.current = getElapsedMs;
  });

  const loadModels = useCallback(async () => {
    if (faceLandmarkerRef.current && poseLandmarkerRef.current) return;
    const { FaceLandmarker, PoseLandmarker, FilesetResolver } = await import(
      "@mediapipe/tasks-vision"
    );
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_CDN);

    if (!faceLandmarkerRef.current) {
      faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU",
        },
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: true,
        runningMode: "VIDEO",
        numFaces: 1,
      });
    }

    if (!poseLandmarkerRef.current) {
      poseLandmarkerRef.current = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numPoses: 1,
      });
    }
  }, []);

  const startVision = useCallback(() => {
    if (intervalRef.current) return;
    let lastFrameTime = -1;

    // Load models lazily on first start.
    loadModels().catch(console.error);

    intervalRef.current = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const face = faceLandmarkerRef.current;
      const pose = poseLandmarkerRef.current;
      if (!face || !pose) return;

      const nowMs = getElapsedMsRef.current();
      const timestamp = performance.now();
      if (timestamp === lastFrameTime) return;
      lastFrameTime = timestamp;

      // --- Eye contact via facial transformation matrix yaw/pitch ---
      try {
        const faceResult = face.detectForVideo(video, timestamp);
        const matrix = faceResult?.facialTransformationMatrixes?.[0]?.data;
        if (matrix) {
          // 4×4 column-major matrix. yaw ≈ atan2(m[8], m[10]), pitch ≈ atan2(-m[9], m[10]).
          const yaw = Math.atan2(matrix[8], matrix[10]);
          const pitch = Math.atan2(-matrix[9], matrix[10]);
          const lookingAway =
            Math.abs(yaw) > YAW_THRESHOLD || Math.abs(pitch) > PITCH_THRESHOLD
              ? 1
              : 0;
          onEventRef.current({ signal: "eyeContact", t_ms: nowMs, value: lookingAway });
        }
      } catch {
        /* model not ready yet — silently skip frame */
      }

      // --- Posture + gesture via pose landmarks ---
      try {
        const poseResult = pose.detectForVideo(video, timestamp);
        const lm = poseResult?.landmarks?.[0];
        if (lm && lm.length >= 17) {
          // Posture: compare y of left (11) and right (12) shoulder to nose (0).
          const leftShoulder = lm[11];
          const rightShoulder = lm[12];
          const nose = lm[0];
          const shoulderDiff = Math.abs(leftShoulder.y - rightShoulder.y);
          const headHeight = (leftShoulder.y + rightShoulder.y) / 2 - nose.y;
          // Good posture: shoulders level (diff < 0.05) and head clearly above shoulders.
          const postureScore = Math.min(
            1,
            shoulderDiff * 8 + Math.max(0, 0.1 - headHeight) * 10,
          );
          onEventRef.current({ signal: "posture", t_ms: nowMs, value: postureScore });

          // Gesture: wrist position variance over recent frames.
          const leftWrist = lm[15];
          const rightWrist = lm[16];
          const avgWrist = {
            x: (leftWrist.x + rightWrist.x) / 2,
            y: (leftWrist.y + rightWrist.y) / 2,
          };
          wristHistoryRef.current.push(avgWrist);
          if (wristHistoryRef.current.length > GESTURE_HISTORY)
            wristHistoryRef.current.shift();

          if (wristHistoryRef.current.length >= 5) {
            const xs = wristHistoryRef.current.map((p) => p.x);
            const ys = wristHistoryRef.current.map((p) => p.y);
            const mean = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
            const variance = (arr: number[]) => {
              const m = mean(arr);
              return arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length;
            };
            const gestureActivity = Math.min(1, (variance(xs) + variance(ys)) * 200);
            onEventRef.current({
              signal: "gesture",
              t_ms: nowMs,
              value: gestureActivity,
            });
          }
        }
      } catch {
        /* model not ready yet — silently skip frame */
      }
    }, FRAME_INTERVAL_MS);
  }, [loadModels, videoRef]);

  const stopVision = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    wristHistoryRef.current = [];
  }, []);

  return { startVision, stopVision };
}
