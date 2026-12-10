/**
 * bd_worker.js — PostgreSQL (PGlite) en un HILO APARTE (Web Worker de tipo modulo).
 *
 * Por que: PGlite son ~16 MB (pglite.wasm 9.7 MB + pglite.data 6.1 MB). Compilarlo e iniciar la base en el hilo principal
 * congelaba la pagina 1-4 s (el "lagazo" al tocar el carro justo despues de abrir). Aqui se descarga, compila y ejecuta
 * en otro hilo: el dibujo 3D y los clics nunca esperan a la base. La pagina habla con este hilo con PGliteWorker
 * (misma API: query/exec), y si hay varias pestañas abiertas solo una (la "lider") mantiene la base.
 */
import { PGlite } from './vendor/pglite/index.js';            // copia local de PGlite 0.5.8 (funciona sin internet)
import { worker } from './vendor/pglite/worker/index.js';

worker({ async init(opciones) { const db = new PGlite((opciones && opciones.dataDir) || 'idb://camaro_db'); await db.waitReady; return db; } });
