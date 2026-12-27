/**
 * npm run recover -- someone@example.com https://my.site [--remote]
 *
 * For whoever has forgotten their password and gets no email: prints a link that
 * lets them choose another. It works once and for an hour: only give it to them.
 */
import { owner } from "./catalog/database.mts";

const args = process.argv.slice(2);
const email = args.find((a) => a.includes("@"));
const site = args.find((a) => /^https?:/.test(a));
if (!email || !site) throw new Error("Usage: npm run recover -- someone@example.com https://my.site [--remote]");
const { db } = owner(args.includes("--remote"));
const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: new URL("/password", site).href } });
if (error) throw new Error(error.message);
console.log(data.properties.action_link);
