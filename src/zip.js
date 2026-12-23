const encoder = new TextEncoder();

// ZIP store, shared by OOXML and transcript bundles. All paths are simple UTF-8 names.
function crc32(bytes) {
  let n = -1;
  for (const byte of bytes) {
    n ^= byte;
    for (let i = 0; i < 8; ++i) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  }
  return (n ^ -1) >>> 0;
}

export function zipParts(parts, type = 'application/zip') {
  if (parts.length >= 65535) throw new RangeError('Too many ZIP entries');
  const entries = [];
  const directory = [];
  let offset = 0;
  let size = 0;
  for (const [path, source] of parts) {
    const name = encoder.encode(path);
    const bytes = typeof source === 'string' ? encoder.encode(source) : source;
    if (name.length > 65535 || !(bytes instanceof Uint8Array)) throw new TypeError('Invalid ZIP part');
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 filenames
    local.setUint16(12, 33, true); // 1980-01-01
    local.setUint32(14, crc32(bytes), true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, name.length, true);
    entries.push(local.buffer, name, bytes);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    directory.push(central.buffer, name);
    offset += local.byteLength + name.length + bytes.length;
    size += central.byteLength + name.length;
    if (offset + size + 22 >= 0xffffffff) throw new RangeError('ZIP64 required');
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, parts.length, true);
  end.setUint16(10, parts.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...entries, ...directory, end.buffer], { type });
}
