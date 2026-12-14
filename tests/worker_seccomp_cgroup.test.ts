// Worker sandbox, phase 3: seccomp filter and per-run cgroup.
// Each hostile probe runs twice where it makes sense: with the layer (must be blocked) and without
// it (negative control: proves the probe really reaches the kernel and the layer is what stops it).
import { afterAll, describe, expect, test } from "bun:test";
import { cpus, loadavg } from "node:os";
import { CGROUP_TASKS_MAX, type CgroupMode, cgroupModeFromEnv, cgroupUsable, LIMIT_CEILING, NPROC_NO_CGROUP, OPERATIONS, resetCgroupProbe, runSandboxed, sandboxArgv, withCgroupNproc, type Limits } from "../src/worker/sandbox";
import { CLONE_NS_MASK, seccompProgram } from "../src/worker/seccomp";

const L: Limits = { wall_s: 8, mem_mb: 64, out_bytes: 8192 };
const PY = "/usr/bin/python3";
const out = (r: { stdout: Uint8Array }) => new TextDecoder().decode(r.stdout);

// Raw syscalls through ctypes: python is one process, so NPROC=1 does not get in the way.
const SYSCALL_PROBE = `
import ctypes, os
libc = ctypes.CDLL(None, use_errno=True)
def t(name, nr, *a):
    r = libc.syscall(nr, *a); e = ctypes.get_errno()
    print(name, "OK" if r >= 0 else os.strerror(e), flush=True)
t("unshare_user", 272, 0x10000000)
t("unshare_mount", 272, 0x00020000)
t("ptrace_traceme", 101, 0, 0, 0, 0)
t("keyctl", 250, 0, 0)
t("bpf", 321, 0, 0, 0)
t("perf_event_open", 298, 0, 0, 0, 0, 0)
t("userfaultfd", 323, 0)
t("io_uring_setup", 425, 1, 0)
t("mount", 165, 0, 0, 0, 0, 0)
t("setns", 308, 0, 0)
t("clone_newuser", 56, ${CLONE_NS_MASK & 0x10000000} | 17, 0, 0, 0, 0)
t("clone3", 435, 0, 0)
t("getpid", 39)
`;
const parse = (s: string) => Object.fromEntries(s.trim().split("\n").map((l) => { const i = l.indexOf(" "); return [l.slice(0, i), l.slice(i + 1)]; }));
const runPy = (code: string, seccomp: boolean, cgroup: CgroupMode = "off", limits = L, unit?: string) =>
  runSandboxed(sandboxArgv(limits, [PY, "-I", "-S", "-c", code], { seccomp }), new Uint8Array(), limits, undefined, { cgroup, unit });

