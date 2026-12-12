# 3D Studio Asset Provenance

The studio background is generated locally by `createBackdropTexture` in
`../materials.ts`. Issue #137 replaced the compressed WebP with an analytic
graphite gradient and deterministic monochrome dithering before quantization.
The texture uses no external image, network or third-party assets.
