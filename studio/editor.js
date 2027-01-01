import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://pkrovnrhbcxxjkpovpwk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_g3WoRQZpDSRsoTlSPXeUEg_wEaK5j5g";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const params = new URLSearchParams(location.search);
const postId = params.get("id");
const editorView = document.querySelector("#editor-view");
const previewView = document.querySelector("#preview-view");
const errorView = document.querySelector("#editor-error");
const errorMessage = document.querySelector("#error-message");
const canvas = document.querySelector("#block-canvas");
const titleInput = document.querySelector("#post-title");
const subtitleInput = document.querySelector("#post-subtitle");
const statusInput = document.querySelector("#post-status");
const categoryInput = document.querySelector("#post-category");
const tagsInput = document.querySelector("#post-tags");
const excerptInput = document.querySelector("#post-excerpt");
const coverInput = document.querySelector("#post-cover");
const featuredInput = document.querySelector("#post-featured");
const featuredHelp = document.querySelector("#featured-help");
let currentFeatured = false;
const saveIndicator = document.querySelector("#save-indicator");
const deletePostButton = document.querySelector("#delete-post-button");
const retrySaveButton = document.querySelector("#retry-save-button");
const sidebarToggle = document.querySelector("#sidebar-toggle");
const wordCount = document.querySelector("#word-count");
const readingTime = document.querySelector("#reading-time");

let blocks = [];
let saveTimer = null;
let saving = false;
let editVersion = 0;
let savedVersion = 0;
let savePromise = null;
let loaded = false;
let currentSlug = null;
let currentPublishedAt = null;

function setSaveState(message, isError = false) {
  saveIndicator.textContent = message;
  saveIndicator.classList.toggle("error", isError);
  saveIndicator.classList.toggle("saving", message === "Saving…");
  retrySaveButton.hidden = !isError;
}

function updateWritingStats() {
  const text = [titleInput.value, subtitleInput.value, ...blocks.map(block => {
    const holder = document.createElement("div");
    holder.innerHTML = block.format === "html" ? sanitizeRichHTML(block.text || "") : escapeHTML(block.text || "");
    return holder.textContent || "";
  })].join(" ").replace(/\\s+/g, " ").trim();
  const words = text ? text.split(/\\s+/).filter(Boolean).length : 0;
  wordCount.textContent = `${words.toLocaleString()} ${words === 1 ? "word" : "words"}`;
  const minutes = Math.max(1, Math.ceil(words / 220));
  readingTime.textContent = `${minutes} min read`;
}

function showError(message) {
  editorView.hidden = true;
  previewView.hidden = true;
  errorView.hidden = false;
  errorMessage.textContent = message;
}

function safeHttpUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.href : ""; } catch { return ""; }
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "writing";
}


