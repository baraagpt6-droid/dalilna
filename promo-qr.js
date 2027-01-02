(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DalilnaPromoQR = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const APP_URL = "https://play.google.com/store/apps/details?id=ye.dalilna.app";
  const VERSION = 5;
  const SIZE = 17 + VERSION * 4;
  const DATA_CODEWORDS = 108;
  const ECC_CODEWORDS = 26;

  function gfMultiply(left, right) {
    let result = 0;
    for (let bit = 7; bit >= 0; bit--) {
      result = (result << 1) ^ ((result >>> 7) * 0x11D);
      result ^= ((right >>> bit) & 1) * left;
    }
    return result;
  }

  function reedSolomonGenerator(degree) {
    let polynomial = [1];
    for (let index = 0; index < degree; index++) {
      const next = new Array(polynomial.length + 1).fill(0);
      let root = 1;
      for (let power = 0; power < index; power++) root = gfMultiply(root, 2);
      for (let position = 0; position < polynomial.length; position++) {
        next[position] ^= polynomial[position];
        next[position + 1] ^= gfMultiply(polynomial[position], root);
      }
      polynomial = next;
    }
    return polynomial;
  }

  function reedSolomonRemainder(data, degree) {
    const generator = reedSolomonGenerator(degree);
    const remainder = new Uint8Array(data.length + degree);
    remainder.set(data);
    for (let position = 0; position < data.length; position++) {
      const factor = remainder[position];
      if (factor === 0) continue;
      for (let index = 0; index < generator.length; index++) {
        remainder[position + index] ^= gfMultiply(generator[index], factor);
      }
    }
    return remainder.slice(data.length);
  }

  function makeDataCodewords(value) {
    const bytes = new TextEncoder().encode(String(value));
    if (bytes.length > 106) {
      throw new RangeError("The QR text is too long for the local version 5-L encoder.");
    }
    const bits = [];
    const append = (number, count) => {
      for (let shift = count - 1; shift >= 0; shift--) bits.push((number >>> shift) & 1);
    };
    append(0b0100, 4);
    append(bytes.length, 8);
    for (const byte of bytes) append(byte, 8);
    const capacity = DATA_CODEWORDS * 8;
    for (let index = 0; index < Math.min(4, capacity - bits.length); index++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const result = [];
    for (let index = 0; index < bits.length; index += 8) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) byte = (byte << 1) | bits[index + bit];
      result.push(byte);
    }
    let pad = 0;
    while (result.length < DATA_CODEWORDS) {
      result.push(pad++ % 2 === 0 ? 0xEC : 0x11);
    }
    return Uint8Array.from(result);
  }

  function formatBits(mask) {
    const data = (0b01 << 3) | mask;
    let remainder = data << 10;
    for (let bit = 14; bit >= 10; bit--) {
      if (((remainder >>> bit) & 1) !== 0) remainder ^= 0x537 << (bit - 10);
    }
    return ((data << 10) | remainder) ^ 0x5412;
  }

  function encode(value) {
    const data = makeDataCodewords(value);
    const ecc = reedSolomonRemainder(data, ECC_CODEWORDS);
    const codewords = new Uint8Array(data.length + ecc.length);
    codewords.set(data);
    codewords.set(ecc, data.length);

    const matrix = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
    const functionModules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
    const setFunction = (x, y, dark) => {
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
      matrix[y][x] = Boolean(dark);
      functionModules[y][x] = true;
    };

    function drawFinder(left, top) {
      for (let dy = -1; dy <= 7; dy++) {
        for (let dx = -1; dx <= 7; dx++) {
          const x = left + dx;
          const y = top + dy;
          if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
          const distance = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
          setFunction(x, y, distance !== 2 && distance <= 3);
        }
      }
    }

    function drawAlignment(centerX, centerY) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const distance = Math.max(Math.abs(dx), Math.abs(dy));
          setFunction(centerX + dx, centerY + dy, distance !== 1);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(SIZE - 7, 0);
    drawFinder(0, SIZE - 7);

    for (let index = 8; index < SIZE - 8; index++) {
      setFunction(6, index, index % 2 === 0);
      setFunction(index, 6, index % 2 === 0);
    }

    drawAlignment(30, 30);

    let bitIndex = 0;
    for (let right = SIZE - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vertical = 0; vertical < SIZE; vertical++) {
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? SIZE - 1 - vertical : vertical;
        for (let offset = 0; offset < 2; offset++) {
          const x = right - offset;
          if (functionModules[y][x]) continue;
          const bit = bitIndex < codewords.length * 8
            ? ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0
            : false;
          const masked = ((x + y) % 2) === 0;
          matrix[y][x] = bit !== masked;
          bitIndex++;
        }
      }
    }

    const bits = formatBits(0);
    const getBit = index => ((bits >>> index) & 1) !== 0;
    for (let index = 0; index <= 5; index++) setFunction(8, index, getBit(index));
    setFunction(8, 7, getBit(6));
    setFunction(8, 8, getBit(7));
    setFunction(7, 8, getBit(8));
    for (let index = 9; index < 15; index++) setFunction(14 - index, 8, getBit(index));
    for (let index = 0; index < 8; index++) setFunction(SIZE - 1 - index, 8, getBit(index));
    for (let index = 8; index < 15; index++) setFunction(8, SIZE - 15 + index, getBit(index));
    setFunction(8, SIZE - 8, true);

    return {
      version: VERSION,
      size: SIZE,
      errorCorrection: "L",
      mask: 0,
      matrix
    };
  }

  function toSvg(result, options) {
    const qr = result || encode(APP_URL);
    const quietZone = Math.max(4, Number(options?.quietZone) || 4);
    const side = qr.size + quietZone * 2;
    const dark = [];
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.matrix[y][x]) {
          dark.push("M" + (x + quietZone) + " " + (y + quietZone) + "h1v1h-1z");
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + side + " " + side +
      '" role="img" aria-label="رمز QR لتنزيل تطبيق دليلنا" shape-rendering="crispEdges">' +
      '<rect width="' + side + '" height="' + side + '" fill="#FFFFFF"/>' +
      '<path d="' + dark.join("") + '" fill="#181411"/></svg>';
  }

  if (typeof document !== "undefined") {
    const start = () => {
      const host = document.getElementById("promoQrCode");
      if (!host) return;
      host.innerHTML = toSvg(encode(APP_URL));
      const input = document.getElementById("promoShopName");
      const label = document.getElementById("promoShopLabel");
      const update = () => {
        const name = String(input?.value || "").trim();
        if (label) {
          label.textContent = name;
          label.hidden = !name;
        }
      };
      input?.addEventListener("input", update);
      update();
      document.getElementById("promoPrintButton")?.addEventListener("click", () => window.print());
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }

  return { APP_URL, VERSION, SIZE, encode, toSvg };
});
