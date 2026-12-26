/**
 * Draws the app's icons from the parrot in src/components/Parrot.tsx.
 * Run it after changing the parrot: npm run icons
 */
import { writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import * as parrotModule from "../src/components/Parrot.tsx";

// Out here the component arrives wrapped once more than inside the app.
const inner = parrotModule.default as unknown as { default?: typeof parrotModule.default };
const Parrot = inner.default ?? parrotModule.default;

const BACKGROUND = "#bfe6ff";
const parrot = renderToStaticMarkup(createElement(Parrot)).replace(/^<svg[^>]*>|<\/svg>$/g, "");

/** `room`: how much of the square the parrot takes. Android cuts the edges of "maskable" icons. */
const icon = (room: number, radius = 0) => {
  const scale = (100 * room) / 120;
  const at = (100 - 120 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${radius}" fill="${BACKGROUND}"/><g transform="translate(${at} ${at}) scale(${scale})">${parrot}</g></svg>`;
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

const round = icon(0.86, 22);
await writeFile("src/app/icon.svg", round);
await writeFile("src/app/favicon.ico", ico(await png(round, 32), 32));
await writeFile("src/app/apple-icon.png", await png(icon(0.82), 180));
await writeFile("public/icon-192.png", await png(round, 192));
await writeFile("public/icon-512.png", await png(round, 512));
await writeFile("public/icon-maskable-512.png", await png(icon(0.62), 512));
console.log("Icons drawn.");