function sanitizeRichHTML(value) {
  const parsed = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "U", "S", "A", "UL", "OL", "LI", "BR", "P", "DIV", "H2", "H3", "BLOCKQUOTE", "PRE", "CODE", "SUB", "SUP"]);
  const blockTags = new Set(["P", "DIV", "H2", "H3", "LI", "BLOCKQUOTE"]);
  function clean(node) {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE) { child.remove(); return; }
      if (child.tagName === "SPAN") {
        const style = child.getAttribute("style") || "";
        const bold = /font-weight\s*:\s*(bold|[6-9]00)/i.test(style);
        const italic = /font-style\s*:\s*italic/i.test(style);
        const underline = /text-decoration(?:-line)?\s*:[^;]*underline/i.test(style);
        clean(child);
        let replacement = document.createDocumentFragment();
        while (child.firstChild) replacement.append(child.firstChild);
        for (const tag of [underline ? "u" : null, italic ? "em" : null, bold ? "strong" : null].filter(Boolean)) {
          const wrapper = document.createElement(tag);
          wrapper.append(replacement);
          replacement = wrapper;
        }
        child.replaceWith(replacement);
        return;
      }
      if (!allowed.has(child.tagName)) { clean(child); child.replaceWith(...child.childNodes); return; }
      if (child.tagName === "A") {
        const href = safeHttpUrl(child.getAttribute("href") || "");
        [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
        if (href) { child.setAttribute("href", href); child.setAttribute("target", "_blank"); child.setAttribute("rel", "noopener noreferrer"); }
        else { clean(child); child.replaceWith(...child.childNodes); return; }
      } else {
        const sourceStyle = child.getAttribute("style") || "";
        const align = (sourceStyle.match(/text-align\s*:\s*(left|center|right|justify)/i) || [])[1]?.toLowerCase()
          || (child.getAttribute("align") || "").toLowerCase();
        const lineHeight = (sourceStyle.match(/line-height\s*:\s*([0-3](?:\.\d+)?|[0-3]00%)/i) || [])[1];
        [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
        if (blockTags.has(child.tagName)) {
          if (["left", "center", "right", "justify"].includes(align)) child.style.textAlign = align;
          const lineHeightValue = lineHeight?.endsWith("%") ? Number.parseFloat(lineHeight) / 100 : Number.parseFloat(lineHeight);
          if (lineHeight && lineHeightValue >= 1 && lineHeightValue <= 3.5) child.style.lineHeight = lineHeight;
        }
      }
      clean(child);
    });
  }
  clean(parsed.body);
  return parsed.body.innerHTML;
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
}
function blockHTML(block) {
  if (block.format === "html") return sanitizeRichHTML(block.text || "");
  if (block.type === "list") return `<ul>${(block.text || "").split("\n").filter(Boolean).map(item => `<li>${escapeHTML(item)}</li>`).join("") || "<li><br></li>"}</ul>`;
  return escapeHTML(block.text || "");
}

let activeEditable = null;
let activeBlock = null;
let savedTextRange = null;
const formatToolbar = document.querySelector("#inline-format-toolbar");

function rememberTextSelection() {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !activeEditable) return;
  const range = selection.getRangeAt(0);
  if (activeEditable.contains(range.commonAncestorContainer)) {
    savedTextRange = range.cloneRange();
    formatToolbar.hidden = false;
  }
}

function restoreTextSelection() {
  if (!activeEditable) return null;
  activeEditable.focus();
  const selection = window.getSelection();
  if (savedTextRange && activeEditable.contains(savedTextRange.commonAncestorContainer)) {
    selection.removeAllRanges();
    selection.addRange(savedTextRange);
  }
  return selection?.rangeCount ? selection.getRangeAt(0) : null;
}

function ensureParagraphBlocks(editable) {
  if (editable.querySelector("p, div, h2, h3, blockquote, li")) return;
  const paragraph = document.createElement("p");
  while (editable.firstChild) paragraph.append(editable.firstChild);
  if (!paragraph.childNodes.length) paragraph.append(document.createElement("br"));
  editable.append(paragraph);
}

function selectedParagraphBlocks(range) {
  const candidates = [...activeEditable.querySelectorAll("p, div, h2, h3, blockquote, li")];
  if (range?.collapsed) {
    const start = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
    const nearest = start?.closest("p, div, h2, h3, blockquote, li");
    const fallback = activeEditable.querySelector("p, div, h2, h3, blockquote, li") || activeEditable;
    return nearest && activeEditable.contains(nearest) ? [nearest] : [fallback];
  }
  const intersecting = candidates.filter(element => {
    try { return range?.intersectsNode(element); } catch { return false; }
  });
  const deepest = intersecting.filter(element => !intersecting.some(other => other !== element && element.contains(other)));
  return deepest.length ? deepest : [activeEditable.querySelector("p, div, h2, h3, blockquote, li") || activeEditable];
}

function applyParagraphStyle(property, value) {
  if (!activeEditable || !activeBlock) return;
  let range = restoreTextSelection();
  ensureParagraphBlocks(activeEditable);
  range = restoreTextSelection() || range;
  selectedParagraphBlocks(range).forEach(element => { element.style[property] = value; });
  activeBlock.format = "html";
  activeBlock.align = null;
  activeBlock.text = sanitizeRichHTML(activeEditable.innerHTML);
  scheduleSave();
}

