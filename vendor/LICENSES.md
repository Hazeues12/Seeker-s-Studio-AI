# Vendored libraries

Every file under `vendor/` is third-party code, kept unmodified except where noted below. Only permissive licences are used (MIT, or MPL-2.0 for an unmodified file).

| Library | Version and licence | Files | Source |
|---|---|---|---|
| PixiJS | PixiJS 8.23.0 — MIT | `pixi.min.js`, `pixi-unsafe-eval.min.js` | https://github.com/pixijs/pixijs |
| Mediabunny | Mediabunny 1.61.6 — MPL-2.0 | `mediabunny.min.js` (unmodified; the WASM AAC add-on `mediabunny-aac-encoder.min.js` is kept but never loaded, because the Mason security policy blocks WebAssembly) | https://github.com/Vanilagy/mediabunny |
| three.js | three.js 0.187.0 — MIT | `three/three.module.js`, `three/three.core.js`, `three/GLTFLoader.js`, `three/BufferGeometryUtils.js`, `three/SkeletonUtils.js` | https://github.com/mrdoob/three.js |
| three-vrm | @pixiv/three-vrm 3.6.1 — MIT | `three/three-vrm.module.js` | https://github.com/pixiv/three-vrm |

**Modification:** in the `three/` files, imports of `three` and `three/addons/...` are rewritten to relative paths by `scripts/vendor-three.mjs`. The Mason Live security policy forbids inline import maps, so the bare names can't be mapped in the page. Nothing else is changed. Each file starts with a comment naming its package, version and licence.
