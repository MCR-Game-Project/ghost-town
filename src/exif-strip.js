// Removes GPS location from a photo's metadata, in place, without changing the
// file size or touching the picture itself. Used by the upload page (before a
// photo leaves the contributor's device) and again by the server.
//
// It handles the Exif block inside JPEG, PNG, WebP and HEIC files: the GPS
// section of the Exif data is blanked out, and any GPS values in an XMP packet
// are overwritten with spaces. Returns true if anything was removed.

const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

function zeroGpsInTiff(u8, start, end) {
  if (start + 8 > end) return false;
  const little = u8[start] === 0x49 && u8[start + 1] === 0x49;
  const big = u8[start] === 0x4d && u8[start + 1] === 0x4d;
  if (!little && !big) return false;
  const u16 = (at) => (little ? u8[at] | (u8[at + 1] << 8) : (u8[at] << 8) | u8[at + 1]);
  const u32 = (at) =>
    (little
      ? u8[at] | (u8[at + 1] << 8) | (u8[at + 2] << 16) | (u8[at + 3] << 24)
      : (u8[at] << 24) | (u8[at + 1] << 16) | (u8[at + 2] << 8) | u8[at + 3]) >>> 0;
  if (u16(start + 2) !== 42) return false;
  const ifd0 = start + u32(start + 4);
  if (ifd0 + 2 > end) return false;
  const count = u16(ifd0);
  if (count === 0 || count > 400 || ifd0 + 2 + count * 12 > end) return false;
  let gps = -1;
  for (let i = 0; i < count; i += 1) {
    const entry = ifd0 + 2 + i * 12;
    const type = u16(entry + 2);
    if (type < 1 || type > 12) return false;
    if (u16(entry) === 0x8825) gps = start + u32(entry + 8);
  }
  if (gps < 0 || gps + 2 > end) return false;
  const gpsCount = u16(gps);
  if (gpsCount > 100 || gps + 2 + gpsCount * 12 > end) return false;
  for (let i = 0; i < gpsCount; i += 1) {
    const entry = gps + 2 + i * 12;
    const type = u16(entry + 2);
    const size = (TYPE_SIZE[type] || 0) * u32(entry + 4);
    if (size > 4) {
      const at = start + u32(entry + 8);
      if (at >= start && at + size <= end) u8.fill(0, at, at + size);
    }
    u8.fill(0, entry, entry + 12);
  }
  u8.fill(0, gps, gps + 2);
  return gpsCount > 0;
}

function isExifHeader(u8, at) {
  // "Exif\0\0" followed by a TIFF byte-order mark.
  return (
    u8[at] === 0x45 && u8[at + 1] === 0x78 && u8[at + 2] === 0x69 && u8[at + 3] === 0x66 &&
    u8[at + 4] === 0 && u8[at + 5] === 0 &&
    ((u8[at + 6] === 0x49 && u8[at + 7] === 0x49) || (u8[at + 6] === 0x4d && u8[at + 7] === 0x4d))
  );
}

function blankXmpGps(u8, start, end) {
  // XMP is plain text. Blank out exif:GPS... attribute values and elements.
  let text = "";
  const step = 65536;
  for (let at = start; at < end; at += step) {
    text += String.fromCharCode.apply(null, u8.subarray(at, Math.min(end, at + step)));
  }
  let changed = false;
  const patterns = [/exif:GPS[A-Za-z]*\s*=\s*"([^"]*)"/g, /<exif:GPS([A-Za-z]*)>([\s\S]*?)<\/exif:GPS\1>/g];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const value = match[match.length - 1];
      if (!value.trim()) continue;
      const offset = match.index + match[0].lastIndexOf(value);
      u8.fill(0x20, start + offset, start + offset + value.length);
      changed = true;
    }
  }
  return changed;
}

function stripJpeg(u8) {
  let changed = false;
  let at = 2;
  while (at + 4 <= u8.length && u8[at] === 0xff) {
    const marker = u8[at + 1];
    if (marker === 0xda || marker === 0xd9) break; // start of picture data
    const length = (u8[at + 2] << 8) | u8[at + 3];
    const body = at + 4;
    const end = Math.min(u8.length, at + 2 + length);
    if (marker === 0xe1) {
      if (isExifHeader(u8, body)) changed = zeroGpsInTiff(u8, body + 6, end) || changed;
      else changed = blankXmpGps(u8, body, end) || changed;
    }
    at += 2 + length;
  }
  return changed;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(u8, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function stripPng(u8) {
  let changed = false;
  let at = 8;
  while (at + 12 <= u8.length) {
    const length = ((u8[at] << 24) | (u8[at + 1] << 16) | (u8[at + 2] << 8) | u8[at + 3]) >>> 0;
    const type = String.fromCharCode(u8[at + 4], u8[at + 5], u8[at + 6], u8[at + 7]);
    const body = at + 8;
    const end = body + length;
    if (end + 4 > u8.length) break;
    let hit = false;
    if (type === "eXIf") hit = zeroGpsInTiff(u8, body, end);
    if (type === "iTXt" || type === "tEXt") hit = blankXmpGps(u8, body, end);
    if (hit) {
      const crc = crc32(u8, at + 4, end);
      u8[end] = crc >>> 24;
      u8[end + 1] = (crc >>> 16) & 0xff;
      u8[end + 2] = (crc >>> 8) & 0xff;
      u8[end + 3] = crc & 0xff;
      changed = true;
    }
    if (type === "IEND") break;
    at = end + 4;
  }
  return changed;
}

function stripWebp(u8) {
  let changed = false;
  let at = 12;
  while (at + 8 <= u8.length) {
    const type = String.fromCharCode(u8[at], u8[at + 1], u8[at + 2], u8[at + 3]);
    const length = (u8[at + 4] | (u8[at + 5] << 8) | (u8[at + 6] << 16) | (u8[at + 7] << 24)) >>> 0;
    const body = at + 8;
    const end = Math.min(u8.length, body + length);
    if (type === "EXIF") {
      const tiff = isExifHeader(u8, body) ? body + 6 : body;
      changed = zeroGpsInTiff(u8, tiff, end) || changed;
    }
    if (type === "XMP ") changed = blankXmpGps(u8, body, end) || changed;
    at = body + length + (length & 1);
  }
  return changed;
}

function stripIsoBmff(u8) {
  // HEIC keeps its Exif item as "Exif\0\0" plus a TIFF block somewhere in the file.
  let changed = false;
  let at = 0;
  while ((at = u8.indexOf(0x45, at)) !== -1 && at + 8 < u8.length) {
    if (isExifHeader(u8, at)) changed = zeroGpsInTiff(u8, at + 6, u8.length) || changed;
    at += 1;
  }
  return changed;
}

export function photoKind(u8) {
  if (u8.length < 12) return null;
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return { mime: "image/png", ext: "png" };
  const ascii = (from, to) => String.fromCharCode(...u8.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"].includes(brand)) {
      return { mime: "image/heic", ext: "heic" };
    }
  }
  return null;
}

export function stripGps(u8) {
  const kind = photoKind(u8);
  if (!kind) return false;
  if (kind.ext === "jpg") return stripJpeg(u8);
  if (kind.ext === "png") return stripPng(u8);
  if (kind.ext === "webp") return stripWebp(u8);
  return stripIsoBmff(u8);
}