canvas.addEventListener("focusin", event => {
  const editable = event.target.closest("[contenteditable=true]");
  if (!editable || editable.closest("[data-type=code]")) {
    activeEditable = null;
    activeBlock = null;
    formatToolbar.hidden = true;
    return;
  }
  activeEditable = editable;
  activeBlock = blocks.find(item => item.id === editable.closest(".editor-block")?.dataset.id) || null;
  formatToolbar.hidden = !activeBlock;
});
document.addEventListener("selectionchange", rememberTextSelection);

function applyInlineFormat(command) {
  if (!activeEditable || !activeBlock) return;
  restoreTextSelection();
  if (command === "link") {
    const value = prompt("Paste the link URL (https://…)");
    if (!value) return;
    const url = safeHttpUrl(value.trim());
    if (!url) { alert("Please use a valid HTTP or HTTPS link URL."); return; }
    document.execCommand("createLink", false, url);
  } else {
    document.execCommand(command, false);
  }
  activeBlock.format = "html";
  activeBlock.text = sanitizeRichHTML(activeEditable.innerHTML);
  const currentSelection = window.getSelection();
  if (currentSelection?.rangeCount) savedTextRange = currentSelection.getRangeAt(0).cloneRange();
  scheduleSave();
}

formatToolbar.querySelectorAll("[data-align]").forEach(button => {
  button.addEventListener("mousedown", event => event.preventDefault());
  button.addEventListener("click", () => {
    const alignment = button.dataset.align;
    const commands = { left: "justifyLeft", center: "justifyCenter", right: "justifyRight", justify: "justifyFull" };
    if (!commands[alignment] || !activeEditable || !activeBlock) return;
    let range = restoreTextSelection();
    ensureParagraphBlocks(activeEditable);
    range = restoreTextSelection() || range;
    document.execCommand(commands[alignment], false);
    activeBlock.format = "html";
    activeBlock.align = null;
    activeBlock.text = sanitizeRichHTML(activeEditable.innerHTML);
    scheduleSave();
    formatToolbar.querySelectorAll("[data-align]").forEach(item => {
      item.setAttribute("aria-pressed", String(item.dataset.align === alignment));
    });
  });
});

formatToolbar.querySelectorAll("[data-format]").forEach(button => {
  button.addEventListener("mousedown", event => event.preventDefault());
  button.addEventListener("click", () => applyInlineFormat(button.dataset.format));
});

formatToolbar.querySelectorAll("[data-insert]").forEach(button => {
  button.addEventListener("mousedown", event => event.preventDefault());
  button.addEventListener("click", () => {
    if (!activeEditable || !activeBlock) return;
    restoreTextSelection();
    document.execCommand(button.dataset.insert, false);
    activeBlock.format = "html";
    activeBlock.text = sanitizeRichHTML(activeEditable.innerHTML);
    scheduleSave();
  });
});

const lineSpacingSelect = document.querySelector("#line-spacing");
lineSpacingSelect?.addEventListener("mousedown", rememberTextSelection);
lineSpacingSelect?.addEventListener("change", () => {
  if (!lineSpacingSelect.value) return;
  applyParagraphStyle("lineHeight", lineSpacingSelect.value);
  lineSpacingSelect.value = "";
});

function makeBlock(type, text = "") {
  return { id: crypto.randomUUID(), type, text, ...( ["paragraph","heading","quote","list"].includes(type) ? { format: "html" } : {}) };
}

