// Stremio's watched-episodes format: "<anchor video id>:<video count then>:<base64 zlib bits>".
// Bit i is the i-th video in the add-on's list; the anchor lines the bits up again when
// episodes have been added since. Same as mac/Sources/TVHome/Library.swift.
TV.watched = (function () {
  // A small inflate (RFC 1951): this engine has nothing built in.
  function inflate(b) {
    var pos = 2, bit = 0, hold = 0, out = [];
    function bits(n) {
      while (bit < n) {
        if (pos >= b.length) throw new Error('short');
        hold |= b[pos++] << bit;
        bit += 8;
      }
      var v = hold & ((1 << n) - 1);
      hold >>>= n;
      bit -= n;
      return v;
    }
    function tree(lengths) {
      var count = [], offs = [0, 0], symbols = [], i;
      for (i = 0; i < 16; i++) count[i] = 0;
      for (i = 0; i < lengths.length; i++) count[lengths[i]]++;
      count[0] = 0;
      for (i = 1; i < 15; i++) offs[i + 1] = offs[i] + count[i];
      for (i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
      return { count: count, symbols: symbols };
    }
    function symbol(t) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len < 16; len++) {
        code |= bits(1);
        var c = t.count[len];
        if (code - c < first) return t.symbols[index + (code - first)];
        index += c;
        first = (first + c) << 1;
        code <<= 1;
      }
      throw new Error('bad code');
    }
    var LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var LENX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    var last, i, n;
    do {
      last = bits(1);
      var kind = bits(2);
      if (kind === 0) {
        bit = hold = 0;
        n = b[pos] | (b[pos + 1] << 8);
        pos += 4;
        while (n-- > 0) out.push(b[pos++]);
        continue;
      }
      if (kind === 3) throw new Error('bad block');
      var lit = [], dist = [];
      if (kind === 1) {
        for (i = 0; i < 288; i++) lit.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
        for (i = 0; i < 30; i++) dist.push(5);
      } else {
        var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = [], all = [];
        for (i = 0; i < 19; i++) cl[i] = 0;
        for (i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
        var ct = tree(cl);
        while (all.length < nl + nd) {
          var s = symbol(ct);
          if (s < 16) all.push(s);
          else {
            var v = s === 16 ? all[all.length - 1] : 0;
            n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
            while (n-- > 0) all.push(v);
          }
        }
        lit = all.slice(0, nl);
        dist = all.slice(nl);
      }
      var lt = tree(lit), dt = tree(dist);
      for (;;) {
        var sym = symbol(lt);
        if (sym === 256) break;
        if (sym < 256) { out.push(sym); continue; }
        n = LEN[sym - 257] + bits(LENX[sym - 257]);
        var d = symbol(dt);
        var back = DIST[d] + bits(d < 4 ? 0 : (d >> 1) - 1);
        while (n-- > 0) out.push(out[out.length - back]);
      }
    } while (!last);
    return out;
  }

  // zlib with the bytes stored as they are (valid, just not smaller).
  function deflate(bytes) {
    var out = [0x78, 0x01], a = 1, b = 0, at = 0;
    do {
      var part = bytes.slice(at, at + 65535), n = part.length;
      at += n;
      out.push(at >= bytes.length ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255);
      for (var i = 0; i < n; i++) {
        out.push(part[i]);
        a = (a + part[i]) % 65521;
        b = (b + a) % 65521;
      }
    } while (at < bytes.length);
    out.push(b >> 8, b & 255, a >> 8, a & 255);
    return out;
  }

  // The ids watched, as { id: true }; null if the field can't be read (so it's never overwritten).
  function decode(field, ids) {
    if (!field) return {};
    var parts = field.split(':');
    if (parts.length < 3) return null;
    var length = parseInt(parts[parts.length - 2], 10), anchor = ids.indexOf(parts.slice(0, -2).join(':'));
    if (anchor < 0 || isNaN(length)) return null;
    var bits;
    try {
      var text = atob(parts[parts.length - 1]), packed = [];
      for (var c = 0; c < text.length; c++) packed.push(text.charCodeAt(c));
      bits = inflate(packed);
    } catch (e) { return null; }
    var shift = length - anchor - 1, watched = {};
    for (var i = 0; i < ids.length; i++) {
      var at = i + shift;
      if (at >= 0 && (bits[at >> 3] >> (at & 7)) & 1) watched[ids[i]] = true;
    }
    return watched;
  }

  function encode(watched, ids) {
    var bytes = [], i, text = '';
    for (i = 0; i < Math.ceil(ids.length / 8); i++) bytes.push(0);
    for (i = 0; i < ids.length; i++) if (watched[ids[i]]) bytes[i >> 3] |= 1 << (i & 7);
    var packed = deflate(bytes);
    for (i = 0; i < packed.length; i++) text += String.fromCharCode(packed[i]);
    return ids[ids.length - 1] + ':' + ids.length + ':' + btoa(text);
  }
  return { decode: decode, encode: encode };
})();
