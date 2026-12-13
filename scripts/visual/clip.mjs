// CLIP/SigLIP zero-shot via ONNX Runtime (transformers.js), na CPU, opcional. Desligado por padrão.
// Liga com VISUAL_CLIP=1 e o pacote @huggingface/transformers instalado (não é dependência obrigatória).
// VISUAL_CLIP_MODEL: Xenova/clip-vit-base-patch32 (padrão, ~90 MB q8) ou Xenova/siglip-base-patch16-224.
// O modelo é baixado do Hugging Face na primeira carga e fica no cache do container.
// Devolve { score(bytes, labels) -> probabilidades na ordem dos labels } ou null (validador segue sem CLIP).
export async function loadClip({
  enabled = process.env.VISUAL_CLIP === '1',
  model = process.env.VISUAL_CLIP_MODEL || 'Xenova/clip-vit-base-patch32',
  importer = (m) => import(m),
} = {}) {
  if (!enabled) return null;
  let tf;
  try {
    tf = await importer('@huggingface/transformers');
  } catch {
    console.log('CLIP desligado: @huggingface/transformers não instalado');
    return null;
  }
  let pipe;
  try {
    pipe = await tf.pipeline('zero-shot-image-classification', model, { dtype: 'q8' });
  } catch (e) {
    console.log(`CLIP desligado: modelo ${model} não carregou (${e.message})`);
    return null;
  }
  console.log(`CLIP ligado: ${model}`);
  return {
    model,
    async score(bytes, labels) {
      const image = await tf.RawImage.fromBlob(new Blob([bytes]));
      const res = await pipe(image, labels);
      return labels.map((l) => res.find((r) => r.label === l)?.score ?? 0);
    },
  };
}