function renderBlock(block, focus = false) {
  const wrapper = document.createElement("section");
  wrapper.className = "editor-block";
  wrapper.dataset.type = block.type;
  wrapper.dataset.id = block.id;

  const kind = document.createElement("div");
  kind.className = "block-kind";
  kind.textContent = block.type;
  wrapper.append(kind);

  if (block.type === "image") {
    const image = document.createElement("img");
    image.className = "block-image";
    image.src = safeHttpUrl(block.url) || "";
    image.alt = block.alt || "";
    image.hidden = !block.url;
    const caption = document.createElement("div");
    caption.className = "block-text";
    caption.contentEditable = "true";
    caption.dataset.placeholder = "Image caption (optional)";
    caption.textContent = block.text || "";
    caption.addEventListener("input", () => { block.text = caption.textContent; scheduleSave(); });
    const upload = document.createElement("button");
    upload.type = "button";
    upload.className = "upload-image-button";
    upload.textContent = "Upload image";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/jpeg,image/png,image/webp,image/gif";
    fileInput.className = "image-file-input";
    fileInput.hidden = true;
    upload.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const publicUrl = await uploadImage(file);
      fileInput.value = "";
      if (!publicUrl) return;
      block.url = publicUrl;
      image.src = publicUrl;
      image.hidden = false;
      scheduleSave();
    });
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = "Change image URL";
    change.addEventListener("click", () => {
      const url = prompt("Paste an image URL", block.url || "");
      if (url === null) return;
      const safeUrl = safeHttpUrl(url.trim());
      if (!safeUrl) { alert("Please use a valid HTTP or HTTPS image URL."); return; }
      block.url = safeUrl;
      image.src = block.url;
      image.hidden = !block.url;
      scheduleSave();
    });
    wrapper.append(image, caption, upload, fileInput, change);
  } else if (block.type === "link") {
    const link = document.createElement("a");
    link.className = "block-link";
    link.href = safeHttpUrl(block.url) || "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = block.text || block.url || "Link";
    wrapper.append(link);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit link";
    edit.addEventListener("click", () => editLink(block));
    wrapper.append(edit);
  } else {
    const content = document.createElement("div");
    content.className = "block-text";
    content.contentEditable = "true";
    content.spellcheck = true;
    content.dataset.placeholder = block.type === "code" ? "Write or paste code…" : block.type === "quote" ? "Write a quotation…" : block.type === "heading" ? "Section heading" : block.type === "list" ? "One item per line…" : "Start writing…";
    content.style.textAlign = ["left", "center", "right", "justify"].includes(block.align) ? block.align : "left";
    if (block.format === "html" || block.type === "list") content.innerHTML = blockHTML(block);
    else content.textContent = block.text || "";
    content.addEventListener("input", () => { if (block.type === "code") block.text = content.textContent; else { block.format = "html"; block.text = sanitizeRichHTML(content.innerHTML); } scheduleSave(); });
    if (block.type !== "code") {
      content.addEventListener("paste", event => {
        event.preventDefault();
        const html = event.clipboardData?.getData("text/html") || "";
        const plain = event.clipboardData?.getData("text/plain") || "";
        const safeHTML = html ? sanitizeRichHTML(html) : plain.split(/\r?\n/).map(line => escapeHTML(line)).join("<br>");
        document.execCommand("insertHTML", false, safeHTML);
        block.format = "html";
        block.text = sanitizeRichHTML(content.innerHTML);
        scheduleSave();
      });
    }
    wrapper.append(content);
  }

  const tools = document.createElement("div");
  tools.className = "block-tools";
  const up = document.createElement("button");
  up.type = "button"; up.textContent = "↑"; up.title = "Move block up";
  up.addEventListener("click", () => moveBlock(block.id, -1));
  const down = document.createElement("button");
  down.type = "button"; down.textContent = "↓"; down.title = "Move block down";
  down.addEventListener("click", () => moveBlock(block.id, 1));
  const remove = document.createElement("button");
  remove.type = "button"; remove.textContent = "×"; remove.title = "Delete block";
  remove.addEventListener("click", () => {
    blocks = blocks.filter(item => item.id !== block.id);
    renderAll();
    scheduleSave();
  });
  tools.append(up, down, remove);
  wrapper.append(tools);
  canvas.append(wrapper);
  if (focus) {
    const editable = wrapper.querySelector("[contenteditable=true]");
    editable?.focus();
  }
}

function renderAll() {
  canvas.replaceChildren();
  blocks.forEach(block => renderBlock(block));
  updateWritingStats();
}

