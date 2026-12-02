// Resize the approved generated logo into Chrome's required icon sizes.
// Requires macOS sips. The master lives in the repository.
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const master = path.join(__dirname, "..", "store-assets", "logo-master.png");
for (const size of [16, 48, 128]) {
  const output = path.join(__dirname, "..", "icons", `icon${size}.png`);
  execFileSync("sips", ["-z", String(size), String(size), master, "--out", output]);
  console.log(`wrote icon${size}.png`);
}
