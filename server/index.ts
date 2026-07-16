import "dotenv/config";
import { createApp } from "./app.js";

const configuredPort = Number(process.env.PORT ?? 8080);
const port =
  Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 8080;

createApp().listen(port, "0.0.0.0", () => {
  console.info(`[server] listening on 0.0.0.0:${port}`);
});
