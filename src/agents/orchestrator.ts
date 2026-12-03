import { appendEvent } from "../core/audit";
import { refreshPrincipal, requireScope, type Principal } from "../core/auth";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, MarketError, newId, sha256Hex } from "../core/util";
import {
  BUILD_MODES,
  FRAMEWORK_REGISTRY,
  validateBuildMode,
  type BackdropPreset,
  type BuildMode,
  type IntroAnimation,
} from "../commerce/design_engine";
import { getSiteDocument, patchSiteDocument, type DocumentOp } from "../commerce/document";
import { buildVersion, getSite, uploadSiteMedia } from "../commerce/sites";
import { applyTemplateToSite, recommendTemplates } from "../commerce/templates";

/*
 Hyperframes-style Multi-Agent Studio Orchestrator (bounded, deterministic gates, human-review only).

 Stages:
   1. architect      — picks framework (build_mode), template, design layer & typed asset briefs
   2. art_director   — runs bounded NVIDIA NIM FLUX.1-schnell generation (when configured) and emits
                       honest Gemini placeholder briefs for remaining/failed slots (GENERATED/PLACEHOLDER/FAILED)
   3. visual_auditor — runs deterministic quality/CSP/XSS checks on compiled HTML and builds preview (READY_FOR_REVIEW)

 Invariants:
   - Workers never bypass DocumentIR CAS validation (`patchSiteDocument` with `expected_revision`).
   - Never publishes, never touches payments/prices/contacts, never invents merchant data.
*/

