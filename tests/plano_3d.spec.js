// OBSOLETA (14 dic): este archivo probaba «Materializar plano» (F4d) y la «Presentación 20-nov» (cubierta, pisos por habitación, vanos 3D).
// Esas funciones se quitaron a petición tuya (el plano ahora solo excava las zanjas), así que sus ~40 pruebas ya no tienen qué probar.
// Puedes borrar este archivo: se deja casi vacío solo para que `playwright test` no falle por pruebas de funciones que ya no existen.
import { test } from '@playwright/test';

test.skip('plano_3d: obsoleta (Materializar plano se eliminó el 14 dic)', () => { });
