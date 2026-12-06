# AGENTS.md — Dalilna Repository Rules

These instructions are mandatory for every human or automated contributor working in this repository.

## 1. Project identity and scope

- Application name: **دليلنا — دليل اليمن**.
- Android application ID: `ye.dalilna.app`.
- Canonical repository: `https://github.com/baraagpt6-droid/dalilna`.
- Primary branch: `main`.
- Official support and tester email: `dalilnasupport@gmail.com`.
- Approved production backend for this project: Render service `dalilna-live`, at `https://dalilna-live.onrender.com`.
- Approved web/PWA deployment: GitHub Pages at `https://baraagpt6-droid.github.io/dalilna/`.

Work in this repository is exclusively for Dalilna. Do not open, inspect, search, mention as a work target, connect to, modify, deploy, or share data with any other application, repository, service, store listing, or email account. In particular, **دليل حبيش الذكي** (`com.hubaish.guide`) and **سوق حبيش** are explicitly out of scope and must never be accessed or modified.

Before every GitHub, hosting, email, or other API operation, verify that its target is this exact repository, application ID, approved backend service, or official Dalilna email account. If the returned resource does not match the expected identity, stop without making further calls or changes. Never reuse credentials, secrets, configuration, data, or deployment targets from another project.

## 2. Google Play release protection — strict

The protected release baseline is **3.1.0 / versionCode 4129901**, in **Closed Testing**. The project owner's test requirement is a 14-day closed test with at least 12 active testers.

Until the project owner gives explicit written authorization after the testing period is complete:

- Do not access or operate Google Play Console.
- Do not edit, add, remove, or regenerate anything under `android/`.
- Do not modify `build.gradle`, Gradle configuration, signing configuration, application ID, or `versionCode`.
- Do not build, sign, upload, promote, replace, or release an AAB or APK through Play Console.
- Do not create release drafts, alter tracks, change tester lists, or touch Production.
- Do not take an action that could reset, interrupt, or otherwise affect the closed-testing period.

Treat the protected version and testing configuration as read-only. A request for ordinary website or backend work is not authorization to change Android or Play assets. If a requested change would require a protected operation, stop and explain the blocker instead of proceeding.

## 3. Web and backend deployment boundaries

- Publish web/PWA changes through the Dalilna GitHub Pages deployment from `main` only.
- Whenever a change affects cached UI assets, the app shell, or cacheable resources, update `CACHE_NAME` in the root `sw.js` to a new, unique cache version. Keep the cache name and asset references consistent.
- Check the resulting Pages deployment and the public URL after a merge. Do not claim a deployment is live until it has been verified.
- The only approved Render backend target is `dalilna-live` at `https://dalilna-live.onrender.com`. Verify the service identity before any operation.
- Respect the service's configured automatic deployment. Do not trigger duplicate or unnecessary deployments.
- Do not change hosting, domains, DNS, environment variables, databases, or service configuration unless the requested task explicitly requires it and the project owner authorizes it.

## 4. Engineering and UX standards

All user-facing work must follow these standards:

- Mobile-first implementation and responsive layouts.
- Full Arabic RTL support, including direction, alignment, navigation, forms, mixed Arabic/Latin text, and mirrored layout behavior where appropriate.
- Preserve the established Dalilna identity and existing working behavior. Avoid unrelated redesigns or broad refactors.
- Use accessible contrast, clear typography, and consistent interaction patterns.
- Provide deliberate loading, empty, success, validation, offline, and error states where applicable.
- Use clean, maintainable SVG icons where icons are needed; do not expose raw technical errors to users.
- Keep user data private. Validate and normalize untrusted input, enforce authorization on protected operations, and avoid exposing secrets or personal data.

## 5. Security and quality checks

Before proposing or merging a change:

- Review the changed code and its impact on existing features.
- Check dependencies and lockfile changes for necessity, known vulnerabilities, and unexpected version drift.
- Review API authentication, authorization, input validation, output handling, and error responses when relevant.
- Run the relevant tests, linting, static analysis, and build checks available for the affected web/backend code.
- Do not claim tests passed unless they were actually run and their results were observed.
- Never commit API keys, passwords, signing keys, tokens, private certificates, database credentials, or production secrets. Use the project's existing secret-management mechanism.

## 6. Git workflow

For normal feature and maintenance work:

1. Confirm the repository and current `main` head.
2. Create a focused feature branch.
3. Make the smallest safe change.
4. Run relevant checks and review the diff.
5. Open a Pull Request against `main`.
6. Merge only after checks and review are satisfactory.
7. Verify the resulting `main` head and the intended Pages deployment.

A direct push to `main` is allowed only when the project owner explicitly requests that exact operation. An instruction to edit files does not by itself authorize bypassing the normal branch/PR workflow.

## 7. Delivery requirements

- Identify every changed file and its exact repository path.
- Supply complete code when code is requested; do not replace omitted sections with ellipses or placeholders.
- Summarize checks with their actual outcomes and identify anything not verified.
- State the commit/PR and deployment result accurately.
- Keep all work within the Dalilna project boundary defined in this document.


## 8. Local Windows workspace — Dalilna only

The owner-designated Windows computer is BARAA, user BARAA\baraa. The exclusive local Dalilna checkout is:

- Repository folder: C:\Dalilna_Project\dalilna.
- Local-only secrets/data vault: C:\Dalilna_Project\_Keys_Vault\. Keep secrets out of Git and outside the source tree. Do not copy credentials or data from another project into this vault.
- Sync utility: C:\Dalilna_Project\dalilna\scripts\auto_sync.ps1.
- Silent launcher and log: %LOCALAPPDATA%\DalilnaApp\run_sync.vbs and %LOCALAPPDATA%\DalilnaApp\auto-sync.log.
- Scheduled task: Dalilna_AutoSync, running as the signed-in standard user with least privilege and permitted to run on battery.
- Startup shortcut: a Dalilna-only shortcut in the current user's Startup folder.
- Desktop shortcuts: **مجلد مشروع تطبيق دليلنا** and **تحديث مجلد دليلنا الآن**.

Never inspect, read, copy, change, or delete C:\Projects\hubaish-smart-guide, C:\Projects\_Keys_Vault\GooglePlay, or another project's paths. The existence of another project's files on the same computer does not grant access.

The sync script must verify the exact repository root, remote URL, and main branch. It must inspect git status --porcelain --untracked-files=all before fetching or pulling. If the worktree contains any unignored local changes or untracked files, it must stop without fetching or pulling. Only a clean checkout may run git fetch origin main followed by git pull --ff-only origin main. Never stash, reset, checkout over, clean, or discard local work automatically.

Keep local-only generated items excluded only in this checkout's .git/info/exclude; do not modify the shared .gitignore just to hide local files. Never use a blanket rule that hides all untracked files. Do not auto-merge remote branches; synchronize main only.

The Android project under android/ is protected and read-only during the current Closed Testing period. Local inspection is permitted, but builds, signing, version changes, artifact generation for release, and uploads remain prohibited without the owner's explicit written authorization.
