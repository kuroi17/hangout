/**
 * hngt — Open-Source In-Browser Doodle Guard (Zero Cloud / Zero Dependencies)
 * Tiny BatchNorm-fused 3-layer CNN (1 -> 16 -> 24 -> 32 -> 64 -> 24 -> 1)
 * trained on open-source QuickDraw + studiomoniker/Quickdraw-appendix sketches.
 * Runs in < 5ms directly inside the user's browser from a ~48 KB weights file.
 */

(function () {
  "use strict";

  const WEIGHTS_URL = "assets/doodle-guard.bin?v=1";
  const BLOCK_THRESHOLD = 0.85;

  // Exact tensor sizes matching train_doodle_guard_v2.py export order
  const SHAPES = [
    ["w1", 16 * 1 * 3 * 3],
    ["b1", 16],
    ["w2", 24 * 16 * 3 * 3],
    ["b2", 24],
    ["w3", 32 * 24 * 3 * 3],
    ["b3", 32],
    ["fw1", 24 * 64],
    ["fb1", 24],
    ["fw2", 1 * 24],
    ["fb2", 1],
  ];

  let weightsPromise = null;
  let cachedWeights = null;

  function loadWeights() {
    if (cachedWeights) return Promise.resolve(cachedWeights);
    if (weightsPromise) return weightsPromise;

    weightsPromise = fetch(WEIGHTS_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const all = new Float32Array(buf);
        const w = {};
        let offset = 0;
        for (const [name, len] of SHAPES) {
          if (offset + len > all.length) throw new Error("Weight size mismatch");
          w[name] = all.subarray(offset, offset + len);
          offset += len;
        }
        cachedWeights = w;
        return w;
      })
      .catch(() => {
        weightsPromise = null;
        return null;
      });
    return weightsPromise;
  }

  function conv3x3ReluPool2(input, inC, inH, inW, weight, bias, outC) {
    const outH = inH >> 1;
    const outW = inW >> 1;
    const out = new Float32Array(outC * outH * outW);
    const inPlane = inH * inW;
    const outPlane = outH * outW;

    for (let oc = 0; oc < outC; oc++) {
      const b = bias[oc];
      const wOcBase = oc * inC * 9;
      const outOcBase = oc * outPlane;

      for (let oy = 0; oy < outH; oy++) {
        const iy0 = oy << 1;
        for (let ox = 0; ox < outW; ox++) {
          const ix0 = ox << 1;
          let maxVal = 0; // ReLU clamps negative activations to 0 before MaxPool

          for (let py = 0; py < 2; py++) {
            const iy = iy0 + py;
            for (let px = 0; px < 2; px++) {
              const ix = ix0 + px;
              let acc = b;
              for (let ic = 0; ic < inC; ic++) {
                const inBase = ic * inPlane;
                const wBase = wOcBase + ic * 9;
                for (let ky = -1; ky <= 1; ky++) {
                  const sy = iy + ky;
                  if (sy < 0 || sy >= inH) continue;
                  const rowOff = inBase + sy * inW;
                  const wRow = wBase + (ky + 1) * 3;
                  for (let kx = -1; kx <= 1; kx++) {
                    const sx = ix + kx;
                    if (sx < 0 || sx >= inW) continue;
                    acc += input[rowOff + sx] * weight[wRow + (kx + 1)];
                  }
                }
              }
              if (acc > maxVal) maxVal = acc;
            }
          }
          out[outOcBase + oy * outW + ox] = maxVal;
        }
      }
    }
    return out;
  }

  function forwardScore(input32, w) {
    const x1 = conv3x3ReluPool2(input32, 1, 32, 32, w.w1, w.b1, 16); // 16x16x16
    const x2 = conv3x3ReluPool2(x1, 16, 16, 16, w.w2, w.b2, 24); // 24x8x8
    const x3 = conv3x3ReluPool2(x2, 24, 8, 8, w.w3, w.b3, 32); // 32x4x4

    // Global AvgPool + Global MaxPool -> 64 features
    const feat = new Float32Array(64);
    for (let c = 0; c < 32; c++) {
      const base = c * 16;
      let sum = 0;
      let mx = 0;
      for (let i = 0; i < 16; i++) {
        const v = x3[base + i];
        sum += v;
        if (v > mx) mx = v;
      }
      feat[c] = sum / 16;
      feat[32 + c] = mx;
    }

    // FC1 (64 -> 24) + ReLU
    const h = new Float32Array(24);
    for (let o = 0; o < 24; o++) {
      let acc = w.fb1[o];
      const row = o * 64;
      for (let i = 0; i < 64; i++) {
        acc += feat[i] * w.fw1[row + i];
      }
      h[o] = acc > 0 ? acc : 0;
    }

    // FC2 (24 -> 1) + Sigmoid
    let logit = w.fb2[0];
    for (let i = 0; i < 24; i++) {
      logit += h[i] * w.fw2[i];
    }
    return 1 / (1 + Math.exp(-logit));
  }

  function extractSketch32(sourceCanvas) {
    if (!sourceCanvas) return null;
    const sw = sourceCanvas.width;
    const sh = sourceCanvas.height;
    const sctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    if (!sctx || !sw || !sh) return null;

    const imgData = sctx.getImageData(0, 0, sw, sh).data;
    // Build pure ink-intensity canvas (matches training: white lines on black background)
    const inkCanvas = document.createElement("canvas");
    inkCanvas.width = sw;
    inkCanvas.height = sh;
    const ictx = inkCanvas.getContext("2d");
    const outImg = ictx.createImageData(sw, sh);
    const dst = outImg.data;

    let minX = sw;
    let minY = sh;
    let maxX = -1;
    let maxY = -1;
    let inkPixels = 0;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4;
        const a = imgData[idx + 3];
        if (a < 24) continue;
        const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        // Non-white strokes OR vivid colored strokes count as ink
        const darkness = Math.max(0, (255 - lum) / 255) * (a / 255);
        const sat =
          (Math.max(imgData[idx], imgData[idx + 1], imgData[idx + 2]) -
            Math.min(imgData[idx], imgData[idx + 1], imgData[idx + 2])) /
          255;
        const val = Math.min(1, Math.max(darkness * 1.35, sat * (a / 255) * 0.9));
        if (val > 0.14) {
          const byte = Math.round(val * 255);
          dst[idx] = byte;
          dst[idx + 1] = byte;
          dst[idx + 2] = byte;
          dst[idx + 3] = 255;
          inkPixels += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    // Too tiny / empty doodle -> always safe
    if (inkPixels < 25 || maxX <= minX || maxY <= minY) return null;
    ictx.putImageData(outImg, 0, 0);

    // Smooth bilinear downscale from tight crop into 32x32 + peak normalize (exact training match!)
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const scale = 24 / Math.max(bw, bh);
    const nw = Math.max(1, Math.round(bw * scale));
    const nh = Math.max(1, Math.round(bh * scale));
    const ox = Math.floor((32 - nw) / 2);
    const oy = Math.floor((32 - nh) / 2);

    const small = document.createElement("canvas");
    small.width = 32;
    small.height = 32;
    const smCtx = small.getContext("2d", { willReadFrequently: true });
    smCtx.fillStyle = "#000000";
    smCtx.fillRect(0, 0, 32, 32);
    smCtx.imageSmoothingEnabled = true;
    smCtx.imageSmoothingQuality = "high";
    smCtx.drawImage(inkCanvas, minX, minY, bw, bh, ox, oy, nw, nh);

    const smData = smCtx.getImageData(0, 0, 32, 32).data;
    const arr = new Float32Array(32 * 32);
    let peak = 0;
    for (let i = 0; i < 1024; i++) {
      const v = smData[i * 4] / 255;
      arr[i] = v;
      if (v > peak) peak = v;
    }
    if (peak > 0.05) {
      for (let i = 0; i < 1024; i++) {
        arr[i] = Math.min(1, arr[i] / peak);
      }
    }
    return arr;
  }

  function rotate90(arr) {
    const out = new Float32Array(1024);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        out[x * 32 + (31 - y)] = arr[y * 32 + x];
      }
    }
    return out;
  }

  async function checkCanvas(canvas) {
    const input = extractSketch32(canvas);
    if (!input) return { safe: true, score: 0 };
    const w = await loadWeights();
    if (!w) return { safe: true, score: 0 }; // Fail-open gracefully if weights unavailable

    const s0 = forwardScore(input, w);
    const s90 = forwardScore(rotate90(input), w);
    // Primary upright check + slightly stricter rotated check to avoid false positives on sideways hats/faces
    const score = Math.max(s0, s90 * 0.94);
    return { safe: score < BLOCK_THRESHOLD, score };
  }

  window.HngtDoodleGuard = {
    preload: loadWeights,
    checkCanvas,
  };
})();