describe("seccomp filter", () => {
  test("program shape: whole sock_filter records, x86_64 only (other archs refuse instead of running unfiltered)", () => {
    const p = seccompProgram("x64");
    expect(p.length % 8).toBe(0);
    expect(p.length / 8).toBeLessThan(4096);
    expect(() => seccompProgram("arm64")).toThrow(/not supported/);
  });

  test("hostile syscalls get EPERM with the filter; negative control shows the probe reaches the kernel without it", async () => {
    const withF = await runPy(SYSCALL_PROBE, true);
    const without = await runPy(SYSCALL_PROBE, false);
    expect(withF.status).toBe("SUCCEEDED");
    expect(without.status).toBe("SUCCEEDED");
    const a = parse(out(withF));
    const b = parse(out(without));
    for (const k of ["unshare_user", "unshare_mount", "ptrace_traceme", "keyctl", "bpf", "perf_event_open", "userfaultfd", "io_uring_setup", "mount", "setns", "clone_newuser"]) {
      expect(`${k}: ${a[k]}`).toBe(`${k}: Operation not permitted`);
    }
    expect(a.clone3).toBe("Function not implemented"); // ENOSYS: libc falls back to clone, which we can inspect
    expect(a.getpid).toBe("OK"); // ordinary syscalls untouched
    // Control: a nested user namespace and PTRACE_TRACEME succeed inside bwrap when nothing filters them,
    // and the others fail for reasons other than EPERM (bad arguments), i.e. the kernel did look at them.
    expect(b.unshare_user).toBe("OK");
    expect(b.ptrace_traceme).toBe("OK");
    expect(b.keyctl).not.toBe("Operation not permitted");
    expect(b.io_uring_setup).not.toBe("Operation not permitted");
  });

  test("x32 ABI syscall kills the process (SIGSYS), it cannot be used to dodge the syscall numbers", async () => {
    const code = `import ctypes\nprint("before", flush=True)\nctypes.CDLL(None).syscall(0x40000000 | 39)\nprint("after", flush=True)`;
    const r = await runPy(code, true);
    expect(out(r)).toContain("before");
    expect(out(r)).not.toContain("after");
    expect(r.status).toBe("FAILED");
    const ctl = await runPy(code, false);
    expect(out(ctl)).toContain("after"); // control: without the filter it just returns an error
  });

  test("the fixed operations and python still work under the filter", async () => {
    // tr, not sort: uutils sort (Rust coreutils, as on the CI runner) opens a thread, which NPROC=1 refuses
    // with or without this filter. That is the rlimit, not seccomp.
    const r = await runSandboxed(sandboxArgv(L, ["/usr/bin/tr", "[:lower:]", "[:upper:]"]), new TextEncoder().encode("ab\n"), L);
    expect(`${r.status} ${r.stderrTail}`).toBe("SUCCEEDED ");
    expect(out(r)).toBe("AB\n");
    // Same program with and without the filter must give the same result (the filter must not be what breaks it).
    const code = "import json, hashlib; print(json.dumps({'h': hashlib.sha256(b'x').hexdigest()[:8]}))";
    const big: Limits = { ...L, mem_mb: 256 };
    const [p, ctl] = [await runPy(code, true, "off", big), await runPy(code, false, "off", big)];
    expect(`${p.status} ${out(p).trim()} ${p.stderrTail}`).toBe(`${ctl.status} ${out(ctl).trim()} ${ctl.stderrTail}`);
    expect(out(p).trim()).toBe('{"h": "2d711642"}');
  });
});

const CG = await cgroupUsable();
const shell = async (...argv: string[]) => {
  const p = Bun.spawn(argv, { stdout: "pipe", stderr: "ignore" });
  const t = await new Response(p.stdout).text();
  await p.exited;
  return t;
};

describe.skipIf(!CG)("per-run cgroup (systemd --user transient scope)", () => {
  test("the run lives in its own scope with MemoryMax/TasksMax/CPUQuota, and the scope is gone afterwards", async () => {
    const unit = `isym-run-test-${crypto.randomUUID()}.scope`;
    const run = runPy("import time; time.sleep(2); print('done')", true, "auto", L, unit);
    let props = "";
    for (let i = 0; i < 40 && !props.includes("ActiveState=active"); i++) {
      await Bun.sleep(50);
      props = await shell("systemctl", "--user", "show", unit, "-p", "ActiveState", "-p", "MemoryMax", "-p", "MemorySwapMax", "-p", "TasksMax", "-p", "CPUQuotaPerSecUSec", "-p", "RuntimeMaxUSec", "-p", "KillSignal");
    }
    const r = await run;
    expect(r.status).toBe("SUCCEEDED");
    expect(r.cgroup).toBe(true);
    expect(props).toContain("ActiveState=active");
    expect(props).toContain(`MemoryMax=${L.mem_mb * 1024 * 1024}`);
    expect(props).toContain("MemorySwapMax=0");
    expect(props).toContain("TasksMax=8");
    expect(props).toContain("CPUQuotaPerSecUSec=500ms");
    expect(props).toContain(`RuntimeMaxUSec=${L.wall_s + 2}s`);
    expect(props).toContain("KillSignal=9");
    const after = await shell("systemctl", "--user", "show", unit, "-p", "LoadState");
    expect(after.trim()).toBe("LoadState=not-found");
  });

  test("CPU hog is throttled to the quota; negative control without the cgroup is not", async () => {
    const hog = "import time\nt=time.monotonic()\nwhile time.monotonic()-t<1.5: pass\nprint(round(time.process_time()/(time.monotonic()-t),3))";
    const cg = await runPy(hog, true, "auto");
    expect(cg.cgroup).toBe(true);
    const ratio = Number(out(cg).trim());
    expect(ratio).toBeLessThan(0.7); // 50% quota (+ scheduling slack)
    const ctl = await runPy(hog, true, "off");
    expect(ctl.cgroup).toBe(false);
    // The control only proves something on a machine with free cores; under heavy load it is skipped.
    if ((loadavg()[0] ?? Infinity) < cpus().length / 2) expect(Number(out(ctl).trim())).toBeGreaterThan(0.8);
  });
});