export interface OrchestratorInput {
  goal: string;
  build_mode?: BuildMode;
  generate_images?: boolean;
  max_flux_images?: number;
  audit_rounds?: number;
  /** Optional custom fetch for tests (never leaks API keys). */
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export interface OrchestratorStageLog {
  stage: "architect" | "art_director" | "visual_auditor";
  status: "DONE" | "SKIPPED" | "FAILED";
  duration_ms: number;
  summary: string;
  details?: Record<string, unknown>;
}

export interface AssetBrief {
  title: string;
  prompt: string;
  target_role: "hero" | "product" | "logo";
  target_sku: string | null;
  status: "GENERATED" | "PLACEHOLDER" | "FAILED";
  url?: string;
  media_id?: string;
  note?: string;
}

const MAX_BRIEFS = 8;
const MAX_FLUX_CAP = 3;
const MAX_AUDIT_ROUNDS = 2;

function inferBuildMode(goal: string, requested?: unknown): BuildMode {
  if (requested !== undefined && requested !== null && String(requested).trim() !== "") {
    return validateBuildMode(requested);
  }
  const g = goal.toLowerCase();
  if (/\b(3d|webgl|showcase|glass|neon|futur|cyber)\b/.test(g)) return "showcase_3d";
  if (/\b(spa|filtro|filtros|buscador|interact|react|next)\b/.test(g)) return "spa";
  if (/\b(editorial|minimal|clasic|clásic)\b/.test(g)) return "editorial";
  return "storefront";
}

function inferStyleKit(goal: string, mode: BuildMode): { backdrop: BackdropPreset; intro: IntroAnimation; customCss: string } {
  const fw = FRAMEWORK_REGISTRY.find((f) => f.id === mode) ?? FRAMEWORK_REGISTRY[1]!;
  const g = goal.toLowerCase();
  let backdrop: BackdropPreset = fw.defaultBackdrop;
  let intro: IntroAnimation = fw.defaultIntro;
  if (/aurora|bruma|caf[eé]|org[aá]nic|panad/.test(g)) backdrop = "aurora_mesh";
  else if (/part[ií]cul|estrell|noche/.test(g)) backdrop = "particles_3d";
  else if (/grid|tech|street|sneaker|urbano/.test(g)) backdrop = "grid_3d";

  const customCss =
    mode === "showcase_3d"
      ? ".ism-card{backdrop-filter:blur(14px)}.ism-hero{backdrop-filter:blur(16px)}"
      : ".ism-card{transition:transform .25s ease,box-shadow .25s ease}.ism-card:hover{transform:translateY(-4px)}";
  return { backdrop, intro, customCss };
}

function buildAssetBriefs(site: ReturnType<typeof getSite>, doc: ReturnType<typeof getSiteDocument>["document"]): AssetBrief[] {
  const briefs: AssetBrief[] = [];
  const name = site.spec.name || "Mi tienda";
  const tagline = site.spec.tagline || "comercio local en México";

  // Check if hero already has an image
  const heroNode = (doc.root.children ?? []).find((n) => n.type === "hero");
  const heroHasImg = typeof heroNode?.props?.image_url === "string" && heroNode.props.image_url.trim().length > 0;
  if (!heroHasImg) {
    briefs.push({
      title: `Portada ${name}`,
      prompt: `Editorial commercial hero photograph for "${name}" (${tagline}), warm natural lighting, clean composition, authentic artisanal atmosphere, high detail, no text overlay, 4:3 framing`,
      target_role: "hero",
      target_sku: null,
      status: "PLACEHOLDER",
    });
  }

  for (const prod of site.products) {
    if (briefs.length >= MAX_BRIEFS) break;
    if (prod.image_url && prod.image_url.trim()) continue;
    briefs.push({
      title: prod.name,
      prompt: `Studio commercial product photography of "${prod.name}" for "${name}", clean minimalist background, soft studio lighting, sharp focus, authentic presentation, no watermark, 4:3 framing`,
      target_role: "product",
      target_sku: prod.sku,
      status: "PLACEHOLDER",
    });
  }
  return briefs;
}

async function tryGenerateFluxImage(
  prompt: string,
  nimKey: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<{ ok: true; b64: string; ext: "png" | "jpg" } | { ok: false; error: string }> {
  try {
    const res = await fetchImpl("https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell", {
      method: "POST",
      headers: {
        authorization: `Bearer ${nimKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ prompt, width: 1024, height: 768, steps: 4, cfg_scale: 1, seed: 0 }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    });
    if (!res.ok) return { ok: false, error: `NVIDIA FLUX HTTP ${res.status}` };
    const j = (await res.json()) as any;
    const rawB64: string = j?.artifacts?.[0]?.base64 || j?.image || j?.data?.[0]?.b64_json || "";
    if (!rawB64 || rawB64.length < 100) return { ok: false, error: "empty image payload from FLUX" };
    const head = Buffer.from(rawB64.slice(0, 16), "base64");
    const isPng = head[0] === 0x89 && head[1] === 0x50;
    const isJpg = head[0] === 0xff && head[1] === 0xd8;
    if (!isPng && !isJpg) return { ok: false, error: "unsupported raster signature from FLUX" };
    return { ok: true, b64: rawB64, ext: isPng ? "png" : "jpg" };
  } catch (e) {
    return { ok: false, error: (e as Error).name || "FLUX request failed" };
  }
}

export async function runStudioOrchestrator(db: DB, p: Principal, siteId: string, input: OrchestratorInput) {
  const checkActive = () => {
    if (input.signal?.aborted) throw new MarketError(409, "CANCELLED", "orchestration cancelled");
    p = refreshPrincipal(db, p);
    requireScope(p, "site:write");
  };
  checkActive();
  const goal = String(input.goal ?? "").trim();
  if (goal.length < 4 || goal.length > 1200) throw invalid("goal must be 4-1200 characters");

  const jobId = newId("orch");
  const mode = inferBuildMode(goal, input.build_mode);
  const maxFlux = Math.max(0, Math.min(MAX_FLUX_CAP, Number.isFinite(input.max_flux_images) ? Math.floor(input.max_flux_images!) : 1));
  const auditRounds = Math.max(1, Math.min(MAX_AUDIT_ROUNDS, Number.isFinite(input.audit_rounds) ? Math.floor(input.audit_rounds!) : 1));
  const generateImages = input.generate_images !== false;
  const fetchImpl = input.fetchImpl ?? fetch;
  const stages: OrchestratorStageLog[] = [];

  // ---------------- Stage 1: Architect (Framework + Template + Design Layer + Asset Briefs)
  const tArch = performance.now();
  const site0 = getSite(db, p, siteId);
  let docState = getSiteDocument(db, p, siteId);
  let appliedTemplate: string | null = docState.template_id;

  if (!appliedTemplate) {
    const rec = recommendTemplates(`${site0.spec.name} ${site0.spec.tagline} ${goal}`.slice(0, 200), { limit: 1 });
    const top = rec.templates?.[0];
    if (top?.id) {
      applyTemplateToSite(db, p, siteId, { template_id: top.id, expected_revision: docState.revision });
      appliedTemplate = top.id;
      docState = getSiteDocument(db, p, siteId);
    }
  }

  const kit = inferStyleKit(goal, mode);
  const archOps: DocumentOp[] = [
    { op: "framework.set", build_mode: mode, apply_defaults: true },
    {
      op: "design.set",
      merge: true,
      design: {
        backdrop: { preset: kit.backdrop, intensity: mode === "showcase_3d" ? "bold" : "medium", speed: "normal" },
        intro_animation: kit.intro,
        custom_css: kit.customCss,
      },
    },
  ];
  docState = patchSiteDocument(db, p, siteId, { expected_revision: docState.revision, ops: archOps }) as any;
  const briefs = buildAssetBriefs(site0, docState.document);

  stages.push({
    stage: "architect",
    status: "DONE",
    duration_ms: Math.round(performance.now() - tArch),
    summary: `Framework ${mode}${appliedTemplate ? ` + plantilla ${appliedTemplate}` : ""} + ${briefs.length} briefs de imagen`,
    details: { build_mode: mode, template_id: appliedTemplate, backdrop: kit.backdrop, intro: kit.intro, brief_count: briefs.length },
  });

  // ---------------- Stage 2: Art Director (Bounded FLUX loop + Gemini Placeholders)
  const tArt = performance.now();
  const nimKey = process.env.ISYMARKET_NIM_API_KEY || process.env.NVIDIA_API_KEY || "";
  let fluxAttempted = 0;
  let fluxGenerated = 0;
  const candidates: Array<Record<string, unknown>> = [];

  for (const brief of briefs) {
    if (generateImages && nimKey && fluxAttempted < maxFlux) {
      fluxAttempted++;
      // Poll revocation too: CLI/MCP sessions may live in another process.
      const request = new AbortController();
      const timer = setInterval(() => { try { checkActive(); } catch { request.abort(); } }, 100);
      let gen: Awaited<ReturnType<typeof tryGenerateFluxImage>>;
      try {
        gen = await tryGenerateFluxImage(brief.prompt, nimKey, fetchImpl, input.signal ? AbortSignal.any([request.signal, input.signal]) : request.signal);
      } finally { clearInterval(timer); }
      checkActive();
      if (gen.ok) {
        try {
          checkActive();
          const uploaded = uploadSiteMedia(db, p, siteId, {
            bytes: new Uint8Array(Buffer.from(gen.b64, "base64")),
            filename: `orch-${brief.target_role}-${Date.now()}.${gen.ext}`,
            role: brief.target_role,
          });
          brief.status = "GENERATED";
          brief.url = uploaded.url;
          brief.media_id = uploaded.id;
          fluxGenerated++;

          // Auto-assign hero image cleanly via CAS document.patch; product images stay human-selectable candidates
          if (brief.target_role === "hero") {
            const heroNode = (docState.document.root.children ?? []).find((n) => n.type === "hero");
            if (heroNode) {
              docState = patchSiteDocument(db, p, siteId, {
                expected_revision: docState.revision,
                ops: [{ op: "node.set_asset", node_id: heroNode.id, url: uploaded.url, role: "hero", alt: brief.title }],
              }) as any;
            }
          }
          candidates.push({
            candidate_id: `flux_${uploaded.id}`,
            title: brief.title,
            source_url: uploaded.url,
            local_media: true,
            publishable: true,
            provider: "nvidia_flux",
            license: "AI Generated (NVIDIA NIM FLUX.1-schnell)",
            target_sku: brief.target_sku,
            target_role: brief.target_role,
          });
        } catch (err) {
          checkActive();
          if (err instanceof MarketError && err.code === "REVISION_CONFLICT") throw err;
          brief.status = "FAILED";
          brief.note = (err as Error).message.slice(0, 120);
        }
      } else {
        brief.status = "PLACEHOLDER";
        brief.note = `FLUX no disponible (${gen.error}); listo para pegar desde Gemini`;
      }
    } else {
      brief.status = "PLACEHOLDER";
      brief.note = nimKey ? "Listo para generar con tu cuenta de Gemini" : "Sin API key NIM; listo para tu cuenta de Gemini";
    }
  }

  stages.push({
    stage: "art_director",
    status: "DONE",
    duration_ms: Math.round(performance.now() - tArt),
    summary: `Imágenes: ${fluxGenerated} generada(s) vía FLUX, ${briefs.filter((b) => b.status === "PLACEHOLDER").length} placeholder(s) listos para Gemini`,
    details: { flux_attempted: fluxAttempted, flux_generated: fluxGenerated, total_briefs: briefs.length },
  });

  // Audit immutable build bytes, never a stale in-memory draft. Structural checks only.
  checkActive();
  const tAud = performance.now();
  let built: Awaited<ReturnType<typeof buildVersion>> | undefined;
  let roundsRun = 0;
  for (let round = 1; round <= auditRounds; round++) {
    roundsRun = round;
    checkActive();
    docState = getSiteDocument(db, p, siteId);
    try {
      built = await buildVersion(db, p, siteId);
      checkActive();
      const version = db.query("SELECT spec FROM site_versions WHERE id = ?").get(built.id) as { spec: string };
      if (JSON.parse(version.spec)._doc_sha256 !== sha256Hex(canonical(docState.document))) {
        throw conflict("document changed during audit", "STALE_BUILD");
      }
      break;
    } catch (e) {
      checkActive();
      if (!(e instanceof MarketError) || e.code !== "STALE_BUILD" || round === auditRounds) throw e;
    }
  }
  if (!built) throw conflict("no audited build", "STALE_BUILD");
  const version = db.query("SELECT products FROM site_versions WHERE id = ?").get(built.id) as { products: string };
  const file = db.query("SELECT content, sha256 FROM site_version_files WHERE version_id = ? AND path = 'index.html'").get(built.id) as { content: Uint8Array; sha256: string };
  const html = new TextDecoder().decode(file.content);
  const catalog = JSON.parse(version.products) as Array<{image_url?: string}>;
  const blockers: string[] = [];
  const findings: string[] = [];
  if (sha256Hex(file.content) !== file.sha256 || sha256Hex(`index.html\t${file.sha256}`) !== built.build_sha256) blockers.push("Integridad del build inválida.");
  if (/<script[^>]*>[\s\S]*?(eval\(|document\.cookie|window\.top)/i.test(html)) blockers.push("CRITICAL: forbidden script pattern detected");
  if (!catalog.length) blockers.push("Catálogo vacío: agrega al menos 1 producto con precio en MXN.");
  const missingPhotos = catalog.filter(pr => !pr.image_url).length;
  if (missingPhotos) findings.push(`${missingPhotos} producto(s) aún sin foto propia (usa los placeholders de Gemini o sube fotos).`);
  if (!html.includes('data-node-type="hero"')) findings.push("No se encontró bloque Hero principal visible.");
  findings.unshift(...blockers);
  const ready = blockers.length === 0;
  const audit = { kind: "structural", visual_verified: false, version_id: built.id, build_sha256: built.build_sha256, html_sha256: file.sha256, document_revision: docState.revision, blockers, warnings: findings.slice(blockers.length) };
  stages.push({
    stage: "visual_auditor",
    status: ready ? "DONE" : "FAILED",
    duration_ms: Math.round(performance.now() - tAud),
    summary: `Validación estructural (${roundsRun} intento): ${ready ? "lista para revisión visual humana" : "requiere correcciones"}`,
    details: { ...audit, version_n: built.n, findings_count: findings.length, ready_for_review: ready, published: false },
  });
  checkActive();

  db.transaction(() => appendEvent(db, {
    actor: p.userId,
    type: "orchestrator.run_completed",
    entity: "site",
    entityId: siteId,
    data: {
      job_id: jobId,
      build_mode: mode,
      template_id: appliedTemplate,
      version_n: built.n,
      flux_generated: fluxGenerated,
      placeholders: briefs.filter((b) => b.status === "PLACEHOLDER").length,
      doc_revision: docState.revision,
      audit,
    },
  })).immediate();

  const geminiItems = briefs
    .filter((b) => b.status !== "GENERATED")
    .map((b) => ({
      title: b.title,
      prompt: b.prompt,
      target_sku: b.target_sku,
      target_role: b.target_role,
      url: "https://gemini.google.com/app",
    }));

  return {
    job_id: jobId,
    status: ready ? "READY_FOR_REVIEW" : "BLOCKED",
    audit,
    published: false,
    build_mode: mode,
    available_frameworks: BUILD_MODES,
    template_id: appliedTemplate,
    revision: docState.revision,
    n: built.n,
    stages,
    assets: briefs,
    findings,
    ...(geminiItems.length ? { external_prompt: true, provider: "gemini", url: "https://gemini.google.com/app", items: geminiItems } : {}),
    ...(candidates.length ? { candidates } : {}),
  };
}
