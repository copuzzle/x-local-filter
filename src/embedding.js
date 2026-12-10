import { env, pipeline } from '@huggingface/transformers';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = new URL('./models/', self.location.href).href;
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = new URL('./ort/', self.location.href).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
let encoder;

// Keep X posts short enough for CPU inference and within the E5 context window.
async function embed(texts) {
  encoder ??= pipeline('feature-extraction', 'multilingual-e5-small', {
    device: 'wasm',
    dtype: 'q8',
  }).catch(error => {
    encoder = undefined;
    throw error;
  });
  const extract = await encoder;
  const inputs = texts.map(text => 'query: ' + text.slice(0, 800));
  const output = await extract(inputs, {
    pooling: 'mean',
    normalize: true,
  });
  return output.tolist();
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ vectors: await embed(data) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
