import { expect, test } from 'bun:test';
import { harness } from './helpers';
import { authenticate } from '../src/core/auth';
import { compileDocumentToHtml, getSiteDocument } from '../src/commerce/document';
import { getSite } from '../src/commerce/sites';
import { profileHeroFromDocument } from '../src/web/facil_logic.js';

/**
 * Regresión F1/F2 del flujo Perfil (recorte de portada y logo) sobre el contrato
 * REAL del servidor, sin navegador:
 *
 *  F1 — GET /v1/sites/:id/document devuelve {…, document:{root}, revision}
 *       (getSiteDocument envuelve). profileHeroFromDocument debe leer la portada
 *       y el promo de ahí; antes del fix recorría doc?.root y al reabrir el
 *       editor la portada publicada nunca hidrataba («Reencuadrar portada» no
 *       aparecía) aunque sí se conservaba al republicar.
 *  F2 — La vitrina /s/ compila el header desde header_main.props.logo_url del
 *       DocumentIR, no desde el spec. El op {node.set_asset, header_main, role:
 *       "logo"} (el que syncToServerNow envía tras reencuadrar la foto) debe
 *       parchar ese nodo y verse en el HTML compilado; antes el logo recortado
 *       llegaba a la tarjeta Comprar (spec) pero la vitrina conservaba el
 *       original.
 */

async function store() {
  const h = harness();
  const u = await h.user('audit_perfil_' + Math.random().toString(36).slice(2, 8));
  const prov = await u.call('POST', '/v1/providers', { kind: 'HUMAN', display_name: 'Audit' });
  const s = await u.call('POST', '/v1/sites', {
    provider_id: prov.json.id,
    slug: 'audit-' + Math.random().toString(36).slice(2, 8),
    name: 'Cafetería Audit',
    tagline: 'Café ficticio de prueba',
    faq: [{ q: 'Question', a: 'Answer' }],
  });
  if (s.status !== 201) throw new Error(JSON.stringify(s.json));
  const p = authenticate(h.db, 'Bearer ' + u.token);
  return { h, u, p, id: s.json.id as string };
}

function headerLogoImg(html: string): string {
  const m = html.match(/<img class="ism-logo" src="([^"]*)"/);
  return m ? m[1]! : '';
}

test('F1: la portada y el promo publicados hidratan al reabrir Perfil (contrato {document:{root}})', async () => {
  const { h, u, id } = await store();
  try {
    // Publicar portada + promo vía la ruta real que usa facil.js (URL /media/med_* válida para safeImageUrl).
    const before = await u.call('GET', `/v1/sites/${id}/document`);
    expect(before.status).toBe(200);
    expect(before.json.document?.root).toBeTruthy(); // contrato: envuelto en .document
    const patch = await u.call('POST', `/v1/sites/${id}/document/patch`, {
      expected_revision: before.json.revision,
      ops: [
        { op: 'node.set_asset', node_id: 'hero_main', url: '/media/med_auditportada01.jpg', role: 'hero', alt: 'Cafetería Audit' },
        { op: 'node.set_text', node_id: 'hero_main', field: 'eyebrow', value: '2×1 en cafés de olla' },
      ],
    });
    expect(patch.status).toBe(201); // patch crea una revisión del documento

    // Lo que hace facil.js al reabrir el editor: GET document → profileHeroFromDocument(respuesta).
    const got = await u.call('GET', `/v1/sites/${id}/document`);
    const hero = profileHeroFromDocument(got.json);
    expect(hero).toEqual({ coverUrl: '/media/med_auditportada01.jpg', promo: '2×1 en cafés de olla' });
  } finally {
    h.db.close();
  }
});

test('F2: el op de logo sobre header_main llega al header compilado de la vitrina', async () => {
  const { h, u, p, id } = await store();
  try {
    const before = await u.call('GET', `/v1/sites/${id}/document`);
    // El op exacto que syncToServerNow envía tras «Guardar recorte» de la foto.
    const patch = await u.call('POST', `/v1/sites/${id}/document/patch`, {
      expected_revision: before.json.revision,
      ops: [
        { op: 'node.set_asset', node_id: 'header_main', url: '/media/med_auditlogo0001.jpg', role: 'logo', alt: 'Cafetería Audit' },
        { op: 'node.set_asset', node_id: 'hero_main', url: '/media/med_auditportada01.jpg', role: 'hero', alt: 'Cafetería Audit' },
      ],
    });
    expect(patch.status).toBe(201); // patch crea una revisión del documento
    expect(patch.json.diff?.some((d: any) => d.target === 'header_main.logo_url')).toBe(true);

    // La vitrina /s/ se compila desde el DocumentIR: el header usa header_main.props.logo_url.
    const got = await u.call('GET', `/v1/sites/${id}/document`);
    const site = getSite(h.db, p, id);
    const html = compileDocumentToHtml(got.json.document, site.spec, site.products, site.order_url);
    expect(headerLogoImg(html)).toBe('/media/med_auditlogo0001.jpg');
    expect(html).toContain('/media/med_auditportada01.jpg');
    // Marca visible y sin encuadre CSS: el recorte está horneado, no posicionado.
    expect(html).toContain('data-edit-field="brand"');
    expect(html).not.toContain('object-position');
  } finally {
    h.db.close();
  }
});
