// Se carga con --import antes de las pruebas: hace que "@aws-sdk/..." apunte a
// los stubs de lambda/test/stubs (el SDK real solo existe dentro de AWS Lambda).
import { register } from "node:module";
register(new URL("./hooks.mjs", import.meta.url));
