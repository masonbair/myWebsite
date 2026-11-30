import { spawn as nodeSpawn } from "node:child_process";
import { readFileSync } from "node:fs";

// Facts mirror content/site.ts in the site repo; this package ships on its own, so it cannot import them.
export const SITE_URL = "https://masonbair.com";
export const COFFEE_URL = `${SITE_URL}/coffee`;
const NAME = "Mason Bair";
const ROLE = "Forward Deployed Engineer at Fullsend";
const GITHUB = "https://github.com/masonbair";

export const HELP = `Usage: npx masonbair [options]

Opens ${SITE_URL} in your browser and says hello.

Options:
  --coffee       Open the coffee chat page instead
  --no-open      Only print, do not open a browser
  -h, --help     Show this help
  -v, --version  Show the version`;

/** Turns argv into options, or { error } for an unknown flag. */
export function parseArgs(argv) {
  const options = { coffee: false, open: true, help: false, version: false };
  for (const arg of argv) {
    if (arg === "--coffee") options.coffee = true;
    else if (arg === "--no-open") options.open = false;
    else if (arg === "-h" || arg === "--help") options.help = true;
    else if (arg === "-v" || arg === "--version") options.version = true;
    else return { error: `Unknown option: ${arg}` };
  }
  return options;
}

/** The command and args that open a URL on this platform. */
export function openerFor(platform, url) {
  if (platform === "darwin") return { command: "open", args: [url] };
  // The empty "" is start's window title; without it start treats the URL as the title.
  if (platform === "win32") return { command: "cmd", args: ["/c", "start", '""', url], windowsVerbatimArguments: true };
  return { command: "xdg-open", args: [url] };
}

/** False when no browser can show up on this screen, such as over SSH or on a Linux box with no display. */
export function canOpenBrowser(platform, env) {
  if (env.SSH_CONNECTION || env.SSH_TTY) return false;
  if (platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) return false;
  return true;
}

/** Opens the URL; resolves true when the opener exits cleanly. */
export function openUrl(url, { platform = process.platform, spawn = nodeSpawn } = {}) {
  const { command, args, windowsVerbatimArguments } = openerFor(platform, url);
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { stdio: "ignore", windowsVerbatimArguments });
    } catch {
      resolve(false);
      return;
    }
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

export function card() {
  const lines = [
    NAME,
    ROLE,
    "",
    "Hey, I am Mason! I work from all over the world",
    "as a digital nomad, and I love coffee chats.",
    "Feel free to book one, I would love to chat.",
    "",
    `Web     ${SITE_URL}`,
    `Coffee  ${COFFEE_URL}`,
    `GitHub  ${GITHUB}`,
  ];
  const width = Math.max(...lines.map((line) => line.length));
  const border = "-".repeat(width + 4);
  return [`+${border}+`, ...lines.map((line) => `|  ${line.padEnd(width)}  |`), `+${border}+`].join("\n");
}

function version() {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

/** Runs the CLI; returns the exit code. */
export async function run(
  argv,
  { platform = process.platform, env = process.env, spawn = nodeSpawn, log = console.log, error = console.error } = {},
) {
  const options = parseArgs(argv);
  if (options.error) {
    error(`${options.error}\n\n${HELP}`);
    return 1;
  }
  if (options.help) {
    log(HELP);
    return 0;
  }
  if (options.version) {
    log(version());
    return 0;
  }

  const url = options.coffee ? COFFEE_URL : SITE_URL;
  log(card());
  log("");
  if (!options.open) return 0;

  if (canOpenBrowser(platform, env) && (await openUrl(url, { platform, spawn }))) {
    log(`Opening ${url} in your browser.`);
  } else {
    log(`I could not open a browser here. Visit ${url}`);
  }
  return 0;
}
