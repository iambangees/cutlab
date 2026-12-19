/* CutLab auto-captions worker (Day 5).
   Whisper via Transformers.js, fully on-device: the only network use
   is downloading the model once (browser-cached afterwards). Audio
   never leaves the phone. Word timestamps are requested first; stock
   ONNX exports may lack alignment heads, so segment timestamps are
   the honest fallback (the UI spreads words across each segment). */
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
let transcriber = null;
let loadedModelId = null;

self.onmessage = async (e) => {
  const msg = e.data || {};
  if (msg.type !== 'transcribe') return;
  const post = (m) => self.postMessage(m);
  try {
    if (!transcriber || loadedModelId !== msg.modelId) {
      post({ type: 'status', stage: 'loading', text: 'Loading speech model…' });
      const tf = await import(TRANSFORMERS_CDN);
      if (tf.env) tf.env.allowLocalModels = false;
      transcriber = await tf.pipeline('automatic-speech-recognition', msg.modelId, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (p) => {
          if (p && p.status === 'progress' && p.total) {
            post({ type: 'progress', loaded: p.loaded || 0, total: p.total, file: p.file || '' });
          } else if (p && p.status) {
            post({ type: 'status', stage: p.status, text: 'Preparing model…' });
          }
        },
      });
      loadedModelId = msg.modelId;
    }
    post({ type: 'status', stage: 'transcribing', text: 'Listening to your audio…' });
    const audio = new Float32Array(msg.audio);
    let result = null;
    let wordTimed = false;
    try {
      result = await transcriber(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: 'word',
      });
      wordTimed = !!(result && result.chunks && result.chunks.length);
    } catch (wordErr) {
      result = await transcriber(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
      });
      wordTimed = false;
    }
    post({
      type: 'result',
      text: (result && result.text) || '',
      chunks: (result && result.chunks) || [],
      wordTimed,
    });
  } catch (err) {
    transcriber = null;
    loadedModelId = null;
    post({ type: 'error', message: String((err && err.message) || err) });
  }
};
