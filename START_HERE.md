# Start here
Extract this package directly into D:\avitplanner (not a nested folder). Preserve existing files if any. Open that directory in Codex. Start with GPT-6.2 Medium if available. Paste:

> Read AGENTS.md and every referenced specification. Inspect the workspace and complete Phase 0 only. Preserve all requirements in a traceable register; assess rendering, geometry, persistence, security, missing reference inputs and Phase 1 acceptance tests. Report findings and wait for my approval before building. Do not create production resources, push or deploy.

The repository is the shared memory, not the chat. In later sessions ask Codex to read AGENTS.md, PROJECT_STATUS.md, development/HANDOFF.md, current phase and relevant tests; inspect Git status; implement only the authorized milestone and update documentation. GitHub stores code and docs; Supabase stores application data and drawing history; Vercel hosts the web app. User will create accounts/resources as needed; never share secret keys in chat. Original chat is not automatically linked to Codex. This package consolidates requirements, not a verbatim transcript.
