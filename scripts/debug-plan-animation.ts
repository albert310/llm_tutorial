import { spawn } from "node:child_process";
import path from "node:path";

const port = Number.parseInt(process.env.PLAN_ANIMATION_DEBUG_PORT ?? "3000", 10);
const previewUrl = `http://localhost:${port}/debug/learning-plan-animation`;

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isServerReady(url: string) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    return response.ok;
  } catch {
    return false;
  }
}

function startDevServer() {
  const nextBinPath = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBinPath, "dev", "--port", String(port)], {
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore"
  });

  child.unref();
}

function openBrowser(url: string) {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return;
  }

  if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    return;
  }

  spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}

const alreadyRunning = await isServerReady(previewUrl);

if (!alreadyRunning) {
  console.log(`[debug:plan-animation] starting dev server on port ${port}...`);
  startDevServer();

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await delay(1000);
    if (await isServerReady(previewUrl)) {
      ready = true;
      break;
    }
  }

  if (!ready) {
    console.error(
      `[debug:plan-animation] dev server did not become ready in time. Open ${previewUrl} after it finishes starting.`
    );
    process.exit(1);
  }
} else {
  console.log(`[debug:plan-animation] reusing dev server on port ${port}.`);
}

openBrowser(previewUrl);
console.log(`[debug:plan-animation] preview opened at ${previewUrl}`);
