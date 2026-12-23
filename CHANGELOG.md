# Changelog

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.16 — 2026-12-23

- Highlight matching text in output comparisons and select a change from either line-number column.
- Move between matches, groups and individual changes, then return to the previous position.

## 0.5.15 — 2026-12-18

- Validate a complete retry selection under the workspace lock. Use --if-attempt to reject stale retry requests.
- Reuse a line index for repeated jumps and offer the next change after an unchanged line.

## 0.5.14 — 2026-12-18

- Share a line-number index of all or matching changes without log contents or search terms.
- Jump to a change using the original line number in either version.

## 0.5.13 — 2026-12-18

- Limit changed-line searches to the previous or current output. Navigation and JSON export use the same matching rows.
- Improve result contrast and keep search controls within narrow windows.

## 0.5.12 — 2026-12-18

- Export all changes or only search matches as JSON, with original line numbers on both sides. Missing lines and empty strings stay distinct.
- Show your position in search results and verify the saved file on the packaged Windows and Linux consoles.

## 0.5.11 — 2026-12-17

- Verify both sides of a large paste and independent undo in the packaged console using the clipboard on hosted runners.
- Include changed-line search from the unpublished 0.5.10 candidate.

## 0.5.10 — 2026-12-17 (unpublished candidate)

- Search only changed log lines in either output, with literal text matching and wraparound navigation.
- Check the extracted Windows and Linux consoles in a real browser before publishing.

## 0.5.9 — 2026-12-17

- Realign long logs using ordered unique lines after large insertions and deletions.
- Navigate contiguous changes by block with F8 and Shift+F8 in both comparison views.

## 0.5.8 — 2026-12-17

- Align nearby lines across mixed insertions, removals and edits while preserving the original row numbers.
- Jump through differences with a slider and see counts for the three types of change.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts.

## 0.5.6 — 2026-12-17

- Compare two text outputs in the native console and the browser using the same local comparison.
- Highlight the changed part of each line and navigate differences with F7 and Shift+F7.

## 0.5.5 — 2026-12-17

- Search all verified file changes across pages and filter by change type in the local console.
- Export reconciled inventory changes as a spreadsheet with separate previous and current quantities.

## 0.5.4 — 2026-12-16

- Jump from an empty comparison to the first received quantity. Show the current list size and the distribution of shortages, surpluses and matches in both the installed and browser consoles.

## 0.5.3 — 2026-12-16

- Limit concurrent Console file reads before scheduling work. Retry a transient busy response once for eligible reads.
- Page large quantity lists and jump from differences to the matching input. Keep the full list in calculations and exports.

- Preview quantity lists imported from CSV, correct invalid rows before replacing a draft, and include the source row numbers when exporting differences.

- Shorten the quantity page: remove the first-use guide and repeated hints, and rename the export and save buttons.
- Add a dark appearance to the online quantity page: it follows the system setting, and a button in the header switches it. The installed Console keeps its light appearance.
- Calculate with Ctrl/⌘ + Enter on the quantity page, and save a record when the page is served from a host without HTTPS.
- Run the quantity checks in CI, with seeded property checks for totals, row order and input limits.
- Keep an item's rows as entered in the item editor when together they exceed 1,000,000,000, so the list can still be calculated after an edit.

## 0.5.2 — 2026-11-19

- Use directory-entry type metadata while preserving link, identifier and bounded snapshot checks in Console inventories and export.
- Record the named static-analysis trust-boundary review without relaxing execution or path policy.
- Rebuild CLI, Console and Apple Silicon application from the same new source identity; retain every prior release and download URL.

## 0.5.1 — 2026-11-16

- Validate the localized Console title, API/UI identity and built asset paths in installed smoke checks.
- Run the actual API/UI smoke in source CI, preserving the failed v0.5.0 tag rather than republishing it.


## 0.5.0 — 2026-11-16

- Ship current capture, starter, batch and saved-Receipt workflows in one immutable release.
- Bound Receipt rendering and JSON projection; stream normalized Capture identity and admit event scans through the bounded inspection pool.
- Include stopped-workspace recovery tools, a portable Apple Silicon application, exact build identities and installed-package checks.


## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. source - 2026-11-02

- Share file, total-byte, entry and depth ceilings across Replay artifact I/O,
  Verify hashes and delivery assembly. Bound referenced-script copies and output
  enumeration before publication, while retaining no-link and changing-file checks.
