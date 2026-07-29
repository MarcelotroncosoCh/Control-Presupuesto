import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function getDb() {
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Configura la base de datos D1 antes de ejecutar la aplicación."
    );
  }

  return drizzle(env.DB, { schema });
}
