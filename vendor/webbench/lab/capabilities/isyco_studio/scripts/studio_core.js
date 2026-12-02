/* cap.isyco.studio — studio_core.js
   Frontend del editor web. Lee/escribe .iesy via el CLI server
   (127.0.0.1:7331). Pipeline ChangeSet -> Validate (server) -> Apply.
   El editor NUNCA escribe dist/ directly. Publicar delega al
   materializer (PublishAuthority: materializer_only). */

(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var sectionsDataEl = document.getElementById("studio-sections-data");
  var sections = sectionsDataEl ? JSON.parse(sectionsDataEl.textContent || "[]") : [];
  var previewBaseEl = document.getElementById("studio-preview-base");
  var previewBase = previewBaseEl ? previewBaseEl.textContent.trim() : "/preview";

  var activeSection = null;     // {anchor, iesy_path, capability, representation, label}
  var currentDoc = null;        // doc YAML cargado
  var dirty = false;
  var mode = "client";

  // --- helpers ---
  function setStatus(msg, klass) {
    var el = $("studio-status");
    el.className = "studio-status" + (klass ? " is-" + klass : "");
    $("studio-status-msg").textContent = msg;
  }

  function flashHint(msg) {
    $("studio-form-hint").textContent = msg || "";
  }

  function isLocalizedString(v) {
    // localized dict tiene keys de idioma ('es','en', etc.) -> string
    return v && typeof v === "object" && !Array.isArray(v)
      && Object.keys(v).every(function (k) { return typeof v[k] === "string"; });
  }

  function esc(s) {
    return String(s).replace(/&/g, "&").replace(/</g, "<").replace(/>/g, ">");
  }

  function renderForm(section, doc) {
    var content = doc.Content || {};
    var html = '<p class="studio-eyebrow">' + esc(section.capability) + " · " + esc(section.representation) + "</p>";
    html += '<h1>' + esc(section.label || section.anchor) + "</h1>";

    function renderField(path, value, labelHint) {
      // path -> "Content.title.es" en server. Pero nuestro dotted_path empieza con "Content."
      // por convencion del contrato (ver cli.py::_apply_changes).
      function buildOne(name, fieldPath, v) {
        var isLong = (typeof v === "string" && v.length > 80);
        var out = '<div class="studio-field">';
        out += '<label>' + esc(name) + '</label>';
        if (isLong) {
          out += '<textarea data-path="' + esc(fieldPath) + '" rows="3">' + esc(v) + '</textarea>';
        } else {
          out += '<input data-path="' + esc(fieldPath) + '" type="text" value="' +
                  esc(v).replace(/"/g, """) + '">';
        }
        out += '</div>';
        return out;
      }

      var html = "";
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        html += '<div class="studio-field-lang"><small>' + esc("VALOR") + '</small>';
        html += buildOne((labelHint || path), path, value);
        html += '</div>';
      } else if (isLocalizedString(value)) {
        html += '<div class="studio-field-lang">';
        Object.keys(value).forEach(function (lang) {
          html += '<small>' + esc(lang.toUpperCase()) + '</small>';
          html += buildOne((labelHint || path) + " (" + lang + ")", path + "." + lang, value[lang]);
        });
        html += '</div>';
      } else {
        // skip estructuras complejas (items, etc.) en MVP — solo edit campos planos/localizados
        html += '<div class="studio-field"><label>' + esc(labelHint || path) +
                ' <small>(no editable en MVP)</small></label></div>';
      }
      return html;
    }

    // Render fields del Content del .iesy
    Object.keys(content).forEach(function (k) {
      var v = content[k];
      var path = "Content." + k;
      // skip estructuras complejas (items, categories, etc.) en MVP
      if (Array.isArray(v) || (v && typeof v === "object" && !isLocalizedString(v))) {
        html += '<div class="studio-field"><label>' + esc(k) +
                ' <small>(no editable en MVP — array/obj)</small></label></div>';
        return;
      }
      html += renderField(path, v, k);
    });

    $("studio-form-fields").innerHTML = html;
    $("studio-form-title").style.display = "none"; // ya puse el h1 inline
    $("studio-actions").style.display = "flex";
    flashHint("Recordá: Guardar escribe el .iesy. Publicar regenera el dist/.");
  }

  function loadSection(section) {
    activeSection = section;
    $("studio-active-section").textContent = section.label;
    setStatus("Leyendo " + section.iesy_path + "…", "syncing");
    var rel = section.iesy_path.replace(/^content\//, "");
    fetch("/studio/contract?path=" + encodeURIComponent(rel))
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (res) {
        currentDoc = res.doc;
        renderForm(section, currentDoc);
        setStatus("Sección cargada.", "ok");
        dirty = false;
      })
      .catch(function (err) {
        setStatus("Error leyendo contrato: " + err.message, "err");
        $("studio-form-fields").innerHTML =
          '<p style="color:#c2786b">No se pudo leer ' + esc(section.iesy_path) +
          '. ¿El CLI server está corriendo en 127.0.0.1:7331?</p>';
      });

    document.querySelectorAll("#studio-sections li").forEach(function (li) {
      li.classList.toggle("is-active",
        li.getAttribute("data-anchor") === section.anchor);
    });
  }

  function collectChanges() {
    var changes = {};
    document.querySelectorAll("#studio-form-fields [data-path]").forEach(function (el) {
      var path = el.getAttribute("data-path");
      var v = el.value;
      changes[path] = v;
    });
    return changes;
  }

  function save() {
    if (!activeSection || !currentDoc) return;
    var changes = collectChanges();
    var rel = activeSection.iesy_path.replace(/^content\//, "");
    var payload = { path: rel, changes: changes };
    setStatus("Guardando " + rel + "…", "syncing");
    fetch("/studio/write-content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, json: j }; }); })
      .then(function (res) {
        if (res.ok) {
          setStatus("Guardado ✓ — " + Object.keys(changes).length + " campos. (Falta Publicar)", "ok");
          flashHint("Listo. Hacé Publicar para verlo en el preview.");
          dirty = false;
        } else {
          setStatus("Error guardando: " + (res.json.detail || res.json.error), "err");
        }
      })
      .catch(function (err) {
        setStatus("Error de red: " + err.message, "err");
      });
  }

  function publish() {
    setStatus("Publicando (corre el materializer)…", "syncing");
    flashHint("");
    fetch("/studio/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          setStatus("Publicado ✓ — materializer RC=0", "ok");
          refreshPreview();
        } else {
          setStatus("Publish fallido: " + (res.stderr || res.error || "").slice(0, 180), "err");
        }
      })
      .catch(function (err) {
        setStatus("Error de red publicando: " + err.message, "err");
      });
  }

  function refreshPreview() {
    var iframe = $("studio-iframe");
    var url = previewBase + "?ts=" + Date.now();
    iframe.src = url;
    $("studio-preview-meta").textContent = new Date().toLocaleTimeString();
  }

  // --- events ---
  document.querySelectorAll("#studio-sections li").forEach(function (li) {
    li.addEventListener("click", function () {
      if (dirty && !confirm("Hay cambios sin guardar. ¿Continuar?")) return;
      loadSection({
        anchor: li.getAttribute("data-anchor"),
        iesy_path: li.getAttribute("data-iesy-path"),
        capability: li.querySelector("small") ? li.querySelector("small").textContent.split(" · ")[0] : "",
        representation: li.querySelector("small") ? li.querySelector("small").textContent.split(" · ")[1] : "",
        label: li.childNodes[0].textContent.trim(),
      });
    });
  });

  document.querySelectorAll(".studio-mode-toggle button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.dataset.mode === "pro") {
        setStatus("Modo Pro: en el MVP solo modo Cliente. PROGRESS 2.", "syncing");
        return;
      }
      document.querySelectorAll(".studio-mode-toggle button").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      mode = btn.dataset.mode;
    });
  });

  $("studio-save").addEventListener("click", save);
  $("studio-publish").addEventListener("click", publish);
  $("studio-refresh-preview").addEventListener("click", refreshPreview);

  document.addEventListener("input", function (e) {
    if (e.target.matches("#studio-form-fields [data-path]")) {
      dirty = true;
    }
  });

  // --- boot ---
  refreshPreview();
  setStatus("Studio listo. Seleccioná una sección para editar.", "ok");
})();