// A helper thread is what uutils sort (the CI runner's /usr/bin/sort) needs; NPROC=1 refuses it.
const THREADS = `
import threading, time
n = 0
def hold(): time.sleep(1)
try:
    while n < 64:
        threading.Thread(target=hold, daemon=True).start(); n += 1
except RuntimeError:
    pass
print(n, flush=True)
`;

describe("NPROC vs TasksMax", () => {
  test("withCgroupNproc swaps only the prlimit NPROC=1 for the cgroup ceiling", () => {
    const argv = sandboxArgv(L, ["/usr/bin/true"]);
    expect(argv.filter((a) => a === NPROC_NO_CGROUP)).toHaveLength(1);
    const w = withCgroupNproc(argv);
    expect(w).not.toContain(NPROC_NO_CGROUP);
    expect(w).toContain(`--nproc=${CGROUP_TASKS_MAX}`);
    expect(w.length).toBe(argv.length);
  });

  test("without a cgroup: no extra thread at all (control, the uutils sort failure mode)", async () => {
    const r = await runPy(THREADS, true, "off");
    expect(r.cgroup).toBe(false);
    expect(out(r).trim()).toBe("0");
  });

  test.skipIf(!CG)("inside a cgroup: helper threads work, and the task ceiling still caps a bomb", async () => {
    const r = await runPy(THREADS, true, "auto");
    expect(r.cgroup).toBe(true);
    const n = Number(out(r).trim());
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(CGROUP_TASKS_MAX); // main thread + bwrap pid 1 take two of the eight
  });

  test.skipIf(!CG)("sort_lines (the real /usr/bin/sort, uutils on the CI runner) succeeds inside a cgroup", async () => {
    const input = new TextEncoder().encode(Array.from({ length: 5000 }, (_, i) => `l${(i * 7919) % 5000}`).join("\n") + "\n");
    const r = await runSandboxed(sandboxArgv(LIMIT_CEILING, OPERATIONS.sort_lines), input, LIMIT_CEILING, undefined, { cgroup: "auto" });
    expect(`${r.status} ${r.stderrTail}`).toBe("SUCCEEDED ");
    const lines = out(r).trim().split("\n");
    expect(lines).toHaveLength(5000);
    expect(lines).toEqual([...lines].sort());
  });

  test.skipIf(!CG)("fork bomb inside a cgroup: tasks never pass TasksMax, the run is killed at wall time, the scope is gone", async () => {
    const unit = `isym-run-bomb-${crypto.randomUUID()}.scope`;
    const lim: Limits = { wall_s: 3, mem_mb: 64, out_bytes: 4096 };
    // The parent spins on a builtin (no fork) so the bomb keeps pushing against the ceiling until the wall time.
    const run = runSandboxed(sandboxArgv(lim, ["/usr/bin/bash", "--norc", "--noprofile", "-c", ":(){ :|:& };: 2>/dev/null; while :; do :; done"]), new Uint8Array(), lim, undefined, { cgroup: "auto", unit });
    let peak = 0;
    let done = false;
    run.finally(() => (done = true));
    while (!done) {
      const m = /TasksCurrent=(\d+)/.exec(await shell("systemctl", "--user", "show", unit, "-p", "TasksCurrent"));
      if (m) peak = Math.max(peak, Number(m[1]));
      await Bun.sleep(100);
    }
    const r = await run;
    expect(r.cgroup).toBe(true);
    expect(r.status).toBe("TIMEOUT");
    expect(peak).toBeGreaterThan(2); // the bomb really forked
    expect(peak).toBeLessThanOrEqual(CGROUP_TASKS_MAX);
    expect((await shell("systemctl", "--user", "show", unit, "-p", "LoadState")).trim()).toBe("LoadState=not-found");
  });
});

