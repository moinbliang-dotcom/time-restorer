// Inference is synchronous inside MediaPipe. Keep it off the game's animation thread.
const visionBase = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/";
const modelPath = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let detector;

async function initialize() {
  const {FilesetResolver, HandLandmarker} = await import(visionBase + "vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(visionBase + "wasm");
  detector = await HandLandmarker.createFromOptions(files, {
    baseOptions: {modelAssetPath:modelPath, delegate:"CPU"},
    canvas:new OffscreenCanvas(1,1), runningMode:"VIDEO", numHands:2,
    minHandDetectionConfidence:.6, minHandPresenceConfidence:.6, minTrackingConfidence:.6
  });
  self.postMessage({ready:true});
}

self.onmessage = ({data}) => {
  try {
    const result = detector.detectForVideo(data.bitmap, data.time);
    const multiHandedness = result.handedness.map(([category]) => ({
      // Match the legacy detector's labels for the same unmirrored input.
      label:category.categoryName === "Right" ? "Left" : "Right",
      score:category.score
    }));
    self.postMessage({multiHandLandmarks:result.landmarks, multiHandedness});
  } catch (error) {
    self.postMessage({error:String(error)});
  } finally {
    data.bitmap.close();
  }
};

initialize().catch(error => self.postMessage({error:String(error)}));