- Bound Workflow steps, arguments and output declarations. Capacity diagnostics
  omit the invalid command arguments instead of formatting the complete payload.
- Validate resource limits consistently before execution, input hashing and new
  run-context creation; reject zero/oversized stream limits and timeouts that
  cannot be represented by the recorded millisecond contract.
- Validate stored Replay summaries and the explicit legacy aggregate shape;
  return their actual schema identity. Bound Console package/documents and use
  paginated lists plus lazy, visibly limited JSON previews without changing files.

- Restore the previous CLI, API and UI together when installation fails. Preserve
  recovery backups and the lock when restoration cannot finish; add Unix and
  PowerShell synthetic failure fixtures without changing release assets.

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. - 2026-10-22

- Use Console-compatible starter storage, including the real Receipt and run-condition index; keep delivery artifacts directly discoverable.

- Ignore watched-root metadata notifications while preserving child-file effects; make declared local executables available as one read-only file in Linux replay.

- Add editable inventory and quantity reconciliation starters with explicit local execution, real Capture/Compile/Verify and Receipt-bound export. Keep Console read-only.
- Declare captured regular output files in compiled workflows, manifests and exact write scopes; do not grant writes to other observed paths.
- Bound compilation to 16 MiB and 100,000 events, publish without replacement, and identify failed events without echoing payload values.

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. - 2026-10-21

- Record optional run-condition sidecars from the existing bounded input digest,
  binding receipt bytes, package, executor/platform and configured limits.
- Review and compare saved conditions in Console; old and invalid metadata stay
  distinct. Preserve Receipt v1 and existing delivery layouts and output review.
- Refuse existing receipt/context destinations before execution, preserving
  successful evidence and avoiding a repeat run for a known output conflict.

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. source - 2026-10-21

- Let keyboard users focus and horizontally scroll the Receipt step table on
  narrow screens, with an accessible name from its existing heading.
- Open real Capture timelines when their recorded identity differs from the
  saved directory name. API links use the storage ID and retain `recorded_id`;
  saved Tape manifests and events are unchanged.
- Apply the existing 64 KiB manifest guard to timeline listings and explain
  when the operating system refuses to execute the Console API file.
- Ask for a saved Skill or Receipt instead of requesting the `demo` and
  `run-a` example IDs from navigation. Keep the selected Skill in review URLs.
- Correct missing packages in place, reject path input before requesting files,
  and cancel obsolete reviews. Opening evidence does not execute a Skill.

## [0.3.1] - 2026-10-19

- Replace the Receipt slogan and oversized metric cards with a recorded-result summary, compact run details and a next review action.
- Jump directly to failed checks or execution results with keyboard focus; reset filters when opening another saved run.
- Distinguish completed runs without explicit assertions. Original Receipts, policy decisions and output fingerprints stay unchanged.

## [0.3.0] - 2026-10-19

- Package exact output digest requirements and the saved-Receipt review workbench
  for native installation, including failure filtering and recoverable errors.
- Keep all four native targets, checksums, archive/SBOM provenance, and the
  existing staged installers. Previous releases and assets remain unchanged.

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. source - 2026-10-19

- Open actual saved Receipts from the Console by filename, recover from a
  missing or unsupported document, and filter assertions needing attention.
- Read the v1 `kind` field emitted by Verify instead of the incorrect `type`
  field used by the old UI fixture; show explicit pass/fail labels and counts.
- Reject unsupported Receipt shapes before rendering, bound each displayed
  collection to 1,000 entries, and retain read-only local behavior. Existing
  v0.2.3 release assets are unchanged.

## Unreleased

## 0.5.17 — 2026-12-23

- Start a log comparison or a quantity check from an empty timeline. Use Command or Control + K to find a tool and keep unsaved edits when cancelling navigation.
- Open, drop or swap logs in the comparison view and recount inventory without exposing expected quantities.
- Remember window size and zoom on macOS and restore focus when the workspace opens.

## 0.5.7 — 2026-12-17

- Review a bounded window of aligned output lines, switch between inline and split views, and isolate changed rows.
- Search the console navigation without leaving the current task or losing drafts. source - 2026-10-18

