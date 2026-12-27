/**
 * Web notifications, by the book: the message is encrypted for one device
 * (RFC 8291) and signed so that its maker knows who sends it (RFC 8292). It only
 * runs on the server, because it needs the private key.
 */
export type Device = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string };

type Bytes = Uint8Array<ArrayBuffer>;
const text = (s: string) => new TextEncoder().encode(s) as Bytes;
export const toB64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b).toString("base64url");
export const fromB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url")) as Bytes;
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts)) as Bytes;

const HOSTS = [/^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
/** We write to addresses that come from browsers: only to those that deliver notifications. */
export function deliverable(endpoint: string): boolean {
  try {
    const { protocol, hostname, port } = new URL(endpoint);
    return protocol === "https:" && !port && HOSTS.some((h) => h.test(hostname));
  } catch {
    return false;
  }
}

/** A P-256 private key needs its public half next to it. */
const jwk = (k: VapidKeys) => {
  const p = fromB64(k.publicKey);
  return { kty: "EC", crv: "P-256", d: k.privateKey, x: toB64(p.slice(1, 33)), y: toB64(p.slice(33, 65)) };
};

export async function newVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey: toB64(await crypto.subtle.exportKey("raw", pair.publicKey)), privateKey: d! };
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** `own` and `salt` are new each time; they are only given to check the example of the standard. */
export async function encrypt(message: string, to: Pick<Device, "p256dh" | "auth">, own?: VapidKeys, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const pair = own
    ? { privateKey: await crypto.subtle.importKey("jwk", jwk(own), curve, false, ["deriveBits"]), publicKey: fromB64(own.publicKey) }
    : await crypto.subtle.generateKey(curve, false, ["deriveBits"]).then(async (k) => ({ privateKey: k.privateKey, publicKey: new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)) }));
  const theirs = fromB64(to.p256dh);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, curve, false, []) }, pair.privateKey, 256));
  const secret = await hkdf(fromB64(to.auth), shared, join(text("WebPush: info\0"), theirs, pair.publicKey), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, secret, text("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, secret, text("Content-Encoding: nonce\0"), 12);
  // The 2 says that this piece is the last one.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(text(message), new Uint8Array([2]))));
  const size = new Uint8Array([0, 0, 16, 0]); // 4096
  return join(salt, size, new Uint8Array([pair.publicKey.length]), pair.publicKey, sealed);
}

/** Says who we are to the one who delivers. `contact` is a web address or a mailto:. */
export async function signature(endpoint: string, contact: string, keys: VapidKeys, now = Date.now()): Promise<string> {
  const part = (o: object) => toB64(text(JSON.stringify(o)));
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey("jwk", jwk(keys), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return `vapid t=${body}.${toB64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(body)))}, k=${keys.publicKey}`;
}

/** "gone" = that device doesn't want them any more. */
export async function push(to: Device, message: object, contact: string, keys: VapidKeys): Promise<"sent" | "gone" | "failed"> {
  if (!deliverable(to.endpoint)) return "gone";
  try {
    const res = await fetch(to.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: await signature(to.endpoint, contact, keys),
        "content-type": "application/octet-stream",
        "content-encoding": "aes128gcm",
        // If the phone is off, it still makes sense for a few hours. One replaces the other.
        ttl: String(4 * 3600),
        topic: "gentag-today",
        urgency: "normal",
      },
      body: await encrypt(JSON.stringify(message), to),
    });
    if (res.ok) return "sent";
    if (res.status === 404 || res.status === 410) return "gone";
    console.error("push", new URL(to.endpoint).hostname, res.status, (await res.text()).slice(0, 200));
    return "failed";
  } catch (e) {
    console.error("push", (e as Error).message);
    return "failed";
  }
}
