// Demo worker sandbox: bubblewrap (unprivileged user namespaces) + prlimit.
//
// What the sandbox gives the child (and only that):
//   - fresh user/pid/net/ipc/uts/cgroup namespaces (--unshare-all): no network, sees only its own processes
//   - an empty root, remounted read-only; /usr read-only from the host; a size-capped /tmp tmpfs
//   - no host home, no /etc, no project files, no database, no environment except PATH (--clearenv)
//   - rlimits: address space, file size, open files, and NPROC=1 (no fork: no fork bomb, no helpers)
//   - killed with the parent (--die-with-parent), own session (--new-session: no TIOCSTI on our tty)
// What it does NOT give (recorded as PARTIAL in the evidence): a seccomp filter, cgroup CPU/memory
// accounting, protection against kernel bugs in user namespaces.
//
// The program that runs is chosen from a fixed table by operation name. Task text and model output
// only ever reach the child on stdin. Nothing here builds a shell command from data.

export interface Limits {
  wall_s: number;
  mem_mb: number;
  out_bytes: number;
}

export const LIMIT_CEILING: Limits = { wall_s: 10, mem_mb: 256, out_bytes: 64 * 1024 };
export const MAX_INPUT_BYTES = 64 * 1024;

/** The whole "text-transform" profile. argv is fixed; input arrives on stdin. */
export const OPERATIONS = {
  uppercase: ["/usr/bin/tr", "[:lower:]", "[:upper:]"],
  lowercase: ["/usr/bin/tr", "[:upper:]", "[:lower:]"],
  word_count: ["/usr/bin/wc", "-w"],
  line_count: ["/usr/bin/wc", "-l"],
  sha256: ["/usr/bin/sha256sum"],
  sort_lines: ["/usr/bin/sort", "--parallel=1"],
} as const satisfies Record<string, readonly string[]>;
export type Operation = keyof typeof OPERATIONS;

export interface SandboxOptions {
  /** Host paths bound read-only at the same path inside (e.g. the vendored webbench tree). */
  roBinds?: readonly string[];
  /** Size of the writable /tmp tmpfs. Default 1 MiB. */
  tmpBytes?: number;
  /** RLIMIT_FSIZE for files the child writes. Default 1 MiB. */
  fileBytes?: number;
}

export function sandboxArgv(limits: Limits, program: readonly string[], opts: SandboxOptions = {}): string[] {
  const binds = (opts.roBinds ?? []).flatMap((p) => {
    if (!p.startsWith("/") || p.includes("\0") || p.startsWith("/proc") || p.startsWith("/dev")) throw new Error(`bad ro bind ${p}`);
    return ["--ro-bind", p, p];
  });
  return [
    "/usr/bin/bwrap",
    "--unshare-all",
    "--die-with-parent",
    "--new-session",
    "--cap-drop", "ALL",
    "--clearenv",
    "--setenv", "PATH", "/usr/bin",
    "--setenv", "LC_ALL", "C.UTF-8",
    "--ro-bind", "/usr", "/usr",
    "--symlink", "usr/lib", "/lib",
    "--symlink", "usr/lib64", "/lib64",
    "--symlink", "usr/bin", "/bin",
    "--proc", "/proc",
    "--dev", "/dev",
    "--size", String(opts.tmpBytes ?? 1024 * 1024), "--tmpfs", "/tmp",
    ...binds,
    "--remount-ro", "/",
    "--chdir", "/tmp",
    "/usr/bin/prlimit",
    `--as=${limits.mem_mb * 1024 * 1024}`,
    `--fsize=${opts.fileBytes ?? 1024 * 1024}`,
    "--nofile=16",
    "--nproc=1",
    "--core=0",
    "--",
    ...program,
  ];
}

export interface SandboxResult {
  status: "SUCCEEDED" | "FAILED" | "TIMEOUT" | "CANCELLED" | "LIMIT_EXCEEDED";
  exitCode: number | null;
  stdout: Uint8Array;
  stderrTail: string;
  durationMs: number;
}

/**
 * Run argv inside the sandbox with stdin = input. Kills on wall-time, on output overflow and on
 * cancel(). The parent environment is NOT passed (env: {}), on top of bwrap --clearenv.
 */
export function runSandboxed(argv: readonly string[], input: Uint8Array, limits: Limits, signal?: AbortSignal): Promise<SandboxResult> {
  const started = performance.now();
  const proc = Bun.spawn([...argv], { stdin: "pipe", stdout: "pipe", stderr: "pipe", env: {} });
  let killedFor: SandboxResult["status"] | null = null;
  const kill = (why: SandboxResult["status"]) => {
    if (killedFor) return;
    killedFor = why;
    try {
      proc.kill("SIGKILL");
    } catch {}
  };
  const timer = setTimeout(() => kill("TIMEOUT"), limits.wall_s * 1000);
  const onAbort = () => kill("CANCELLED");
  if (signal?.aborted) onAbort();
  signal?.addEventListener("abort", onAbort);

  const writeIn = (async () => {
    try {
      proc.stdin.write(input);
      await proc.stdin.end();
    } catch {}
  })();
  const readOut = (async () => {
    const chunks: Uint8Array[] = [];
    let n = 0;
    const reader = proc.stdout.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > limits.out_bytes) {
        kill("LIMIT_EXCEEDED");
        break;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  })();
  const readErr = (async () => {
    const t = await new Response(proc.stderr).text();
    return t.slice(-500);
  })();

  return (async () => {
    const [, out, err, code] = await Promise.all([writeIn, readOut, readErr, proc.exited]);
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    const status: SandboxResult["status"] = killedFor ?? (code === 0 ? "SUCCEEDED" : "FAILED");
    return { status, exitCode: killedFor ? null : code, stdout: new Uint8Array(out), stderrTail: err, durationMs: Math.round(performance.now() - started) };
  })();
}

export async function sandboxAvailable(): Promise<boolean> {
  try {
    const r = await runSandboxed(sandboxArgv(LIMIT_CEILING, ["/usr/bin/true"]), new Uint8Array(), LIMIT_CEILING);
    return r.status === "SUCCEEDED";
  } catch {
    return false;
  }
}