function moveBlock(id, direction) {
  const index = blocks.findIndex(block => block.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= blocks.length) return;
  [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
  renderAll();
  scheduleSave();
}

function addBlock(type) {
  if (type === "image") {
    blocks.push({ ...makeBlock("image"), url: "", alt: "" });
  } else if (type === "link") {
    const label = prompt("Link text");
    if (!label) return;
    const url = prompt("Paste the full link URL (https://…)");
    if (!url) return;
    const safeUrl = safeHttpUrl(url.trim());
    if (!safeUrl) { alert("Please use a valid HTTP or HTTPS link URL."); return; }
    blocks.push({ ...makeBlock("link", label.trim()), url: safeUrl });
  } else {
    blocks.push(makeBlock(type));
  }
  renderAll();
  canvas.lastElementChild?.querySelector("[contenteditable=true]")?.focus();
  scheduleSave();
}

function editLink(block) {
  const label = prompt("Link text", block.text || "");
  if (label === null) return;
  const url = prompt("Link URL", block.url || "");
  if (url === null) return;
  const safeUrl = safeHttpUrl(url.trim());
  if (!safeUrl) { alert("Please use a valid HTTP or HTTPS link URL."); return; }
  block.text = label;
  block.url = safeUrl;
  renderAll();
  scheduleSave();
}

async function uploadImage(file) {
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  if (!allowedTypes.has(file.type)) {
    alert("Choose a JPG, PNG, WebP, or GIF image.");
    return null;
  }
  if (file.size > 5 * 1024 * 1024) {
    alert("Images must be 5 MB or smaller.");
    return null;
  }

  setSaveState("Uploading image…");
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    setSaveState(userError?.message || "Please sign in again to upload images.", true);
    return null;
  }

  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  const path = `${userData.user.id}/${postId}/${crypto.randomUUID()}.${extensions[file.type]}`;
  const { error: uploadError } = await supabase.storage
    .from("writing-publi")
    .upload(path, file, {
      cacheControl: "31536000",
      upsert: false,
      contentType: file.type
    });

  if (uploadError) {
    setSaveState(uploadError.message || "Image upload failed.", true);
    return null;
  }

  const { data } = supabase.storage.from("writing-publi").getPublicUrl(path);
  if (!data?.publicUrl) {
    setSaveState("Image uploaded, but its public URL could not be created.", true);
    return null;
  }
  setSaveState("Image uploaded. Saving…");
  return data.publicUrl;
}

function collectFields() {
  const title = titleInput.value.trim() || "Untitled";
  const isPublished = statusInput.value === "published";
  const publishedAt = isPublished ? (currentPublishedAt || new Date().toISOString()) : null;
  const slug = isPublished ? (currentSlug || `${slugify(title)}-${postId.slice(0, 8)}`) : currentSlug;
  return {
    title,
    subtitle: subtitleInput.value.trim() || null,
    status: statusInput.value,
    slug,
    category: categoryInput.value.trim() || "Notes",
    tags: tagsInput.value.split(",").map(tag => tag.trim()).filter(Boolean),
    excerpt: excerptInput.value.trim() || null,
    cover_image: safeHttpUrl(coverInput.value.trim()) || null,
    content: blocks.map(({ id, type, text, url, alt, format, align }) => ({ id, type, text: text || "", ...(format ? { format } : {}), ...(align && ["left", "center", "right", "justify"].includes(align) ? { align } : {}), ...(url ? { url } : {}), ...(alt ? { alt } : {}) })),
    updated_at: new Date().toISOString(),
    published_at: publishedAt
  };
}