- Add repeatable `verify --expect-sha256 PATH=SHA256` requirements, using the
  existing FileHash assertion and Receipt contract. Validate unsafe paths,
  malformed digests and contradictory requirements before loading or executing
  the Skill; failed checks do not publish a delivery.
- Bound shared output hashing to 16 MiB per file and 64 MiB per verification,
  stream the bytes and reject detected replacement or changes during reading.
- Preserve v0.2.3 release assets. These capabilities require the current source.

## [0.2.3] - 2026-10-16

- Publish required-output checks, the saved-delivery workbench and comparison,
  literal Capture arguments, orderly Unix cancellation and bounded stable exports.
- Release run `38862770537` passed all four platform builds, provenance/SBOM
  generation and the public Windows installer smoke check.
- All eight downloaded archive/SBOM checksums matched. An isolated Apple Silicon
  installation passed required-file success/failure, unsafe-path rejection and
  packaged Console API/UI checks. A missing required file returned exit3 and
  did not publish a delivery directory.
- Update installation commands to v0.2.3 and its immutable installer source.
  Preserve previous tags, assets and dated source-candidate evidence below.

## Source quality — 2026-10-15

- Preserve literal command arguments through repeatable Capture `--arg` options.
- Connect Unix Replay/Verify interrupts to runner cancellation, retain cancelled
  results/Receipts with exit 5, and clean temporary execution state before exit.
- Expose caller-owned verification cancellation without changing `verify_run`.
  Cancelled runs leave output assertions unevaluated and deliveries unpublished.
- Align current installation commands with published v0.2.1; preserve historical
  demo evidence and source 0.2.3 without publishing a new release.

## Source maintenance — 2026-10-13

- Stream and validate bounded Tape event reads while retaining only the
  requested Console page, including errors outside that page.
- Bound Capture event counts and retained metadata, cancel on exhaustion, and
  move event payloads into the merge without cloning the filesystem collection.
- Finish Capture in staging before no-replace publication; failed finalization
  and destination conflicts preserve existing results.
- Preserve source 0.2.3 and existing public release assets.

## Source continuation — 2026-10-12

- Compare preserved baseline and replacement deliveries in the Console using
  actual read-only inspections and observed path, size and SHA-256 differences.
- Require complete successful evidence; reject failed, truncated, duplicate or
  malformed file summaries instead of declaring omitted files unchanged.
- Bound each input to100 files and the displayed changes to100 rows; discard
  results and cancel requests on selection, queue refresh or navigation.
- Keep source0.2.3 and public0.2.1 separate; no release or business approval.

## [0.2.3 source candidate] - 2026-10-10

- Add a visible saved-delivery Console workbench backed by actual CLI bundle
  discovery, selectable bounded pages, manual file rechecks and actionable
  integrity findings. Preserve existing Timeline/compile/Receipt views.
- Separate reported execution, physical file matching and unrun independent
  business checks. No demo IDs, Receipt copying, commands or payload contents
  are required or introduced in the delivery path.
- Add native no-follow metadata/file reads and stable hashes, exact file sets,
  capacity bounds, two concurrent blocking checks and cancelled-request cleanup.
  Reject non-loopback service binding. Native inspection currently requires POSIX;
  Windows existing read-only views and fail-closed Replay/Verify remain intact.
- Show the current Console source version from package metadata. This update is
  source-only; the public0.2.1 binaries and historical assets remain unchanged.
- Restrict detail selection to the same bounded discovered catalog as the queue.
  Enumerate layout and artifact directories through anchored handles, retain
  directory identity and keep inspection capacity occupied until cancelled work
  actually finishes.

## Source catalog continuation — 2026-10-10

- Add a locked, restricted multi-organization delivery example using native Bash
  and Perl. Combined1MiB/1,000-row input limits, ASCII identities, safe integers,
  nested tuple grouping and exclusive outputs keep the demo bounded.
- Preserve expectations and actual allocations for independent SkillSync0.1.6
  composite checks. Both correct and balanced-wrong inputs execute successfully;
  the consumer separates runtime success from requirement failures.
- Add positive, invalid-input, capacity, fixed-diagnostic and no-overwrite checks.
  Source binary0.2.2 and public0.2.1 assets remain unchanged; no release is claimed.

All notable changes to SkillTape are documented here.

## [0.2.2 source candidate] - 2026-10-09

