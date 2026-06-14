// AI Context Transfer v3.1 — Fixes sidebar chat list being extracted instead of active conversation

function EXTRACT_FROM_REACT() {

  function getText(el) {
    return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function sortByDOM(arr) {
    return arr.sort((a, b) =>
      a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    );
  }

  function dedup(msgs) {
    const out = [];
    for (const m of msgs) {
      if (!m.text || m.text.length < 3) continue;
      const last = out[out.length - 1];
      if (last && last.text === m.text) continue;
      if (last && last.text.includes(m.text) && m.text.length < 100) continue;
      if (last && m.text.includes(last.text) && last.text.length < 100) { out[out.length - 1] = m; continue; }
      out.push(m);
    }
    return out;
  }

  const hostname = location.hostname;
  const platform =
    hostname.includes("claude.ai")   ? "claude"  :
    hostname.includes("chatgpt.com") || hostname.includes("openai.com") ? "chatgpt" :
    hostname.includes("gemini.google.com") ? "gemini" : "unknown";
  const aiName = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" }[platform] || "AI";

  // ── Strategy 1: __NEXT_DATA__ — but only take the ACTIVE conversation ──────
  function tryNextData() {
    try {
      const nd = window.__NEXT_DATA__;
      if (!nd) return null;

      function isMessageArray(arr) {
        if (!Array.isArray(arr) || arr.length < 1) return false;
        // Must have role + content/text fields
        const sample = arr[0];
        if (!sample || typeof sample !== "object") return false;
        const hasRole = "role" in sample || "sender" in sample || "author" in sample;
        const hasContent = "content" in sample || "text" in sample || "message" in sample;
        return hasRole && hasContent;
      }

      function isSidebarList(arr) {
        // Sidebar entries have: name/title but NO meaningful text content per item
        // They look like {uuid, name, created_at} — no role field
        if (!Array.isArray(arr) || arr.length < 1) return false;
        const sample = arr[0];
        if (!sample || typeof sample !== "object") return false;
        const hasRole = "role" in sample || "sender" in sample;
        // If no role field → it's a list of chats, not messages
        if (!hasRole) return true;
        // If content is very short (just a title) → sidebar
        const content = sample.content || sample.text || sample.message || "";
        const contentStr = typeof content === "string" ? content : JSON.stringify(content);
        if (contentStr.length < 5 && arr.length > 5) return true;
        return false;
      }

      // Walk JSON tree, collect ALL message arrays, then pick the best one
      const found = [];
      function walk(obj, depth = 0, path = "") {
        if (!obj || typeof obj !== "object" || depth > 15) return;
        if (Array.isArray(obj)) {
          if (isMessageArray(obj) && !isSidebarList(obj)) {
            found.push({ arr: obj, depth, path, len: obj.length });
          }
          obj.forEach((item, i) => walk(item, depth + 1, path + `[${i}]`));
          return;
        }
        for (const key of Object.keys(obj)) {
          walk(obj[key], depth + 1, path + "." + key);
        }
      }
      walk(JSON.parse(JSON.stringify(nd)));

      if (!found.length) return null;

      // Pick the array with the most messages AND longest content (= active conversation)
      found.sort((a, b) => {
        const aLen = a.arr.reduce((s, m) => {
          const c = m.content || m.text || m.message || "";
          return s + (typeof c === "string" ? c.length : JSON.stringify(c).length);
        }, 0);
        const bLen = b.arr.reduce((s, m) => {
          const c = m.content || m.text || m.message || "";
          return s + (typeof c === "string" ? c.length : JSON.stringify(c).length);
        }, 0);
        return bLen - aLen; // most content first
      });

      const best = found[0].arr;

      return best.map(m => {
        const role = m.role || m.sender || m.author || "unknown";
        const raw = m.content || m.text || m.message || "";
        const text = typeof raw === "string" ? raw :
          Array.isArray(raw) ? raw.map(t =>
            typeof t === "string" ? t : (t.text || t.content || "")
          ).join("\n") :
          JSON.stringify(raw);
        return {
          role: role.toLowerCase().includes("user") || role.toLowerCase().includes("human") ? "Human" : aiName,
          text: text.trim()
        };
      }).filter(m => m.text.length > 0);

    } catch { return null; }
  }

  // ── Strategy 2: React fiber — walk from the MAIN content area only ─────────
  function tryReactFiber() {
    try {
      // Only look inside the main content, not the sidebar
      const mainArea = document.querySelector("main") ||
                       document.querySelector('[role="main"]') ||
                       document.querySelector('[class*="conversation"]') ||
                       document.querySelector('[class*="chat-content"]') ||
                       document.body;

      function getFiber(el) {
        const key = Object.keys(el).find(k =>
          k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")
        );
        return key ? el[key] : null;
      }

      function walkFiber(fiber, results = [], depth = 0) {
        if (!fiber || depth > 50) return results;
        if (fiber.memoizedProps) results.push(fiber.memoizedProps);
        if (fiber.child) walkFiber(fiber.child, results, depth + 1);
        if (fiber.sibling) walkFiber(fiber.sibling, results, depth + 1);
        return results;
      }

      const fiber = getFiber(mainArea);
      if (!fiber) return null;

      const allProps = walkFiber(fiber);
      const messages = [];

      for (const p of allProps) {
        const candidates = [p.message, p.turn, p.msg, p.chatMessage, p.item];
        for (const c of candidates) {
          if (!c || typeof c !== "object") continue;
          const role = c.role || c.sender || c.author;
          const raw = c.content || c.text || c.message;
          if (!role || !raw) continue;
          const text = typeof raw === "string" ? raw :
            Array.isArray(raw) ? raw.map(t => (typeof t === "string" ? t : t.text || "")).join("\n") : "";
          if (text.length > 2) {
            messages.push({
              role: role.toLowerCase().includes("user") ? "Human" : aiName,
              text: text.trim()
            });
          }
        }
      }

      return dedup(messages).length > 0 ? dedup(messages) : null;
    } catch { return null; }
  }

  // ── Strategy 3: Scroll container heuristic — EXCLUDE sidebar ──────────────
  function tryScrollContainer() {
    try {
      // Find all scrollable areas
      const scrollables = [];
      document.querySelectorAll("*").forEach(el => {
        const s = getComputedStyle(el);
        if (s.overflow === "auto" || s.overflow === "scroll" ||
            s.overflowY === "auto" || s.overflowY === "scroll") {
          const r = el.getBoundingClientRect();
          // Exclude narrow elements (sidebars are typically < 320px wide)
          if (r.width > 400 && r.height > 200) {
            scrollables.push({ el, area: r.width * r.height, width: r.width });
          }
        }
      });

      if (!scrollables.length) return null;

      // Pick the widest scrollable (main chat area, not sidebar)
      scrollables.sort((a, b) => b.width - a.width);
      const container = scrollables[0].el;

      // Get all text blocks inside it
      const blocks = Array.from(
        container.querySelectorAll("p, [class*='text'], [class*='content'], [class*='message'], li")
      ).filter(el => {
        // Skip if inside a nav/sidebar
        let p = el.parentElement;
        while (p) {
          const tag = p.tagName;
          const cls = (p.className || "").toLowerCase();
          if (tag === "NAV" || tag === "ASIDE" || cls.includes("sidebar") || cls.includes("nav")) return false;
          p = p.parentElement;
        }
        return true;
      });

      const seen = new Set();
      const messages = [];
      let i = 0;

      for (const el of blocks) {
        const text = getText(el);
        if (text.length < 20 || text.length > 15000) continue;
        if (el.querySelector("p")) continue; // skip containers
        if (seen.has(text)) continue;
        seen.add(text);
        messages.push({ role: i % 2 === 0 ? "Human" : aiName, text });
        i++;
      }

      return messages.length >= 2 ? messages : null;
    } catch { return null; }
  }

  // ── Strategy 4: Full page text of MAIN only ────────────────────────────────
  function tryMainText() {
    try {
      // Explicitly skip the sidebar — Claude's sidebar is typically a <nav> or aside
      const sidebar = document.querySelector("nav, aside, [class*='sidebar'], [class*='nav-']");
      if (sidebar) sidebar.style.visibility = "hidden"; // temporarily hide

      const main = document.querySelector("main") ||
                   document.querySelector('[role="main"]') ||
                   document.body;

      const rawText = (main.innerText || "").trim();
      if (sidebar) sidebar.style.visibility = ""; // restore

      if (rawText.length < 50) return null;

      const chunks = rawText.split(/\n{3,}/).map(c => c.trim()).filter(c => c.length > 15);
      if (chunks.length < 2) return null;

      return chunks.map((text, i) => ({
        role: i % 2 === 0 ? "Human" : aiName,
        text
      }));
    } catch { return null; }
  }

  // ── Run strategies ─────────────────────────────────────────────────────────
  let messages = null;
  let strategyUsed = "";

  const strategies = [
    { name: "NextData",       fn: tryNextData },
    { name: "ReactFiber",     fn: tryReactFiber },
    { name: "ScrollContainer",fn: tryScrollContainer },
    { name: "MainText",       fn: tryMainText },
  ];

  for (const s of strategies) {
    try {
      const r = s.fn();
      if (r && r.length >= 1) { messages = r; strategyUsed = s.name; break; }
    } catch { continue; }
  }

  return {
    platform,
    aiName,
    messages: (messages || []).slice(0, 150),
    strategyUsed,
    title: document.title,
    url: location.href,
    success: !!(messages && messages.length > 0)
  };
}
