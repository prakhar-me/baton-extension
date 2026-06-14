# Baton 🏃

> Pass your AI conversation to any model in one click. No context lost.

Hit Claude's token limit mid-conversation? Baton extracts your full conversation and copies it to your clipboard — ready to paste into ChatGPT, Gemini, or any other AI and continue right where you left off.

## Features

- One click to extract full conversation
- Works on Claude, ChatGPT, and Gemini
- No API key required
- No backend, no login, no setup
- Copies a clean, ready-to-paste context block

## Install

1. Download or clone this repo
2. Go to `chrome://extensions`
3. Enable **Developer mode**
4. Click **Load unpacked** → select this folder

## How it works

Baton reads conversation data directly from the page using React's internal fiber tree and Next.js page data — no fragile CSS selectors.

## Stack

- Chrome Extension Manifest V3
- Vanilla JS, HTML, CSS
- No dependencies, no build step

## License

MIT
