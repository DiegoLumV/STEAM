// b3/instalar.mjs — publica la capa de escena B3 como global (el resto de los modulos del simulador la usan como `B3`).
import { installGlobal } from './index.mjs';
installGlobal();
