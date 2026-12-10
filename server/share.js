/* Opens a public Cloudflare quick tunnel to this PC's WASTEWISE server (port 3000).
   Far-away phones/PCs on other Wi-Fi can use the printed https://….trycloudflare.com URL. */
const { spawn } = require("child_process");
const path = require("path");

const PORT = process.env.PORT || 3000;
const TARGET = `http://127.0.0.1:${PORT}`;

function findCloudflared() {
  const fromEnv = process.env.CLOUDFLARED_PATH;
  if (fromEnv) return fromEnv;
  const candidates = [
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "cloudflared", "cloudflared.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "cloudflared", "cloudflared.exe"),
    path.join(__dirname, "..", "tools", "cloudflared.exe"),
    "cloudflared",
  ];
  const fs = require("fs");
  for (const c of candidates) {
    try {
      if (c === "cloudflared" || fs.existsSync(c)) return c;
    } catch (e) { /* ignore */ }
  }
  return "cloudflared";
}

function printHelp(url) {
  console.log("");
  console.log("  ======================================================");
  console.log("  PUBLIC SHARE LINK (works off your Wi-Fi)");
  console.log("  ======================================================");
  console.log("  Home page:");
  console.log("    " + url.replace(/\/$/, "") + "/html/home.html");
  console.log("");
  console.log("  Root:");
  console.log("    " + url);
  console.log("");
  console.log("  Keep this window open while people use the site.");
  console.log("  New tunnel = new URL (quick tunnels are temporary).");
  console.log("  ======================================================");
  console.log("");
}

const bin = findCloudflared();
const child = spawn(bin, ["tunnel", "--url", TARGET], {
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
  shell: false,
});

let found = false;
function onChunk(buf) {
  const text = String(buf);
  process.stderr.write(text);
  if (found) return;
  const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (match) {
    found = true;
    printHelp(match[0]);
  }
}

child.stdout.on("data", onChunk);
child.stderr.on("data", onChunk);

child.on("error", (err) => {
  console.error("");
  console.error("  Could not start cloudflared:", err.message);
  console.error("  Install it, then retry:");
  console.error("    winget install --id Cloudflare.cloudflared -e");
  console.error("  Or download: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/");
  console.error("");
  process.exit(1);
});

child.on("exit", (code) => {
  process.exit(code == null ? 1 : code);
});
