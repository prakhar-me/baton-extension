"use strict";

const $ = id => document.getElementById(id);

function showScreen(name) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  $("screen-" + name).classList.add("active");
}
function showError(msg) {
  $("error-text").textContent = msg;
  $("error-box").classList.remove("hidden");
}
function hideError() { $("error-box").classList.add("hidden"); }

async function getCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function detectPlatform(url = "") {
  if (url.includes("claude.ai")) return "claude";
  if (url.includes("chatgpt.com") || url.includes("chat.openai.com")) return "chatgpt";
  if (url.includes("gemini.google.com")) return "gemini";
  return null;
}

const PLATFORM_NAMES = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini" };

// Inject extractor.js file into the tab, then call the function
async function runExtractor(tabId) {
  // Step 1: inject the extractor script file
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["src/content/extractor.js"]
  });

  // Step 2: call the function (it's now defined in the page context)
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      try { return EXTRACT_FROM_REACT(); }
      catch(e) { return { success: false, error: e.message, messages: [] }; }
    }
  });

  return result?.result;
}

function formatContext(data) {
  const pName = PLATFORM_NAMES[data.platform] || data.platform;
  const lines = [];
  lines.push(`I was working in ${pName} and hit the usage limit. Here is my full conversation. Please read it carefully and continue helping me from where we left off.`);
  lines.push("");
  lines.push("━".repeat(50));
  lines.push(`FULL CONVERSATION — ${pName.toUpperCase()}`);
  lines.push(`${data.messages.length} messages  ·  ${new Date().toLocaleString()}`);
  lines.push("━".repeat(50));
  lines.push("");
  for (const msg of data.messages) {
    lines.push(`[${msg.role.toUpperCase()}]`);
    lines.push(msg.text);
    lines.push("");
  }
  lines.push("━".repeat(50));
  lines.push("End of conversation. Continue from here.");
  return lines.join("\n");
}

function renderPreview(data) {
  const list = $("preview-list");
  list.innerHTML = "";
  for (const msg of data.messages.slice(-8)) {
    const div = document.createElement("div");
    div.className = "msg-bubble " + (msg.role === "Human" ? "human" : "ai");
    const role = document.createElement("span");
    role.className = "msg-role";
    role.textContent = msg.role;
    const text = document.createElement("span");
    text.className = "msg-text";
    text.textContent = msg.text.length > 180 ? msg.text.slice(0, 180) + "…" : msg.text;
    div.appendChild(role);
    div.appendChild(text);
    list.appendChild(div);
  }
  $("result-platform").textContent = PLATFORM_NAMES[data.platform] || data.platform;
  $("result-count").textContent = data.messages.length + " messages";
  list.scrollTop = list.scrollHeight;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
}

async function init() {
  const tab = await getCurrentTab();
  const p = detectPlatform(tab?.url || "");
  if (!p) {
    $("platform-label").textContent = "Not an AI page";
    $("platform-pill").classList.add("dead");
    showError("Open a Claude, ChatGPT, or Gemini conversation first.");
    return;
  }
  $("platform-label").textContent = PLATFORM_NAMES[p];
  $("platform-pill").classList.add("live");
  $("btn-extract").disabled = false;

  try {
    const data = await runExtractor(tab.id);
    $("msg-count").textContent = data?.messages?.length > 0 ? data.messages.length : "?";
  } catch {
    $("msg-count").textContent = "?";
  }
}

$("btn-extract").addEventListener("click", async () => {
  hideError();
  $("btn-label").classList.add("hidden");
  $("btn-spinner").classList.remove("hidden");
  $("btn-extract").disabled = true;

  try {
    const tab = await getCurrentTab();
    const data = await runExtractor(tab.id);

    if (!data?.messages?.length) {
      throw new Error("Could not read this conversation. Please try the workaround below.");
    }

    renderPreview(data);
    $("btn-copy").dataset.context = formatContext(data);
    showScreen("result");
  } catch (err) {
    showError(err.message);
  } finally {
    $("btn-label").classList.remove("hidden");
    $("btn-spinner").classList.add("hidden");
    $("btn-extract").disabled = false;
  }
});

$("btn-copy").addEventListener("click", async () => {
  const text = $("btn-copy").dataset.context;
  if (!text) return;
  await copyText(text);
  const btn = $("btn-copy");
  btn.classList.add("done");
  $("copy-label-text").textContent = "✓  Copied! Paste into any AI.";
  setTimeout(() => {
    btn.classList.remove("done");
    $("copy-label-text").textContent = "Copy Context";
  }, 3000);
});

$("btn-back").addEventListener("click", () => { hideError(); showScreen("home"); });

init();
