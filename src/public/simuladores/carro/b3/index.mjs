// b3/index.mjs — "B3": capa de escena del simulador implementada sobre Babylon.js (>= 9.1, cargado por CDN).
import * as M from './math.mjs';
import * as G from './geometry.mjs';
import * as S from './shapes.mjs';
import * as SC from './scene.mjs';
import * as R from './raycaster.mjs';
import { WebGLRenderer } from './renderer.mjs';
import { OrbitControls } from './controls.mjs';
import { GLTFLoader } from './gltf.mjs';
import { EnvCube, renderEnvCube } from './env.mjs';
export const B3 = { ...M, ...G, ...S, ...SC, ...R, WebGLRenderer, OrbitControls, GLTFLoader, EnvCube, renderEnvCube };
export default B3;
export function installGlobal() { globalThis.B3 = B3; return B3; }
