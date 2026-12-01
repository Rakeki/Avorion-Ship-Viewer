// Runs the frame balancer off the main thread: post { blocks, options }, get { progress } messages, then { result }.
import { balanceFrames } from './balance.js';

self.onmessage = (e) => {
  const { blocks, options } = e.data;
  try {
    const result = balanceFrames(blocks, { ...options, onProgress: (p) => self.postMessage({ progress: p }) });
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err.message || String(err) });
  }
};