describe("cgroup mode", () => {
  const saved = { x: process.env.XDG_RUNTIME_DIR, d: process.env.DBUS_SESSION_BUS_ADDRESS };
  afterAll(() => {
    for (const [k, v] of [["XDG_RUNTIME_DIR", saved.x], ["DBUS_SESSION_BUS_ADDRESS", saved.d]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetCgroupProbe();
  });

  test("ISYMARKET_WORKER_CGROUP parses auto/required/off and rejects anything else", () => {
    expect(cgroupModeFromEnv({})).toBe("auto");
    expect(cgroupModeFromEnv({ ISYMARKET_WORKER_CGROUP: "Required" })).toBe("required");
    expect(cgroupModeFromEnv({ ISYMARKET_WORKER_CGROUP: "off" })).toBe("off");
    expect(() => cgroupModeFromEnv({ ISYMARKET_WORKER_CGROUP: "yes" })).toThrow();
  });

  test("without a user manager: required fails closed, auto runs without a cgroup and says so", async () => {
    process.env.XDG_RUNTIME_DIR = "/nonexistent-isym";
    process.env.DBUS_SESSION_BUS_ADDRESS = "unix:path=/nonexistent-isym/bus";
    resetCgroupProbe();
    await expect(runPy("print(1)", true, "required")).rejects.toThrow(/required/);
    const r = await runPy("print(1)", true, "auto");
    expect(r.status).toBe("SUCCEEDED");
    expect(r.cgroup).toBe(false);
  });
});

describe("early-abort orphan prevention (bwrap clone -> PDEATHSIG race)", () => {
  test("aborting across bwrap startup delays leaves zero orphan loops and no live scopes", async () => {
    const prefix = `ismrace${process.pid}_`;
    const delays = [2, 6, 10, 14, 18, 22, 26, 30, 40, 50];
    const units: string[] = [];
    for (const mode of (CG ? (["auto", "off"] as const) : (["off"] as const))) {
      for (const ms of delays) {
        const marker = `${prefix}${mode}_${ms}`;
        const unit = mode === "auto" ? `isym-run-race-${crypto.randomUUID()}.scope` : undefined;
        if (unit) units.push(unit);
        const ac = new AbortController();
        const lim: Limits = { wall_s: 5, mem_mb: 64, out_bytes: 4096 };
        const p = runSandboxed(
          sandboxArgv(lim, ["/usr/bin/bash", "--norc", "--noprofile", "-c", `: ${marker}; while :; do :; done`]),
          new Uint8Array(),
          lim,
          ac.signal,
          { cgroup: mode, unit },
        );
        await Bun.sleep(ms);
        ac.abort();
        const r = await p;
        expect(r.status).toBe("CANCELLED");
      }
    }
    await Bun.sleep(200);
    const leaked = new TextDecoder().decode(Bun.spawnSync(["pgrep", "-af", prefix]).stdout).trim();
    expect(leaked).toBe("");
    for (const unit of units) {
      expect((await shell("systemctl", "--user", "show", unit, "-p", "LoadState")).trim()).toBe("LoadState=not-found");
    }
  }, 20_000);
});
