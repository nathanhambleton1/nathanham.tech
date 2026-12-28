// A title's trailer on YouTube.
TV.trailer = (function () {
  // The first trailer Cinemeta lists, as a YouTube id, or null.
  function find(meta) {
    var ids = (meta.trailerStreams || []).map(function (t) { return t.ytId; }).concat((meta.trailers || []).filter(function (t) {
      return !t.type || t.type === 'Trailer';
    }).map(function (t) { return t.source; }));
    return ids.filter(function (id) { return /^[\w-]{6,20}$/.test(id || ''); })[0] || null;
  }
  return { find: find };
})();
