// Safe, zero-innerHTML Markdown renderer for ISyMarket Studio.
// Supports headings, paragraphs, bullet/numbered lists, responsive tables, fenced code blocks,
// **bold**, *italic*, `code`, safe https/http/relative links, and explicit <br> breaks.
// All raw HTML (<script>, <img onerror=...>, <svg onload=...>, javascript: URLs) is rendered as plain text.

export function isSafeLinkUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return false;
  if (s.startsWith("/") && !s.startsWith("//")) return true;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function el(doc, tag, attrs, ...kids) {
  const node = doc.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null && v !== false) node.setAttribute(k, v === true ? "" : String(v));
    }
  }
  for (const k of kids.flat()) {
    if (k != null && k !== false) node.appendChild(typeof k === "string" ? doc.createTextNode(k) : k);
  }
  return node;
}

export function renderInlineMarkdown(text, doc = document) {
  const frag = doc.createDocumentFragment();
  const src = String(text || "");
  // Match <br>, **bold**, `code`, [label](url), or *italic*
  const re = /(<br\s*\/?>)|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(?<!\*)\*([^*\n]+)\*(?!\*)/gi;
  let last = 0;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m.index > last) frag.appendChild(doc.createTextNode(src.slice(last, m.index)));
    if (m[1]) {
      frag.appendChild(doc.createElement("br"));
    } else if (m[2] !== undefined) {
      frag.appendChild(el(doc, "strong", null, m[2]));
    } else if (m[3] !== undefined) {
      frag.appendChild(el(doc, "code", null, m[3]));
    } else if (m[4] !== undefined && m[5] !== undefined) {
      if (isSafeLinkUrl(m[5])) {
        frag.appendChild(el(doc, "a", { href: m[5], target: "_blank", rel: "noopener noreferrer" }, m[4]));
      } else {
        frag.appendChild(doc.createTextNode(m[4]));
      }
    } else if (m[6] !== undefined) {
      frag.appendChild(el(doc, "em", null, m[6]));
    }
    last = re.lastIndex;
  }
  if (last < src.length) frag.appendChild(doc.createTextNode(src.slice(last)));
  return frag;
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSep(line) {
  const t = line.trim();
  if (!t.includes("-")) return false;
  const cells = splitTableRow(t);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function renderMarkdown(text, doc = document) {
  const root = doc.createDocumentFragment();
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (/^```/.test(line.trim())) {
      i++;
      const codeLines = [];
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      root.appendChild(el(doc, "pre", { class: "md-pre" }, el(doc, "code", null, codeLines.join("\n"))));
      continue;
    }

    // Heading (#, ##, ###)
    const hm = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hm) {
      const level = Math.min(4, hm[1].length + 1);
      root.appendChild(el(doc, `h${level}`, { class: "md-h" }, renderInlineMarkdown(hm[2], doc)));
      i++;
      continue;
    }

    // Markdown table
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = el(doc, "thead", null, el(doc, "tr", null, ...headers.map((c) => el(doc, "th", null, renderInlineMarkdown(c, doc)))));
      const tbody = el(doc, "tbody", null, ...bodyRows.map((row) =>
        el(doc, "tr", null, ...headers.map((_, idx) => el(doc, "td", null, renderInlineMarkdown(row[idx] ?? "", doc)))),
      ));
      root.appendChild(el(doc, "div", { class: "md-table-wrap" }, el(doc, "table", { class: "md-table" }, thead, tbody)));
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ""));
        i++;
      }
      root.appendChild(el(doc, "ul", { class: "md-list" }, ...items.map((it) => el(doc, "li", null, renderInlineMarkdown(it, doc)))));
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
        i++;
      }
      root.appendChild(el(doc, "ol", { class: "md-list" }, ...items.map((it) => el(doc, "li", null, renderInlineMarkdown(it, doc)))));
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) {
      para.push(lines[i]);
      i++;
    }
    const p = doc.createElement("p");
    p.className = "md-p";
    para.forEach((pl, idx) => {
      if (idx > 0) p.appendChild(doc.createElement("br"));
      p.appendChild(renderInlineMarkdown(pl, doc));
    });
    root.appendChild(p);
  }

  return root;
}
