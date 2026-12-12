// Demo worker sandbox: bubblewrap (unprivileged user namespaces) + seccomp + prlimit (+ cgroup when available).
//
// What the sandbox gives the child (and only that):
//   - fresh user/pid/net/ipc/uts/cgroup namespaces (--unshare-all): no network, sees only its own processes
//   - an empty root, remounted read-only; /usr read-only from the host; a size-capped /tmp tmpfs
//   - no host home, no /etc, no project files, no database, no environment except PATH (--clearenv)
//   - rlimits: address space, file size, open files, and NPROC=1 (no fork: no fork bomb, no helpers);
//     inside a cgroup NPROC and TasksMax are both 8, so a helper thread is allowed and a bomb is not
//   - killed with the parent (--die-with-parent), own session (--new-session: no TIOCSTI on our tty)
//   - a seccomp filter (./seccomp.ts): no new namespaces, mount, ptrace, keyrings, bpf, perf,
//     userfaultfd, io_uring, modules, kexec... (EPERM); foreign arch / x32 ABI kill the process
//   - a transient cgroup per run when systemd --user can make one (ISYMARKET_WORKER_CGROUP=auto,
//     the default): MemoryMax, MemorySwapMax=0, TasksMax and CPUQuota, and the kernel reaps the
//     whole group. "required" fails closed without it; "off" never tries. The receipt says which.
// What it does NOT give: protection against kernel bugs in the syscalls still allowed.
//
// The program that runs is chosen from a fixed table by operation name. Task text and model output
// only ever reach the child on stdin. Nothing here builds a shell command from data.

import { closeSync, openSync, unlinkSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seccompProgram } from "./seccomp";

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
  /** Install the seccomp filter (fd 3, supplied by runSandboxed). Default true; false only for negative controls. */
  seccomp?: boolean;
}

/**
 * RLIMIT_NPROC when there is no cgroup: no fork, no threads (fork-bomb guard). Inside a cgroup
 * runSandboxed raises it to CGROUP_TASKS_MAX and the cgroup's pids.max (TasksMax) is the guard
 * instead, so programs that need a helper thread (uutils sort reads in a second thread) work.
 */
export const NPROC_NO_CGROUP = "--nproc=1";

/** fd number bwrap reads the seccomp program from; runSandboxed puts the program there. */
export const SECCOMP_FD = 3;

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
    ...(opts.seccomp === false ? [] : ["--seccomp", String(SECCOMP_FD)]),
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
    NPROC_NO_CGROUP,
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
  /** True when the run was inside its own transient cgroup (MemoryMax/TasksMax/CPUQuota). */
  cgroup: boolean;
}

// ---------------------------------------------------------------- seccomp program fd
// bwrap reads the program from an fd until EOF, so every spawn needs its own fd at offset 0. Each
// run gets an anonymous file: created exclusively (0600), unlinked at once, then filled with a
// positional write (which leaves the offset at 0). Nothing stays on disk, even if the process dies.
function seccompFd(): number {
  const prog = seccompProgram();
  const path = join(tmpdir(), `isym-seccomp-${crypto.randomUUID()}.bpf`);
  const fd = openSync(path, "wx+", 0o600);
  try {
    unlinkSync(path);
    if (writeSync(fd, prog, 0, prog.length, 0) !== prog.length) throw new Error("short write of seccomp program");
  } catch (e) {
    closeSync(fd);
    throw e;
  }
  return fd;
}

// ---------------------------------------------------------------- cgroup (systemd --user transient scope)
export type CgroupMode = "auto" | "required" | "off";
/** CPU share of one core a run may use, and its task ceiling (bwrap's pid 1 + the program + slack). */
export const CGROUP_CPU_PCT = 50;
export const CGROUP_TASKS_MAX = 8;
const SYSTEMD_RUN = "/usr/bin/systemd-run";

export function cgroupModeFromEnv(env: Record<string, string | undefined> = process.env): CgroupMode {
  const v = (env.ISYMARKET_WORKER_CGROUP ?? "auto").trim().toLowerCase();
  if (v === "auto" || v === "required" || v === "off") return v;
  throw new Error(`ISYMARKET_WORKER_CGROUP must be auto, required or off (got ${JSON.stringify(v)})`);
}

