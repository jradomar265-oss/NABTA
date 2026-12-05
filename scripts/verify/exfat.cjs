// On exFAT, Windows reports EISDIR for readlink on a normal file; tools expect EINVAL.
// Loaded with `node --require`, so it must stay CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs");
const fix = (e) => { if (e && e.code === "EISDIR") { e.code = "EINVAL"; e.errno = -4071; } return e; };
const { readlink, readlinkSync } = fs;
const promised = fs.promises.readlink;
fs.readlink = (p, o, cb) => {
  if (typeof o === "function") { cb = o; o = undefined; }
  return readlink(p, o, (e, r) => cb(fix(e), r));
};
fs.readlinkSync = (...a) => { try { return readlinkSync(...a); } catch (e) { throw fix(e); } };
fs.promises.readlink = (...a) => promised(...a).catch((e) => { throw fix(e); });