async function saveNow() {
  if (!loaded) return;
  clearTimeout(saveTimer);
  if (savePromise) return savePromise;

  savePromise = (async () => {
    saving = true;
    try {
      while (savedVersion < editVersion) {
        const versionBeingSaved = editVersion;
        const payload = collectFields();
        setSaveState("Saving…");
        if (payload.status !== "published" && currentFeatured) {
          const { error: unpinError } = await supabase.rpc("set_featured_post", { target_post_id: null });
          if (unpinError) throw new Error(unpinError.message || "Could not unpin this article.");
          currentFeatured = false;
          featuredInput.checked = false;
        }
        const { error } = await supabase.from("posts").update(payload).eq("id", postId);
        if (error) throw error;
        currentSlug = payload.slug || null;
        currentPublishedAt = payload.published_at || null;
        savedVersion = versionBeingSaved;
      }
      setSaveState("All changes saved");
    } catch (error) {
      setSaveState(error?.message || "Save failed. Your changes are still here.", true);
    } finally {
      saving = false;
    }
  })();

  try {
    await savePromise;
  } finally {
    savePromise = null;
    if (savedVersion < editVersion && !saveIndicator.classList.contains("error")) {
      saveTimer = setTimeout(saveNow, 0);
    }
  }
}

function scheduleSave() {
  if (!loaded) return;
  editVersion += 1;
  updateWritingStats();
  setSaveState("Unsaved changes");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 900);
}

function renderPreview() {
  document.querySelector("#preview-category").textContent = categoryInput.value || "Notes";
  document.querySelector("#preview-title").textContent = titleInput.value || "Untitled";
  document.querySelector("#preview-subtitle").textContent = subtitleInput.value;
  const cover = document.querySelector("#preview-cover");
  cover.src = safeHttpUrl(coverInput.value.trim()) || "";
  cover.hidden = !coverInput.value;
  const content = document.querySelector("#preview-content");
  content.replaceChildren();

  blocks.forEach(block => {
    let element;
    if (block.type === "heading") element = document.createElement("h2");
    else if (block.type === "quote") element = document.createElement("blockquote");
    else if (block.type === "code") element = document.createElement("pre");
    else if (block.type === "image") {
      element = document.createElement("figure");
      const img = document.createElement("img");
      img.src = safeHttpUrl(block.url) || "";
      img.alt = block.alt || "";
      element.append(img);
      if (block.text) { const caption = document.createElement("figcaption"); caption.textContent = block.text; element.append(caption); }
    } else if (block.type === "link") {
      element = document.createElement("p");
      const a = document.createElement("a");
      a.href = safeHttpUrl(block.url) || "#";
      a.textContent = block.text || block.url || "Link";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      element.append(a);
    } else if (block.type === "list") element = document.createElement("div");
    else element = block.format === "html" ? document.createElement("div") : document.createElement("p");

    if (block.format === "html" || block.type === "list") element.innerHTML = blockHTML(block);
    else if (block.type !== "image" && block.type !== "link") element.textContent = block.text || "";
    if (["left", "center", "right", "justify"].includes(block.align)) element.style.textAlign = block.align;
    content.append(element);
  });
}

async function loadPost() {
  if (!postId) { showError("No post was selected. Return to the dashboard and open a post."); return; }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) { location.href = "/studio/"; return; }

  const { data, error } = await supabase.from("posts").select("*").eq("id", postId).single();
  if (error || !data) { showError(error?.message || "This post could not be found."); return; }

  currentSlug = data.slug || null;
  currentPublishedAt = data.published_at || null;
  titleInput.value = data.title || "";
  subtitleInput.value = data.subtitle || "";
  statusInput.value = data.status || "idea";
  currentFeatured = Boolean(data.is_featured);
  featuredInput.checked = currentFeatured;
  featuredInput.disabled = statusInput.value !== "published";
  featuredHelp.textContent = featuredInput.disabled ? "Publish this article before pinning it. Only one article can be featured at a time." : "Pin this article to keep it featured. Pinning another article automatically replaces it.";
  categoryInput.value = data.category || "Notes";
  tagsInput.value = (data.tags || []).join(", ");
  excerptInput.value = data.excerpt || "";
  coverInput.value = data.cover_image || "";
  blocks = Array.isArray(data.content) ? data.content.map(item => ({ id: item.id || crypto.randomUUID(), type: item.type || "paragraph", text: item.text || "", ...(item.url ? { url: item.url } : {}), ...(item.alt ? { alt: item.alt } : {}), ...(item.format ? { format: item.format } : {}), ...(item.align && ["left", "center", "right", "justify"].includes(item.align) ? { align: item.align } : {}) })) : [];
  if (!blocks.length) blocks = [makeBlock("paragraph")];
  renderAll();
  editorView.hidden = false;
  loaded = true;
  editVersion = 0;
  savedVersion = 0;
  updateWritingStats();
  setSaveState("All changes saved");
}

