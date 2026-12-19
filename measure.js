const fs = require('fs');
const zlib = require('zlib');

function decodePNG(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let width, height, bitDepth, colorType, interlace;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
  if (!channels) throw new Error('unsupported colorType ' + colorType);
  const bpp = channels * (bitDepth / 8);
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const rawByte = raw[rp + x];
      const a = x >= bpp ? out[rowStart + x - bpp] : 0;
      const b = y > 0 ? out[rowStart - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? out[rowStart - stride + x - bpp] : 0;
      let val;
      switch (filter) {
        case 0: val = rawByte; break;
        case 1: val = rawByte + a; break;
        case 2: val = rawByte + b; break;
        case 3: val = rawByte + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
          val = rawByte + pr;
          break;
        }
        default: throw new Error('bad filter ' + filter);
      }
      out[rowStart + x] = val & 0xff;
    }
    rp += stride;
  }
  return { width, height, channels, bpp, data: out, colorType, bitDepth, interlace };
}

const files = ['Assets/Jana.png', 'Assets/Rayan.png', 'Assets/Elyas.png'];
for (const f of files) {
  try {
    const img = decodePNG(f);
    console.log('\n===', f, img.width + 'x' + img.height, 'colorType', img.colorType, 'depth', img.bitDepth, 'channels', img.channels);
    const frames = 4;
    const fw = img.width / frames;
    for (let i = 0; i < frames; i++) {
      let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
      const x0 = Math.floor(i * fw), x1 = Math.floor((i + 1) * fw);
      for (let y = 0; y < img.height; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * img.width + x) * img.bpp;
          const alpha = img.channels === 4 ? img.data[idx + 3] : 255;
          if (alpha > 16) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      console.log(`frame ${i}: local x ${minX - x0}..${maxX - x0}, y ${minY}..${maxY}, w ${maxX - minX + 1}, h ${maxY - minY + 1}`);
    }
  } catch (e) {
    console.log('ERROR', f, e.message);
  }
}