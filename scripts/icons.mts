/**
 * Draws the app's icons from the cactus in src/components/Cactus.tsx.
 * Run it after changing the cactus: npm run icons
 */
import { writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import * as cactusModule from "../src/components/Cactus.tsx";

// Out here the component arrives wrapped once more than inside the app.
const inner = cactusModule.default as unknown as { default?: typeof cactusModule.default };
const Cactus = inner.default ?? cactusModule.default;

const BACKGROUND = "#bfe6ff";
const cactus = renderToStaticMarkup(createElement(Cactus)).replace(/^<svg[^>]*>|<\/svg>$/g, "");

/**
 * `width` and `top`: how much of the square the cactus takes, out of 100, and
 * where it starts. Big enough for its face to be seen, its pot goes out below.
 * Android cuts the edges of "maskable" icons.
 */
const icon = (width: number, top: number, radius = 0) => {
  const scale = width / 120;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><clipPath id="edge"><rect width="100" height="100" rx="${radius}"/></clipPath><g clip-path="url(#edge)"><rect width="100" height="100" fill="${BACKGROUND}"/><g transform="translate(${(100 - width) / 2} ${top}) scale(${scale})">${cactus}</g></g></svg>`;
};
const png = (svg: string, size: number) => sharp(Buffer.from(svg), { density: 72 * (size / 100) * 2 }).resize(size, size).png().toBuffer();

/** An .ico with one PNG inside: old, but browsers still ask for it. */
function ico(image: Buffer, size: number): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(1, 4); // with one image
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(image.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, image]);
}

const round = icon(96, 6, 22);
await writeFile("src/app/icon.svg", round);
await writeFile("src/app/favicon.ico", ico(await png(round, 32), 32));
await writeFile("src/app/apple-icon.png", await png(icon(92, 10), 180));
await writeFile("public/icon-192.png", await png(round, 192));
await writeFile("public/icon-512.png", await png(round, 512));
await writeFile("public/icon-maskable-512.png", await png(icon(66, 16), 512));
// Android only keeps the outline of this one, for the bar at the top.
const outline = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 120 128">${cactus}</svg>`)).resize(96, 96, { fit: "contain", background: "#0000" }).extractChannel("alpha").toBuffer();
await writeFile("public/badge.png", await sharp({ create: { width: 96, height: 96, channels: 3, background: "#fff" } }).joinChannel(outline, { raw: undefined }).png().toBuffer());
console.log("Icons drawn.");
