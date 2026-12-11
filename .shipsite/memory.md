# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-11 · Maker chose build: `npm run build` (including the full prebuild chain) completes without error in the linked repo: prepare-media-assets.mjs no longer requires the absent 'typescri — why: Build run_b44dff8b-838 failed at prebuild: scripts/prepare-media-assets.mjs statically imports the 'typescript' package which is not installed in the linked repo, so `node scripts/prepare-media-assets.mjs` dies with ERR_MODULE_NOT_FOUND and (from run_b44dff8b-838)
- 2026-12-08 · mic-range-test's "mic-denied" acceptance case is a successful file-only upload task (same recording file and same successful-result expects as "mic-success"), not a mic-failure-state test: QA reworked it because a denied — why: A task named "mic-denied" with no input could never succeed; keeping the id preserves history while the case now exercises the shipped upload fallback end to end (lowest note, highest note, voice type). (from run_e9a3bceb-239)

## Open issues
- 2026-12-11 · Live Waffo store STO_0kXtULfz1yiqDR7QckwjYz (production, vocalrangetest.tools) has prodEnabled=false: checkout session creation is refused with "Store is not approved for production payments" until Waffo approves the sto (from run_d5a12ab5-268)
- 2026-12-10 · QA keeps finding: semantic:backend:visitor-link:/api/pay/checkout?plan=practice-pass:the link "Get 30-Day Practice Pass — $4.99 once" to /api/pay/checkout?plan=practice-pass on /pricing/ answers HTTP 401 application/json — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_770c6c0d-c8f-infra-qa)
- 2026-12-10 · QA keeps finding: site-outcome:payment-webhook: POST /api/pay/webhook answered 500 to a order.completed event with a wrong signature: that is the route failing, not a refusal (the provider would retry it). Check the sign — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_770c6c0d-c8f-infra-qa)
- 2026-12-10 · QA keeps finding: site-outcome:checkout-manage-missing: the site sells a subscription and its pricing page offers no way to manage or cancel it, on the page or in its menus (a control marked data-shipsite-billing-portal  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_770c6c0d-c8f-infra-qa)

## Lessons
- 2026-12-11 · The prebuild chain's scripts (e.g. scripts/prepare-media-assets.mjs) must not statically import npm packages that are not in the repo's dependencies (e.g. 'typescript'); one such import kills the whole prebuild chain wit — why: run_b44dff8b-838's build check failed solely on this: node scripts/prepare-media-assets.mjs aborted with ERR_MODULE_NOT_FOUND: Cannot find package 'typescript', so optimize-images/emit-static-assets and the real build never ran and nothing deployed. (from run_b44dff8b-838)
- 2026-12-11 · 本站 quiet-link 类次要按钮必须写 :hover/:focus-visible/:active 三态、输入框 rest 边线须 ≥3:1（#4A3C2F 在 #2A221B 上只有 1.6:1，要 #6B5844），且正文不允许细线分隔——QA 微观交互检查每次都会量。 — why: run 首页渲染 measured_broken 连续点名这三项；契约 visual_recipe 已写入修复值。 (from run_bada8e34-873-design)
- 2026-12-10 · The run runner cannot reach *.workers.dev (curl hangs/times out on every host); verify Worker route behavior with local `npx wrangler dev --local` + curl on 127.0.0.1, writing .dev.vars from $SHIPSITE_SECRET_* and deleti — why: run_770c6c0d-c8f repair: end-to-end HTTP verification of the payment routes was blocked all run by workers.dev egress, and the first local-dev verification script (background + pipe) never returned its result. (from run_21e066b3-86b)
- 2026-12-10 · check_design 的 prose 参数会连同契约一起替换整个文档——正文里绝不能带围栏 JSON，否则契约键全部丢失，需要用 changes 一次性补回 design_system、prompts、asset_plan、brand_assets、information_architecture、route_tasks、tool_specs 等全部字段。 — why: run 进行中：带部分 JSON 的 prose 触发 contract_violation（9 个契约键缺失），改用 changes 全量补回后才通过。 (from run_d9af4740-258-design)
- 2026-12-10 · On this workspace the todo tool wants plain newline-separated lines ("[x] text"), not a JSON array, and finish's todo parameter adds a new open item instead of closing the list — pass only summary+self_review on the fina — why: Two tool rounds in run_3e4e1a21-506 were lost to todo/finish format errors ("1 item open" on an already-done list) before plain newline lines worked. (from run_3e4e1a21-506)
- 2026-12-09 · 首页首屏渲染必须画出 mic 拒绝的 error 时刻（一条人话 + 旁边的手工输入兜底），且手机 ready 态隐藏空读数，否则主按钮被推到首屏下半区、控件缺 hover/pressed 态会被渲染测量点名。 — why: run 2 的首屏渲染实测：ready/listening/result 三时刻缺 error 时刻、手机首屏按钮位于 597px、14px 正文与 select 无 hover 均为必修项。 (from run_5db58fe1-15e-design)
- 2026-12-09 · 首页草稿渲染（run 2 渲染 1）实测四项必修：①Start/Stop 必须由 data-state 用 CSS 双标签切换，不能只靠 JS 点击（否则 listening 时刻按钮仍写 Start listening，违反 P9）；②键盘条端点键在空状态不预点亮，只在 listening/结果时刻点亮，否则读作"结果已在"；③EXAMPLE 示例卡放工具卡外部下方，不进结果区；④手机 390px 顺序 标题→lede→工具卡→照片， — why: 首屏渲染的 ready/listening 两时刻与手机 390 截图暴露：listening 时按钮与读数无变化、端点键预亮像预填结果、照片把工具推到手机首屏下半区。 (from run_b6841ec6-d74-design)
- 2026-12-08 · On this site, record_fix and recheck_item only accept A-item ids (A1–A30): owner-request items (O1) and non-A findings cannot be recorded through them — reproduce with your own Playwright/curl script against the dev Work — why: Two turns of this repair were spent on record_fix/recheck_item calls that errored on "O1"/"B1"/"B2"; the O1 mic-denied upload fallback and the production-only analytics gating were instead proven with .cache/check-o1.mjs and .cache/check-analytics.mjs on the d (from run_703ef808-4a2)
- 2026-12-08 · browse runs in the site owner's Cloudflare account and cannot open runner-local servers (http://localhost:<port> from run_command is unreachable from it); test local builds with Playwright scripts via run_command instead — why: Both cost real tool rounds this run: a dead-end browse attempt against localhost:4173, and the HomePage wrapper id that would have broken every #range-test probe query. (from run_a564452b-f31)
- 2026-12-08 · On this Next static export, canceled route prefetches fire requestfailed with net::ERR_ABORTED and Next's hydration replaceState fires a second same-URL framenavigated in Playwright — neither is a page reload and neither — why: Two turns were spent disproving exactly this false lead after QA's tool-sample driver reported ERR_ABORTED load failures; the real evidence was #range-test present and the chunk-reload session key never set. (from run_eb7ea678-d98)
- 2026-12-08 · 本站视觉体系已定稿：暖黑舞台底 #171210 + 象牙 #F3EAE0 + 黄铜 #E8A23C，签名母题为工具卡顶沿的 C2–C6 键盘条（检测中逐键点亮，结果点亮两端）；手机端顺序为标题→两行 lede→工具卡→照片，手动入口是工具卡内的安静链接。 — why: 首轮渲染实测手机端主按钮落到 972px（首屏 844px 之外）、控件缺态、结果无入场动效，修复已全部写回 design_system 与 visual_recipe.css，后续 build/QA 按契约测量，不要再按旧草图重画首页。 (from run_f5242d06-e46-design)
