import { VideoEmbedManager } from "./modules/video-embed-manager.js";
import { Video2026Manager } from "./design/video-2026.js";
import { setRuntime } from "./design/runtime.js";

export const videoApi = { VideoEmbedManager, Video2026Manager, setRuntime };
Object.assign(window, { __meetergoVideo: videoApi });
