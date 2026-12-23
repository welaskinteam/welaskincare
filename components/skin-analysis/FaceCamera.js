import { useEffect, useRef, useState } from "react";
import ImageUploader from "./ImageUploader";
import styles from "../../styles/skin-analysis/FaceCamera.module.css";

const CAMERA_ASPECT_RATIO = 3 / 4;

export default function FaceCamera({ onImageSelected }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const faceLandmarkerRef = useRef(null);
  const imageFaceLandmarkerRef = useRef(null);
  const meshCanvasRef = useRef(null);
  const faceDetectionTimerRef = useRef(null);
  const meshAnimationFrameRef = useRef(null);
  const meshLandmarksRef = useRef(null);
  const meshConnectionsRef = useRef([]);
  const meshContextRef = useRef(null);
  const meshSizeRef = useRef({ width: 0, height: 0, pixelRatio: 0 });
  const meshLastDrawTimeRef = useRef(0);
  const meshRevealStartRef = useRef(0);
  const meshVisibleRef = useRef(false);
  const faceStatusRef = useRef("checking");
  const isDetectingRef = useRef(false);
  const cameraAttemptRef = useRef(0);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isCapturing, setIsCapturing] = useState(false);
  const [isValidatingImage, setIsValidatingImage] = useState(false);
  const [flash, setFlash] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false);
  const [faceStatus, setFaceStatus] = useState("checking");
  const [cameraChecks, setCameraChecks] = useState({
    lighting: "checking",
    position: "checking",
    lookingStraight: "checking",
  });

  const updateFaceStatus = (status) => {
    faceStatusRef.current = status;
    setFaceStatus(status);
  };

  const updateCameraChecks = (nextValues) => {
    setCameraChecks((previous) => {
      const hasChanged = Object.entries(nextValues).some(
        ([key, value]) => previous[key] !== value,
      );

      return hasChanged ? { ...previous, ...nextValues } : previous;
    });
  };

  useEffect(() => {
    startCamera();

    return () => {
      cameraAttemptRef.current += 1;
      stopCamera();
    };
  }, []);

  /* MARK: Camera */

  const startCamera = async () => {
    const attemptId = cameraAttemptRef.current + 1;
    cameraAttemptRef.current = attemptId;

    stopCamera();

    try {
      setFlash(false);
      setScreenFlash(false);
      setCameraError("");

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("กล้องไม่สามารถใช้งานได้บนอุปกรณ์นี้");
      }

      const supportedConstraints =
        navigator.mediaDevices.getSupportedConstraints?.() || {};
      const portraitVideo = {
        facingMode: { ideal: "user" },
        // ใช้ ideal แทน exact เพราะมือถือบางรุ่นไม่มี native portrait mode
        // และจะ fallback เป็นภาพ landscape เมื่อ exact ทำไม่ได้
        width: { ideal: 720, max: 720 },
        height: { ideal: 960, max: 960 },
      };

      if (supportedConstraints.aspectRatio) {
        portraitVideo.aspectRatio = { ideal: CAMERA_ASPECT_RATIO };
      }

      if (supportedConstraints.resizeMode) {
        portraitVideo.resizeMode = { ideal: "crop-and-scale" };
      }

      let stream;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: portraitVideo,
          audio: false,
        });
      } catch (error) {
        if (error.name !== "OverconstrainedError") {
          throw error;
        }

        // fallback สำหรับ browser ที่ไม่รองรับ portrait/crop constraint
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "user" },
            width: { ideal: 720 },
            height: { ideal: 960 },
          },
          audio: false,
        });
      }

      const videoTrack = stream.getVideoTracks()[0];
      const currentSettings = videoTrack?.getSettings?.();

      // บาง mobile browser รับ stream แนวนอนแม้จะส่ง portrait เป็น ideal
      // ลองบังคับให้ crop-and-scale ที่ track อีกครั้งก่อนแสดงผล
      if (videoTrack && currentSettings?.aspectRatio > 1) {
        const trackConstraints = {
          width: { ideal: 720, max: 720 },
          height: { ideal: 960, max: 960 },
        };

        if (supportedConstraints.aspectRatio) {
          trackConstraints.aspectRatio = { ideal: CAMERA_ASPECT_RATIO };
        }

        if (supportedConstraints.resizeMode) {
          trackConstraints.resizeMode = { ideal: "crop-and-scale" };
        }

        try {
          await videoTrack.applyConstraints(trackConstraints);
        } catch (error) {
          console.warn("Portrait camera constraints were not applied:", error);
        }
      }

      if (cameraAttemptRef.current !== attemptId || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;

      try {
        await video.play();
      } catch (error) {
        if (error?.name === "AbortError") {
          if (cameraAttemptRef.current === attemptId) {
            stopCamera();
          }

          return;
        }

        throw error;
      }

      if (cameraAttemptRef.current !== attemptId || videoRef.current !== video) {
        return;
      }

      setCameraReady(true);
      startFaceDetection();
    } catch (error) {
      if (
        error?.name === "AbortError" ||
        cameraAttemptRef.current !== attemptId
      ) {
        return;
      }

      console.error("Camera Error:", error);

      setCameraError(
        "ไม่สามารถเปิดกล้องได้\nกรุณาอนุญาตให้เว็บไซต์เข้าถึงกล้อง",
      );
    }
  };

  /* MARK: Stop Camera */

  const stopCamera = () => {
    if (faceDetectionTimerRef.current) {
      window.clearInterval(faceDetectionTimerRef.current);
      faceDetectionTimerRef.current = null;
    }

    isDetectingRef.current = false;
    meshLandmarksRef.current = null;
    meshConnectionsRef.current = [];
    meshContextRef.current = null;
    meshSizeRef.current = { width: 0, height: 0, pixelRatio: 0 };
    meshLastDrawTimeRef.current = 0;
    meshVisibleRef.current = false;
    meshRevealStartRef.current = 0;

    if (meshAnimationFrameRef.current) {
      window.cancelAnimationFrame(meshAnimationFrameRef.current);
      meshAnimationFrameRef.current = null;
    }

    faceLandmarkerRef.current?.close();
    faceLandmarkerRef.current = null;
    imageFaceLandmarkerRef.current?.close();
    imageFaceLandmarkerRef.current = null;

    const canvas = meshCanvasRef.current;
    const context = canvas?.getContext("2d");
    context?.clearRect(0, 0, canvas.width, canvas.height);

    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });

    streamRef.current = null;

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    setCameraReady(false);
  };

  /* MARK: Face Detection */

  const startFaceDetection = async () => {
    if (!videoRef.current) {
      return;
    }

    try {
      const { FaceLandmarker, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );

      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm",
      );

      const landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        },
        runningMode: "VIDEO",
        numFaces: 1,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

      faceLandmarkerRef.current = landmarker;
      const lightCanvas = document.createElement("canvas");
      lightCanvas.width = 32;
      lightCanvas.height = 32;
      const lightContext = lightCanvas.getContext("2d", {
        willReadFrequently: true,
      });

      const detectFace = () => {
        const video = videoRef.current;

        if (
          !video ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          isDetectingRef.current
        ) {
          return;
        }

        isDetectingRef.current = true;

        try {
          const result = landmarker.detectForVideo(video, performance.now());
          const landmarks = result.faceLandmarks[0];
          const hasLandmarks = Boolean(landmarks?.length);
          meshLandmarksRef.current = hasLandmarks ? landmarks : null;
          meshConnectionsRef.current = FaceLandmarker.FACE_LANDMARKS_TESSELATION;

          if (hasLandmarks && !meshVisibleRef.current) {
            meshRevealStartRef.current = performance.now();
          }
          meshVisibleRef.current = hasLandmarks;

          if (lightContext) {
            lightContext.drawImage(video, 0, 0, 32, 32);
            const pixels = lightContext.getImageData(0, 0, 32, 32).data;
            let brightness = 0;

            for (let index = 0; index < pixels.length; index += 4) {
              brightness +=
                pixels[index] * 0.299 +
                pixels[index + 1] * 0.587 +
                pixels[index + 2] * 0.114;
            }

            brightness /= pixels.length / 4;
            updateCameraChecks({
              lighting:
                brightness >= 55 && brightness <= 220
                  ? "ready"
                  : "not-ready",
            });
          }

          if (!landmarks?.length) {
            updateFaceStatus("not-found");
            updateCameraChecks({
              position: "not-ready",
              lookingStraight: "not-ready",
            });
            return;
          }

          const videoWidth = video.videoWidth;
          const videoHeight = video.videoHeight;
          const faceBounds = getFaceBounds(
            landmarks,
            videoWidth,
            videoHeight,
          );
          const faceCenterX = faceBounds.originX + faceBounds.width / 2;
          const faceCenterY = faceBounds.originY + faceBounds.height / 2;
          const horizontalOffset = Math.abs(faceCenterX / videoWidth - 0.5);
          const verticalOffset = Math.abs(faceCenterY / videoHeight - 0.43);
          const faceWidthRatio = faceBounds.width / videoWidth;
          const positionReady =
            faceWidthRatio >= 0.24 &&
            faceWidthRatio <= 0.68 &&
            horizontalOffset <= 0.16 &&
            verticalOffset <= 0.18;

          const leftEye = landmarks[263];
          const rightEye = landmarks[33];
          const nose = landmarks[1];
          let lookingStraight = positionReady;

          if (leftEye && rightEye && nose) {
            const eyeCenterX = (leftEye.x + rightEye.x) / 2;
            const eyeGap = Math.abs(leftEye.x - rightEye.x);
            const eyeTilt = Math.abs(leftEye.y - rightEye.y);
            const noseOffset = Math.abs(nose.x - eyeCenterX);

            lookingStraight =
              eyeGap > 0 &&
              noseOffset / eyeGap < 0.28 &&
              eyeTilt / eyeGap < 0.3;
          }

          updateCameraChecks({
            position: positionReady ? "ready" : "not-ready",
            lookingStraight: lookingStraight ? "ready" : "not-ready",
          });

          if (faceWidthRatio < 0.24) {
            updateFaceStatus("too-far");
          } else if (faceWidthRatio > 0.68) {
            updateFaceStatus("too-close");
          } else if (horizontalOffset > 0.16 || verticalOffset > 0.18) {
            updateFaceStatus("off-center");
          } else {
            updateFaceStatus("ready");
          }
        } catch (error) {
          console.warn("Face Detection Error:", error);
        } finally {
          isDetectingRef.current = false;
        }
      };

      meshConnectionsRef.current = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
      const animateMesh = (time) => {
        // Keep the camera at its native frame rate while updating the
        // expensive mesh at a lighter, steady cadence.
        if (time - meshLastDrawTimeRef.current >= 66) {
          drawFaceMesh(
            meshLandmarksRef.current,
            meshConnectionsRef.current,
            time,
          );
          meshLastDrawTimeRef.current = time;
        }

        meshAnimationFrameRef.current = window.requestAnimationFrame(animateMesh);
      };

      meshAnimationFrameRef.current = window.requestAnimationFrame(animateMesh);
      detectFace();
      faceDetectionTimerRef.current = window.setInterval(detectFace, 250);
    } catch (error) {
      console.warn("MediaPipe Face Detection Error:", error);
      updateFaceStatus("unsupported");
    }
  };

  const getFaceBounds = (landmarks, videoWidth, videoHeight) => {
    const xValues = landmarks.map((landmark) => landmark.x);
    const yValues = landmarks.map((landmark) => landmark.y);
    const minX = Math.min(...xValues);
    const maxX = Math.max(...xValues);
    const minY = Math.min(...yValues);
    const maxY = Math.max(...yValues);

    return {
      originX: minX * videoWidth,
      originY: minY * videoHeight,
      width: (maxX - minX) * videoWidth,
      height: (maxY - minY) * videoHeight,
    };
  };

  const drawFaceMesh = (landmarks, connections, time = performance.now()) => {
    const canvas = meshCanvasRef.current;
    const video = videoRef.current;
    const context = meshContextRef.current || canvas?.getContext("2d");

    if (context && !meshContextRef.current) {
      meshContextRef.current = context;
    }

    if (!canvas || !video || !context || !landmarks?.length) {
      context?.clearRect(0, 0, canvas?.width || 0, canvas?.height || 0);
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const devicePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = rect.width;
    const height = rect.height;
    const videoWidth = video.videoWidth;
    const videoHeight = video.videoHeight;
    // ให้ mesh ใช้สเกลเดียวกับ preview ที่ครอบภาพแบบ portrait
    const scale = Math.max(width / videoWidth, height / videoHeight);
    const renderedWidth = videoWidth * scale;
    const renderedHeight = videoHeight * scale;
    const offsetX = (renderedWidth - width) / 2;
    const offsetY = (renderedHeight - height) / 2;

    const pixelWidth = Math.round(width * devicePixelRatio);
    const pixelHeight = Math.round(height * devicePixelRatio);

    if (
      meshSizeRef.current.width !== width ||
      meshSizeRef.current.height !== height ||
      meshSizeRef.current.pixelRatio !== devicePixelRatio
    ) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      meshSizeRef.current = {
        width,
        height,
        pixelRatio: devicePixelRatio,
      };
    }

    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    const isReady = faceStatusRef.current === "ready";
    const baseColor = isReady ? "255, 255, 255" : "255, 76, 98";
    const reveal = Math.min(
      1,
      Math.max(0, (time - meshRevealStartRef.current) / 420),
    );
    const pulse = (0.22 + (Math.sin(time / 420) + 1) * 0.025) * reveal;

    context.lineWidth = 0.7;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = `rgba(${baseColor}, ${pulse})`;
    context.beginPath();

    for (let index = 0; index < connections.length; index += 1) {
      const connection = connections[index];
      const start = landmarks[connection.start];
      const end = landmarks[connection.end];

      if (!start || !end) {
        continue;
      }

      const startX = width - (start.x * renderedWidth - offsetX);
      const startY = start.y * renderedHeight - offsetY;
      const endX = width - (end.x * renderedWidth - offsetX);
      const endY = end.y * renderedHeight - offsetY;

      context.moveTo(startX, startY);
      context.lineTo(endX, endY);
    }

    context.stroke();
  };

  /* MARK: Capture */

  const validateImageHasFace = async (file) => {
    let imageSource = null;
    let objectUrl = "";

    try {
      const { FaceLandmarker, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );

      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm",
      );

      if (!imageFaceLandmarkerRef.current) {
        imageFaceLandmarkerRef.current = await FaceLandmarker.createFromOptions(
          vision,
          {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            },
            runningMode: "IMAGE",
            numFaces: 1,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          },
        );
      }

      if (typeof createImageBitmap === "function") {
        imageSource = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        imageSource = await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = objectUrl;
        });
      }

      const detection = imageFaceLandmarkerRef.current.detect(imageSource);
      return Boolean(detection.faceLandmarks?.length);
    } catch (error) {
      console.warn("Uploaded Image Face Detection Error:", error);
      // Face detection is a convenience check. A blocked CDN, unsupported
      // browser codec, or model download failure must not prevent image upload.
      return null;
    } finally {
      imageSource?.close?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  };

  const handleCapture = async () => {
    if (
      !videoRef.current ||
      !cameraReady ||
      isCapturing
    ) {
      return;
    }

    setIsCapturing(true);

    if (flash) {
      setScreenFlash(true);
      await new Promise((resolve) => window.setTimeout(resolve, 120));
    }

    const video = videoRef.current;

    const canvas = document.createElement("canvas");

    const targetAspectRatio = CAMERA_ASPECT_RATIO;

    const cropWidth = Math.min(
      video.videoWidth,
      video.videoHeight * targetAspectRatio,
    );
    const cropHeight = Math.min(
      video.videoHeight,
      video.videoWidth / targetAspectRatio,
    );
    const cropX = (video.videoWidth - cropWidth) / 2;
    const cropY = (video.videoHeight - cropHeight) / 2;

    // ให้ไฟล์ที่ถ่ายมีสัดส่วนเดียวกับกรอบเสมอ ไม่ว่ากล้องจะส่งภาพมาแบบใด
    canvas.width = cropWidth;
    canvas.height = cropHeight;

    const context = canvas.getContext("2d");

    if (!context) {
      setScreenFlash(false);
      setIsCapturing(false);
      return;
    }

    /*
     * Mirror ภาพกล้องหน้า
     */

    context.translate(canvas.width, 0);
    context.scale(-1, 1);

    context.drawImage(
      video,
      cropX,
      cropY,
      cropWidth,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setScreenFlash(false);
          setIsCapturing(false);
          return;
        }

        const file = new File([blob], `skin-scan-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });

        stopCamera();
        setScreenFlash(false);

        onImageSelected(file);

        setIsCapturing(false);
      },
      "image/jpeg",
      0.9,
    );
  };

  /* MARK: Gallery */

  const normalizeImageForUpload = async (file) => {
    let source = null;
    let objectUrl = "";

    try {
      if (typeof createImageBitmap === "function") {
        source = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        source = await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = objectUrl;
        });
      }

      const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.88),
      );
      if (!blob) return file;

      const baseName = file.name.replace(/\.[^.]+$/, "") || "skin-photo";
      return new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
    } catch (error) {
      // Keep the original if a browser cannot decode a gallery format. The
      // analysis service can return a useful format error if it cannot read it.
      console.warn("Image normalization skipped:", error);
      return file;
    } finally {
      source?.close?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  };

  const handleGalleryImage = async (file) => {
    if (isValidatingImage) return;

    setIsValidatingImage(true);
    setCameraError("");

    try {
      const uploadFile = await normalizeImageForUpload(file);
      const hasFace = await validateImageHasFace(uploadFile);

      if (hasFace === false) {
        setCameraError("ไม่พบใบหน้าคนในรูปภาพ กรุณาเลือกรูปใหม่");
        return;
      }

      stopCamera();
      onImageSelected(uploadFile);
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : "ไม่สามารถตรวจรูปภาพได้");
    } finally {
      setIsValidatingImage(false);
    }
  };

  /* MARK: Flash */

  const handleFlash = () => {
    setFlash((prev) => !prev);
  };

  return (
    <main className={styles.container}>
      <div className={styles.cameraArea}>
        {/* MARK: Camera */}

        <video
          ref={videoRef}
          className={styles.video}
          autoPlay
          muted
          playsInline
        />

        <canvas
          ref={meshCanvasRef}
          className={styles.faceMesh}
          aria-hidden="true"
        />

        {screenFlash && <div className={styles.screenFlash} aria-hidden="true" />}

        {/* MARK: Header */}

        <div className={styles.header}>
          <div className={styles.cameraChecks} aria-label="สถานะการจัดกล้อง">
            <span
              className={`${styles.cameraCheck} ${
                cameraChecks.lighting === "ready"
                  ? styles.cameraCheckReady
                  : styles.cameraCheckNotReady
              }`}
            >
              แสง
            </span>
            <span
              className={`${styles.cameraCheck} ${
                cameraChecks.position === "ready"
                  ? styles.cameraCheckReady
                  : styles.cameraCheckNotReady
              }`}
            >
              ตำแหน่งของหน้า
            </span>
            <span
              className={`${styles.cameraCheck} ${
                cameraChecks.lookingStraight === "ready"
                  ? styles.cameraCheckReady
                  : styles.cameraCheckNotReady
              }`}
            >
              มองตรง
            </span>
          </div>

          <h1>
            {faceStatus === "not-found" && "ไม่พบใบหน้า กรุณามองกล้อง"}
            {faceStatus === "too-far" && "เขยิบเข้ามาใกล้กล้องอีกนิดได้ไหม?"}
            {faceStatus === "too-close" && "ถอยออกจากกล้องอีกนิดนะ"}
            {faceStatus === "off-center" && "จัดใบหน้าให้อยู่ตรงกลางกรอบ"}
            {faceStatus === "ready" && "ดีมาก อยู่ในตำแหน่งที่พอดีแล้ว"}
            {faceStatus === "checking" && "กำลังตรวจตำแหน่งใบหน้า..."}
            {faceStatus === "unsupported" &&
              "เบราว์เซอร์นี้ไม่รองรับการตรวจใบหน้าอัตโนมัติ"}
          </h1>

          <p>
            {faceStatus === "ready"
              ? "สามารถกดถ่ายภาพได้เลย"
              : faceStatus === "unsupported"
                ? "กรุณาจัดใบหน้าให้อยู่ในกรอบแล้วกดถ่ายภาพ"
                : "กรุณาจัดใบหน้าให้อยู่ในกรอบ"}
          </p>
        </div>

        {/* MARK: Camera Error */}

        {cameraError && (
          <div className={styles.error}>
            <p>{cameraError}</p>

            <button type="button" onClick={startCamera}>
              เปิดกล้องอีกครั้ง
            </button>
          </div>
        )}

        {/* MARK: Controls */}

        <div className={styles.controls}>
          {/* Gallery */}

          <ImageUploader onImageChange={handleGalleryImage} />

          {/* Capture */}

          <button
            type="button"
            className={styles.captureButton}
            onClick={handleCapture}
            disabled={
              !cameraReady ||
              isCapturing ||
              isValidatingImage
            }
            aria-label="ถ่ายภาพ"
          >
            <img
              src="/images/capture.png"
              alt=""
              className={styles.captureIcon}
            />
          </button>

          {/* Flash */}

          <button
            type="button"
            className={`${styles.flashButton} ${
              flash ? styles.flashActive : ""
            }`}
            onClick={handleFlash}
            aria-pressed={flash}
            aria-label="แฟลช"
          >
            <img
              src={flash ? "/images/flash-on.png" : "/images/flash-off.png"}
              alt=""
              className={styles.flashIcon}
            />

            <small>แฟลช</small>
          </button>
        </div>
      </div>
    </main>
  );
}