/** Only what systemd-run needs to find the user manager; bwrap --clearenv still empties the child's env. */
function systemdEnv(): Record<string, string> {
  const e: Record<string, string> = {};
  for (const k of ["XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]) if (process.env[k]) e[k] = process.env[k]!;
  if (!e.XDG_RUNTIME_DIR && typeof process.getuid === "function") e.XDG_RUNTIME_DIR = `/run/user/${process.getuid()}`;
  return e;
}

export function cgroupPrefix(limits: Limits, unit: string): string[] {
  return [
    SYSTEMD_RUN, "--user", "--scope", "--quiet", "--collect",
    "--unit", unit,
    "-p", `MemoryMax=${limits.mem_mb}M`,
    "-p", "MemorySwapMax=0",
    "-p", `TasksMax=${CGROUP_TASKS_MAX}`,
    "-p", `CPUQuota=${CGROUP_CPU_PCT}%`,
    "--",
  ];
}

let cgroupProbe: Promise<boolean> | null = null;
/** Can this process create a transient scope? Asked once per process (a few ms of D-Bus). */
export function cgroupUsable(): Promise<boolean> {
  cgroupProbe ??= (async () => {
    try {
      const p = Bun.spawn([...cgroupPrefix(LIMIT_CEILING, `isym-probe-${crypto.randomUUID()}`), "/usr/bin/true"], {
        stdin: "ignore", stdout: "ignore", stderr: "ignore", env: systemdEnv(),
      });
      const t = setTimeout(() => p.kill("SIGKILL"), 5000);
      const code = await p.exited;
      clearTimeout(t);
      return code === 0;
    } catch {
      return false;
    }
  })();
  return cgroupProbe;
}

/** Test hook: forget the cached probe. */
export function resetCgroupProbe(): void {
  cgroupProbe = null;
}

/** Decide, for this run, whether to wrap it in a cgroup. Throws when the mode is "required" and none can be made. */
async function useCgroup(mode: CgroupMode): Promise<boolean> {
  if (mode === "off") return false;
  const ok = await cgroupUsable();
  if (!ok && mode === "required") throw new Error("ISYMARKET_WORKER_CGROUP=required but systemd --user cannot create a scope; refusing to run");
  return ok;
}

/** Inside a cgroup, NPROC=1 gives way to the cgroup's task ceiling (same number, enforced by pids.max too). */
export function withCgroupNproc(argv: readonly string[]): string[] {
  const i = argv.indexOf(NPROC_NO_CGROUP);
  if (i < 0 || argv.indexOf(NPROC_NO_CGROUP, i + 1) >= 0) return [...argv];
  const out = [...argv];
  out[i] = `--nproc=${CGROUP_TASKS_MAX}`;
  return out;
}

export interface RunOptions {
  /** Overrides ISYMARKET_WORKER_CGROUP for this call. */
  cgroup?: CgroupMode;
  /** Transient unit name (tests inspect it while the run is alive). Default isym-run-<uuid>. */
  unit?: string;
}

/**
 * Run argv inside the sandbox with stdin = input. Kills on wall-time, on output overflow and on
 * cancel(). The parent environment is NOT passed (only the two variables systemd-run needs, and
 * bwrap --clearenv drops those). If argv carries --seccomp, the program is supplied on that fd.
 */
export async function runSandboxed(argv: readonly string[], input: Uint8Array, limits: Limits, signal?: AbortSignal, opts: RunOptions = {}): Promise<SandboxResult> {
  const started = performance.now();
  const cgroup = await useCgroup(opts.cgroup ?? cgroupModeFromEnv());
  const wantsSeccomp = argv.includes("--seccomp");
  if (wantsSeccomp && argv[argv.indexOf("--seccomp") + 1] !== String(SECCOMP_FD)) throw new Error(`--seccomp must read fd ${SECCOMP_FD}`);
  const full = cgroup ? [...cgroupPrefix(limits, opts.unit ?? `isym-run-${crypto.randomUUID()}`), ...withCgroupNproc(argv)] : [...argv];
  const fd = wantsSeccomp ? seccompFd() : null;
  let proc;
  try {
    proc = Bun.spawn(full, {
      stdio: fd == null ? ["pipe", "pipe", "pipe"] : ["pipe", "pipe", "pipe", fd],
      env: cgroup ? systemdEnv() : {},
    });
  } finally {
    if (fd != null) closeSync(fd);
  }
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

  const [, out, err, code] = await Promise.all([writeIn, readOut, readErr, proc.exited]);
  clearTimeout(timer);
  signal?.removeEventListener("abort", onAbort);
  const status: SandboxResult["status"] = killedFor ?? (code === 0 ? "SUCCEEDED" : "FAILED");
  return { status, exitCode: killedFor ? null : code, stdout: new Uint8Array(out), stderrTail: err, durationMs: Math.round(performance.now() - started), cgroup };
}

export async function sandboxAvailable(): Promise<boolean> {
  try {
    const r = await runSandboxed(sandboxArgv(LIMIT_CEILING, ["/usr/bin/true"]), new Uint8Array(), LIMIT_CEILING);
    return r.status === "SUCCEEDED";
  } catch {
    return false;
  }
}
