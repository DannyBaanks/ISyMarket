// Seccomp filter for the worker sandbox (classic BPF, handed to bwrap with --seccomp <fd>).
//
// Deny-list, not allow-list: the sandboxed programs (coreutils, python for the site builder) are
// ordinary userland and an allow-list would break on every libc upgrade. What is denied is the
// kernel attack surface a text transform never needs: new namespaces (nested user namespaces are
// the usual way into kernel bugs), mount and friends, ptrace and cross-process memory access,
// keyrings, bpf, perf, userfaultfd, io_uring, module loading, kexec, reboot, clock and host-name
// changes. Denied calls fail with EPERM (the program sees an error, not a crash); clone3 fails
// with ENOSYS so libc falls back to clone, whose flags we CAN inspect (its arguments are in
// registers, clone3's are in memory). A foreign architecture or the x32 ABI kills the process.
//
// x86_64 only. On any other architecture seccompProgram() throws, and the sandbox fails closed.

const AUDIT_ARCH_X86_64 = 0xc000003e;
const X32_SYSCALL_BIT = 0x40000000;

const RET_KILL_PROCESS = 0x80000000;
const RET_ALLOW = 0x7fff0000;
const RET_ERRNO = 0x00050000;
const EPERM = 1;
const ENOSYS = 38;

// struct seccomp_data: nr @0, arch @4, instruction_pointer @8, args[0] @16 (little endian: low word first).
const OFF_NR = 0;
const OFF_ARCH = 4;
const OFF_ARG0_LO = 16;

const LD_W_ABS = 0x20; // BPF_LD | BPF_W | BPF_ABS
const JEQ_K = 0x15; // BPF_JMP | BPF_JEQ | BPF_K
const JGE_K = 0x35; // BPF_JMP | BPF_JGE | BPF_K
const JSET_K = 0x45; // BPF_JMP | BPF_JSET | BPF_K
const RET_K = 0x06; // BPF_RET | BPF_K

/** x86_64 syscall numbers answered with EPERM. */
export const DENIED_SYSCALLS_X86_64: Readonly<Record<string, number>> = {
  ptrace: 101,
  syslog: 103,
  uselib: 134,
  ustat: 136,
  vhangup: 153,
  modify_ldt: 154,
  pivot_root: 155,
  _sysctl: 156,
  adjtimex: 159,
  chroot: 161,
  acct: 163,
  settimeofday: 164,
  mount: 165,
  umount2: 166,
  swapon: 167,
  swapoff: 168,
  reboot: 169,
  sethostname: 170,
  setdomainname: 171,
  iopl: 172,
  ioperm: 173,
  create_module: 174,
  init_module: 175,
  delete_module: 176,
  get_kernel_syms: 177,
  query_module: 178,
  quotactl: 179,
  nfsservctl: 180,
  lookup_dcookie: 212,
  clock_settime: 227,
  kexec_load: 246,
  add_key: 248,
  request_key: 249,
  keyctl: 250,
  unshare: 272,
  move_pages: 279,
  perf_event_open: 298,
  fanotify_init: 300,
  name_to_handle_at: 303,
  open_by_handle_at: 304,
  clock_adjtime: 305,
  setns: 308,
  process_vm_readv: 310,
  process_vm_writev: 311,
  kcmp: 312,
  finit_module: 313,
  kexec_file_load: 320,
  bpf: 321,
  userfaultfd: 323,
  io_uring_setup: 425,
  io_uring_enter: 426,
  io_uring_register: 427,
  open_tree: 428,
  move_mount: 429,
  fsopen: 430,
  fsconfig: 431,
  fsmount: 432,
  fspick: 433,
  pidfd_getfd: 438,
  mount_setattr: 442,
};
const SYS_CLONE = 56;
const SYS_CLONE3 = 435;
// CLONE_NEWTIME | CLONE_NEWNS | CLONE_NEWCGROUP | CLONE_NEWUTS | CLONE_NEWIPC | CLONE_NEWUSER | CLONE_NEWPID | CLONE_NEWNET
export const CLONE_NS_MASK = 0x00000080 | 0x00020000 | 0x02000000 | 0x04000000 | 0x08000000 | 0x10000000 | 0x20000000 | 0x40000000;

type Insn = [code: number, jt: number, jf: number, k: number];

function assemble(insns: Insn[]): Uint8Array {
  const buf = new Uint8Array(insns.length * 8);
  const dv = new DataView(buf.buffer);
  insns.forEach(([code, jt, jf, k], i) => {
    dv.setUint16(i * 8, code, true);
    dv.setUint8(i * 8 + 2, jt);
    dv.setUint8(i * 8 + 3, jf);
    dv.setUint32(i * 8 + 4, k >>> 0, true);
  });
  return buf;
}

let cached: Uint8Array | null = null;

/** The compiled filter (struct sock_filter[]), as bwrap --seccomp expects it. */
export function seccompProgram(arch: string = process.arch): Uint8Array {
  if (arch !== "x64") throw new Error(`worker seccomp filter: architecture ${arch} not supported (x86_64 only); refusing to run unfiltered`);
  if (cached) return cached;
  const p: Insn[] = [
    [LD_W_ABS, 0, 0, OFF_ARCH],
    [JEQ_K, 1, 0, AUDIT_ARCH_X86_64],
    [RET_K, 0, 0, RET_KILL_PROCESS],
    [LD_W_ABS, 0, 0, OFF_NR],
    [JGE_K, 0, 1, X32_SYSCALL_BIT],
    [RET_K, 0, 0, RET_KILL_PROCESS],
  ];
  for (const nr of Object.values(DENIED_SYSCALLS_X86_64)) {
    p.push([JEQ_K, 0, 1, nr], [RET_K, 0, 0, RET_ERRNO | EPERM]);
  }
  p.push([JEQ_K, 0, 1, SYS_CLONE3], [RET_K, 0, 0, RET_ERRNO | ENOSYS]);
  // clone: allowed unless it asks for a new namespace (flags are args[0]; every CLONE_NEW* bit is in the low word).
  p.push(
    [JEQ_K, 0, 3, SYS_CLONE],
    [LD_W_ABS, 0, 0, OFF_ARG0_LO],
    [JSET_K, 0, 1, CLONE_NS_MASK],
    [RET_K, 0, 0, RET_ERRNO | EPERM],
    [RET_K, 0, 0, RET_ALLOW],
  );
  if (p.length > 4096) throw new Error("seccomp program too long");
  cached = assemble(p);
  return cached;
}