document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => addBlock(button.dataset.add)));
document.querySelector("#append-paragraph").addEventListener("click", () => addBlock("paragraph"));
featuredInput.addEventListener("change", async () => {
  featuredInput.disabled = true;
  setSaveState(featuredInput.checked ? "Pinning article…" : "Removing featured pin…");
  const { error } = await supabase.rpc("set_featured_post", {
    target_post_id: featuredInput.checked ? postId : null
  });
  if (error) {
    featuredInput.checked = currentFeatured;
    setSaveState(error.message || "Could not update featured article.", true);
  } else {
    currentFeatured = featuredInput.checked;
    setSaveState(currentFeatured ? "Article pinned as featured" : "Featured pin removed");
  }
  featuredInput.disabled = statusInput.value !== "published";
});
statusInput.addEventListener("change", () => {
  featuredInput.disabled = statusInput.value !== "published";
  if (statusInput.value !== "published") {
    featuredHelp.textContent = "Only published articles can be featured. Saving this status will remove its featured pin.";
  } else {
    featuredHelp.textContent = "Pin this article to keep it featured. Pinning another article automatically replaces it.";
  }
});
[titleInput, subtitleInput, statusInput, categoryInput, tagsInput, excerptInput, coverInput].forEach(input => {
  input.addEventListener("input", scheduleSave);
  input.addEventListener("change", scheduleSave);
});
const coverFileInput = document.querySelector("#cover-image-file");
document.querySelector("#upload-cover-button").addEventListener("click", () => coverFileInput.click());
coverFileInput.addEventListener("change", async () => {
  const file = coverFileInput.files?.[0];
  if (!file) return;
  const publicUrl = await uploadImage(file);
  coverFileInput.value = "";
  if (!publicUrl) return;
  coverInput.value = publicUrl;
  scheduleSave();
});
document.querySelector("#preview-button").addEventListener("click", () => {
  if (!loaded) return;
  renderPreview();
  editorView.hidden = true;
  previewView.hidden = false;
});
document.querySelector("#close-preview").addEventListener("click", () => {
  previewView.hidden = true;
  editorView.hidden = false;
});
deletePostButton.addEventListener("click", async () => {
  const title = titleInput.value.trim() || "Untitled";
  if (!window.confirm(`Permanently delete “${title}”? This cannot be undone.`)) return;

  deletePostButton.disabled = true;
  deletePostButton.textContent = "Deleting…";
  clearTimeout(saveTimer);

  while (saving) await new Promise(resolve => setTimeout(resolve, 100));
  if (savedVersion < editVersion) await saveNow();
  if (saveIndicator.classList.contains("error")) {
    deletePostButton.disabled = false;
    deletePostButton.textContent = "Delete post";
    return;
  }

  const { error } = await supabase.from("posts").delete().eq("id", postId);
  if (error) {
    setSaveState(error.message || "Could not delete this post.", true);
    deletePostButton.disabled = false;
    deletePostButton.textContent = "Delete post";
    return;
  }
  location.href = "/studio/";
});

document.querySelector("#back-button").addEventListener("click", () => { location.href = "/studio/"; });
retrySaveButton.addEventListener("click", () => { setSaveState("Retrying save…"); saveNow(); });
sidebarToggle.addEventListener("click", () => {
  const collapsed = editorView.classList.toggle("sidebar-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.textContent = collapsed ? "Show publishing" : "Hide publishing";
});
window.addEventListener("beforeunload", event => {
  if (savedVersion < editVersion || saving) {
    event.preventDefault();
    event.returnValue = "";
  }
});

[titleInput, subtitleInput].forEach(input => input.addEventListener("input", updateWritingStats));
loadPost();
