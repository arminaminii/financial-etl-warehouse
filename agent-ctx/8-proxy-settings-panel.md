---
Task ID: 8
Agent: Main Agent
Task: Add Proxy Settings panel to CrawlerPage

Work Log:
- Discovered file already had partial proxy changes from a previous session (imports, state, useEffect, proxy functions, header buttons, footer text)
- Added `Code` icon to lucide-react imports
- Added `CLOUDFLARE_WORKER_CODE` constant with the full Worker template
- Added proxy suggestion box in error section ("برای استقلال کامل، یک پروکسی رایگان Cloudflare Worker تنظیم کنید" + Settings button) - only shows when proxy not configured
- Added full Proxy Settings Modal with:
  - Dark overlay backdrop with blur
  - Centered card with dark theme matching existing design
  - Header: Wrench icon + "تنظیمات پروکسی مستقل" title + Persian description
  - Close button (X icon)
  - Proxy URL input (LTR, placeholder: https://your-worker.workers.dev)
  - Label input (RTL, optional)
  - Test Connection button → POSTs to /api/proxy/test with latency display
  - Save button → POSTs to /api/proxy
  - Remove Proxy button → DELETEs /api/proxy (only when configured)
  - Animated test result (green/red with CheckCircle2/XCircle icons)
  - Cloudflare Worker code section with Code icon, copy button, styled pre/code block
- Footer text: "Codal Crawler — Independent Web Scraper"
- All styling uses existing CSS variable system (var(--bg-card), var(--border-fin), var(--c-green), etc.)
- RTL direction for Persian text, responsive design
- ESLint: 0 errors (1 pre-existing warning about fonts)
- Page compiles successfully (200 in dev.log)
- Note: /api/proxy and /api/proxy/test return 500 — backend routes not yet created (out of scope)

Stage Summary:
- CrawlerPage.tsx fully updated with Proxy Settings panel
- All 9 task requirements implemented
- Modal appears when Settings button clicked, with full proxy configuration UI
- Error state shows proxy suggestion when no proxy configured
- Proxy status indicator in header (green dot + "Proxy" / yellow dot + "No Proxy")