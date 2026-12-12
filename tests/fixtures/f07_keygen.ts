// F07 helper: load-or-create the audit key at argv[2] and print its key_id (used to race two processes).
import { AuditSigner } from "../../src/core/anchor";
console.log(AuditSigner.fromFile(process.argv[2]!).keyId);
