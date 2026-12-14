import { MemoryStore, type Store } from "@victoria/domain";
import { createApp } from "./app.js";
import { readConfig } from "./config.js";
import { createFirestoreStore, probeFirestore } from "./data/firestore.js";
import { ensureAdmin, seedDemo } from "./data/seed.js";

const config = readConfig();
let store: Store;
if (config.dataStore === "firestore") {
  if (!config.firebase) {
    throw new Error("DATA_STORE=firestore sin configuración válida. No se abrió ninguna conexión.");
  }
  store = createFirestoreStore(config.firebase);
  await probeFirestore(store);
  console.log(`Firestore listo para el proyecto ${config.firebase.projectId}. El navegador no escribe en la base.`);
} else {
  store = new MemoryStore();
  console.log("DATA_STORE=memory. No hay conexión con Firestore.");
}

await ensureAdmin(store, config);
await seedDemo(store, config);

const app = createApp(store, config);
app.listen(config.port, () => {
  console.log(`Victoria Inventario API escuchando en el puerto ${config.port} (${store.kind}).`);
});