- Bound selected export traversal/copy and package metadata reads; hash the
  completed staging files and reject detected source changes before publication.
- Share native no-replace publication across export targets. Windows directory
  publication gains a native filesystem implementation; Replay/Verify stay closed.
- Add optional `export --receipt` association with bounded, unambiguous successful
  metadata and the actual exported package digest. This is not authenticated
  execution evidence, and normal lint-only export remains available.
- Add regression coverage, source examples and a full expansion roadmap.
  Existing published v0.2.1 and all earlier successful assets remain unchanged.

## [0.2.1] - 2026-10-09

### Fixed

- Align the Windows fail-closed executor with the async command type used by
  the runner. Its existing denial test now compiles on every test host and
  asserts the exact caller type; Windows Replay/Verify still remain unavailable.
- Check production Windows binaries in ordinary CI before creating a release.
- Harden the full-SHA-pinned Rust action's toolchain/target/component inputs.

Public release run `37893425823` succeeded for all four platform builds,
provenance/SBOM/checksums and the published Windows installer. The immutable
v0.2.0 tag below remains the earlier failed Windows publication record.

## [0.2.0] - 2026-10-09

The source tag's Linux and both Mac builds passed. Its Windows build failed
with an async command type mismatch; publication and the published installer
check were skipped. No public v0.2.0 release is claimed.

### Added

- Source release candidate 0.2.0 includes the verified delivery and bounded input
  features below; public publication is verified by the new immutable tag workflow.
- Refresh locked Rust and Console dependencies and pinned workflow actions after
  compatibility and existing Console/sandbox checks.
- Lock Rustls to 0.23.45 and source-map-js to 1.2.2, the repaired versions for
  the existing GitHub dependency advisories; dependency alerts are checked
  again after the verified main update.
- Source Verify can publish a new `--delivery-dir` containing actual artifacts,
  the unchanged v1 Receipt and a checksummed manifest. Completed files survive
  assembly/publication failure in private staging. An order-summary example runs
  a local system script and is independently checked by a SkillSync contract.
- A synthetic incident-review material package with explicit file permissions,
  input-integrity assertions, and generic/Claude Code/Codex/Cursor exports.
  Local checks cover changed or missing material and an undeclared write. The
  example prepares review evidence; it does not analyze incidents or recover services.

### Fixed

- Noninteractive PTY readers no longer wait on an unrelated global stderr lock;
  output limits and truncation evidence remain unchanged.
- Each bounded input open now checks canonical containment in its selected
  inventory root; snapshots reuse the metadata obtained during root validation.
- Replay staging and Verify hashing enforce the same bounded input inventories
  and length-limited reads. Detected file growth, truncation, entry changes, and
  unsafe leaf replacements fail closed; stable inputs retain their existing digest.
- Output-directory publication now uses exclusive native rename on Linux/macOS,
  closing an empty-destination race; overlap checks resolve existing ancestors.
- Console timeline navigation now exposes all Tape and event pages, preserves
  page positions in the URL, and retains only the current page in memory.
- Captures with a zero completion timestamp now display Finished.

## [0.1.0] - 2026-08-07

The implementation and release workflow are merged on `main` at commit
`beb0bba1870e20e03e5bc80a2d9234c04fc1c6f6`. Final release run `31167200699`
passed all four target builds, release publication, and the Windows
PowerShell installer smoke test. The published assets are available from the
[SkillTape v0.1.0 GitHub Release](https://github.com/Chumaniac/skilltape/releases/tag/v0.1.0).

### Added

- Local-first Capture → Tape → Compile → Lint → Replay/Verify → Receipt → Export flow.
- Redacted PTY capture with interactive stdin forwarding and unique Tape IDs.
- Deterministic generic and Claude Code exporters with plugin contract validation.
- Read-only local Console API, React UI, CLI supervisor, and packaged Console assets.
- Locked Rust/npm dependencies, Linux/macOS CI gates, release archive packaging,
  checksum verification, and Unix/Windows installers.

### Security and compatibility

- Replay/Verify require bubblewrap on Linux or sandbox-exec on macOS.
- Windows supports Capture, Compile, Lint, and Export; Replay/Verify fail closed
  until an equivalent sandbox is implemented.
- Capture and Console reject unsafe path/symlink boundaries and persist redacted
  or digest-only evidence.
