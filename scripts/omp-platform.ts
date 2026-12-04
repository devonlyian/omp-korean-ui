// omp words some settings by platform, partly at import time (macOS-only choices, key glyphs).
// Load the native addon for the real host first, then pin macOS before the settings load so
// the snapshot reads the same text on every runner.
import "@oh-my-pi/pi-natives";

Object.defineProperty(process, "platform", { value: "darwin" });
