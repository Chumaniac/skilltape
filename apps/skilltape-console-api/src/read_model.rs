use std::collections::BTreeSet;
use std::fs;
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use skilltape_core::{DiagnosticLevel, LoadedSkillPackage, SkillPackage};
use skilltape_tape::{TapeEvent, TapeStore, TapeStoreError};
use thiserror::Error;

#[path = "verify_attempts.rs"]
mod verify_attempts;
pub use verify_attempts::VerifyAttemptView;

#[path = "receipt_index.rs"]
mod receipt_index;
use receipt_index::ReceiptIndex;

pub const CONSOLE_SCHEMA_V1: &str = "skilltape.dev/console/v1";
pub const WORKSPACE_ID: &str = "default";

const STORAGE_DIR: &str = ".skilltape";
const DEFAULT_PAGE_SIZE: usize = 50;
const MAX_PAGE_SIZE: usize = 100;
const MAX_EVENT_BYTES: u64 = 16 * 1024 * 1024;
const MAX_TAPE_EVENTS: u64 = 100_000;
const MAX_TAPE_MANIFEST_BYTES: u64 = 64 * 1024;
// Match the existing Receipt-context budget; larger saved documents need a
// paginated format before Console can safely inspect them.
const MAX_STORED_DOCUMENT_BYTES: u64 = 8 * 1024 * 1024;
const MAX_CONSOLE_VALUE_NODES: usize = 100_000;
const MAX_CONSOLE_TEXT_BYTES: usize = 64 * 1024;
const MAX_SKILL_DISCOVERY: usize = 1000;
const REQUIRED_PACKAGE_FILES: [&str; 6] = [
    "skilltape.yaml",
    "workflow.yaml",
    "permissions.json",
    "skilltape.lock",
    "SKILL.md",
    "README.md",
];

#[derive(Clone, Debug)]
pub struct ConsoleReadModel {
    root: PathBuf,
    receipt_index: Arc<Mutex<Option<ReceiptIndex>>>,
}

#[derive(Debug, Error)]
pub enum ReadModelError {
    #[error("workspace root is invalid")]
    InvalidRoot,
    #[error("requested identifier is unsafe")]
    UnsafeId,
    #[error("requested path is unsafe")]
    UnsafePath,
    #[error("resource was not found")]
    NotFound,
    #[error("stored document is invalid")]
    InvalidDocument,
    #[error("delivery inspection is unavailable on this platform")]
    UnsupportedPlatform,
    #[error("package discovery capacity exceeded")]
    DiscoveryCapacity,
    #[error("single verification attempt discovery capacity exceeded")]
    AttemptCapacity,
    #[error("stored resource could not be read")]
    Io(#[from] io::Error),
}

#[derive(Clone, Debug, Serialize)]
pub struct Collection<T> {
    pub schema: &'static str,
    pub items: Vec<T>,
    pub offset: usize,
    pub limit: usize,
    pub total: usize,
    pub next_offset: Option<usize>,
}

#[derive(Clone, Debug, Serialize)]
pub struct WorkspaceSummary {
    pub id: &'static str,
    pub name: String,
    pub tape_count: usize,
    pub skill_count: usize,
    pub run_count: usize,
    pub receipt_count: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct TapeSummary {
    // Address the stored directory without rewriting the Tape's recorded identity.
    pub id: String,
    pub recorded_id: String,
    pub schema: String,
    pub started_at_ms: u64,
    pub finished_at_ms: Option<u64>,
    pub platform: String,
    pub workspace_root: String,
    pub event_count: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct TapeEvents {
    pub schema: &'static str,
    pub tape_id: String,
    pub events: Vec<TapeEvent>,
    pub offset: usize,
    pub limit: usize,
    pub total: usize,
    pub next_offset: Option<usize>,
}

#[derive(Clone, Debug, Serialize)]
pub struct FileSummary {
    pub path: String,
    pub bytes: usize,
    pub sha256: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct DiagnosticSummary {
    pub code: String,
    pub level: &'static str,
    pub file: String,
    pub path: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct LintSummary {
    pub files_checked: usize,
    pub errors: Vec<DiagnosticSummary>,
    pub warnings: Vec<DiagnosticSummary>,
}

#[derive(Clone, Debug, Serialize)]
pub struct SkillDiff {
    pub schema: &'static str,
    pub id: String,
    pub package_path: String,
    pub manifest: Value,
    pub workflow: Value,
    pub permissions: Value,
    pub lockfile: Value,
    pub files: Vec<FileSummary>,
    pub lint: LintSummary,
    pub policy_plan: Option<skilltape_verify::PolicyPlan>,
    pub compile_source: Option<CompileSource>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CompileSource {
    pub format: String,
    pub manifest_sha256: String,
    pub events_sha256: String,
    pub event_count: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct TapePackage {
    pub id: String,
    pub matches_tape: bool,
    pub source_state: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct TapePackages {
    pub tape_id: String,
    #[serde(flatten)]
    pub packages: Collection<TapePackage>,
}

/// Request-scoped evidence snapshot shared by readers that overlap its preparation.
#[derive(Debug)]
pub(crate) struct TapePackageSnapshot {
    tape_id: String,
    manifest_hash: String,
    events_hash: String,
    finished: bool,
    event_count: u64,
    ids: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ReceiptSummary {
    pub id: String,
    pub metadata_state: &'static str,
    pub status: Option<String>,
    pub skill_hash: Option<String>,
    pub run_id: Option<String>,
    pub bytes: Option<usize>,
    pub modified_at_ms: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct StoredDocument {
    pub schema: &'static str,
    pub id: String,
    pub document: Value,
}

#[derive(Clone, Debug)]
pub struct StoredRunEvent {
    pub sequence: u64,
    pub document: Value,
}

impl ConsoleReadModel {
    pub fn new(root: impl AsRef<Path>) -> Result<Self, ReadModelError> {
        let root = root.as_ref();
        let metadata = fs::symlink_metadata(root).map_err(|_| ReadModelError::InvalidRoot)?;
        if metadata.file_type().is_symlink() || !metadata.is_dir() {
            return Err(ReadModelError::InvalidRoot);
        }
        let root = root
            .canonicalize()
            .map_err(|_| ReadModelError::InvalidRoot)?;
        Ok(Self {
            root,
            receipt_index: Arc::new(Mutex::new(ReceiptIndex::new().ok())),
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn workspaces(&self) -> Result<Collection<WorkspaceSummary>, ReadModelError> {
        let summary = WorkspaceSummary {
            id: WORKSPACE_ID,
            name: self
                .root
                .file_name()
                .and_then(|name| name.to_str())
                .filter(|name| !name.is_empty())
                .unwrap_or("workspace")
                .to_owned(),
            tape_count: self.count_directories(&self.storage_child("tapes")?)?,
            skill_count: self.skill_ids()?.len(),
            run_count: self.count_directories(&self.storage_child("runs")?)?,
            receipt_count: self.count_files(&self.storage_child("receipts")?, Some(".json"))?,
        };
        Ok(Collection {
            schema: CONSOLE_SCHEMA_V1,
            items: vec![summary],
            offset: 0,
            limit: 1,
            total: 1,
            next_offset: None,
        })
    }

    pub fn skills(
        &self,
        search: &str,
        offset: usize,
        limit: usize,
    ) -> Result<Collection<String>, ReadModelError> {
        let (_, limit) = normalize_page(Some(offset), Some(limit))?;
        let limit = limit.min(50);
        let needle = search.trim().to_lowercase();
        let mut ids = self.skill_ids()?;
        if !needle.is_empty() {
            ids.retain(|id| id.to_lowercase().contains(&needle));
        }
        let total = ids.len();
        let items = ids.into_iter().skip(offset).take(limit).collect();
        Ok(collection(items, offset, limit, total))
    }

    pub fn tapes(
        &self,
        workspace_id: &str,
        offset: usize,
        limit: usize,
    ) -> Result<Collection<TapeSummary>, ReadModelError> {
        self.ensure_workspace(workspace_id)?;
        let directory = self.storage_child("tapes")?;
        let entries = self.directory_names(&directory)?;
        let total = entries.len();
        let items = entries
            .into_iter()
            .skip(offset)
            .take(limit)
            .map(|id| self.tape_summary(&id))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(collection(items, offset, limit, total))
    }

    pub fn tape_events(
        &self,
        tape_id: &str,
        offset: usize,
        limit: usize,
    ) -> Result<TapeEvents, ReadModelError> {
        let store = self.checked_tape(tape_id)?;
        let limit = limit.clamp(1, MAX_PAGE_SIZE);
        let mut page = Vec::new();
        let mut total = 0;
        // Validate the complete bounded stream, retaining only the requested page.
        for event in store
            .read_events_bounded(MAX_EVENT_BYTES, MAX_TAPE_EVENTS)
            .map_err(map_tape_error)?
        {
            let event = event.map_err(map_tape_error)?;
            if total >= offset && page.len() < limit {
                page.push(event);
            }
            total += 1;
        }
        let next = offset.saturating_add(page.len());
        let next_offset = (next < total).then_some(next);
        Ok(TapeEvents {
            schema: CONSOLE_SCHEMA_V1,
            tape_id: tape_id.to_owned(),
            events: page,
            offset,
            limit,
            total,
            next_offset,
        })
    }

    fn checked_tape(&self, tape_id: &str) -> Result<TapeStore, ReadModelError> {
        validate_id(tape_id)?;
        let storage = self.storage_child("tapes")?;
        let tape_path = storage.join(tape_id);
        self.ensure_safe_path(&tape_path)?;
        reject_symlink_tree(&tape_path)?;
        // Check containment on the resolved path before passing it to shared I/O.
        // Keep the earlier no-symlink checks and valid single-component IDs.
        let tape_path = tape_path.canonicalize()?;
        if !tape_path.starts_with(&storage) {
            return Err(ReadModelError::UnsafePath);
        }
        let manifest_metadata = match fs::symlink_metadata(tape_path.join("manifest.json")) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Err(ReadModelError::NotFound);
            }
            Err(_) => return Err(ReadModelError::InvalidDocument),
        };
        if !manifest_metadata.is_file() || manifest_metadata.len() > MAX_TAPE_MANIFEST_BYTES {
            return Err(ReadModelError::InvalidDocument);
        }
        TapeStore::open(&tape_path).map_err(map_tape_error)
    }

    pub fn tape_coverage(
        &self,
        tape_id: &str,
    ) -> Result<crate::coverage::TapeCoverage, ReadModelError> {
        let store = self.checked_tape(tape_id)?;
        let before = store.read_manifest().map_err(map_tape_error)?;
        let events = store
            .read_events_bounded(MAX_EVENT_BYTES, MAX_TAPE_EVENTS)
            .map_err(map_tape_error)?;
        let mut report =
            crate::coverage::summarize(tape_id, &before, events, MAX_EVENT_BYTES, MAX_TAPE_EVENTS)
                .map_err(map_tape_error)?;
        let after = store.read_manifest().map_err(map_tape_error)?;
        if before != after {
            report.state = "changed";
        }
        Ok(report)
    }

    pub fn tape_packages(
        &self,
        tape_id: &str,
        offset: usize,
        limit: usize,
    ) -> Result<TapePackages, ReadModelError> {
        self.read_tape_package_page(&self.prepare_tape_packages(tape_id)?, offset, limit)
    }

    pub(crate) fn prepare_tape_packages(
        &self,
        tape_id: &str,
    ) -> Result<TapePackageSnapshot, ReadModelError> {
        let store = self.checked_tape(tape_id)?;
        let manifest = store.read_manifest().map_err(map_tape_error)?;
        let events = store
            .read_events_bounded(MAX_EVENT_BYTES, MAX_TAPE_EVENTS)
            .map_err(map_tape_error)?;
        // Match the compiler's normalized JSON array exactly, retaining one
        // event at a time instead of the whole parsed stream and a second copy.
        let mut events_digest = Sha256::new();
        events_digest.update(b"[");
        let mut count = 0u64;
        for event in events {
            let event = event.map_err(map_tape_error)?;
            if count > 0 {
                events_digest.update(b",");
            }
            let value = serde_json::to_value(event).map_err(|_| ReadModelError::InvalidDocument)?;
            let bytes = serde_json::to_vec(&value).map_err(|_| ReadModelError::InvalidDocument)?;
            events_digest.update(bytes);
            count += 1;
        }
        events_digest.update(b"]");
        if store.read_manifest().map_err(map_tape_error)? != manifest
            || count != manifest.event_count
        {
            return Err(ReadModelError::InvalidDocument);
        }
        let digest = |value: Value| -> Result<String, ReadModelError> {
            let bytes = serde_json::to_vec(&value).map_err(|_| ReadModelError::InvalidDocument)?;
            Ok(format!(
                "sha256:{}",
                Sha256::digest(bytes)
                    .iter()
                    .map(|byte| format!("{byte:02x}"))
                    .collect::<String>()
            ))
        };
        // Use the compiler's normalized JSON representation, not file formatting.
        let manifest_hash =
            digest(serde_json::to_value(&manifest).map_err(|_| ReadModelError::InvalidDocument)?)?;
        let events_hash = format!(
            "sha256:{}",
            events_digest
                .finalize()
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>()
        );
        let mut ids = BTreeSet::new();
        let mut inspected = 0;
        for root in [
            self.root.join("skills"),
            self.root.join(STORAGE_DIR).join("skills"),
        ] {
            self.ensure_safe_path(&root)?;
            let entries = match fs::read_dir(&root) {
                Ok(entries) => entries,
                Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                Err(error) => return Err(error.into()),
            };
            for entry in entries {
                inspected += 1;
                if inspected > 1000 {
                    return Err(ReadModelError::DiscoveryCapacity);
                }
                let entry = entry?;
                let file_type = entry.file_type()?;
                let id = entry.file_name().to_string_lossy().into_owned();
                if file_type.is_dir() && !file_type.is_symlink() && validate_id(&id).is_ok() {
                    ids.insert(id);
                }
            }
        }
        Ok(TapePackageSnapshot {
            tape_id: tape_id.to_owned(),
            manifest_hash,
            events_hash,
            finished: manifest.finished_at_ms.is_some(),
            event_count: manifest.event_count,
            ids: ids.into_iter().collect(),
        })
    }

    pub(crate) fn read_tape_package_page(
        &self,
        snapshot: &TapePackageSnapshot,
        offset: usize,
        limit: usize,
    ) -> Result<TapePackages, ReadModelError> {
        let total = snapshot.ids.len();
        let limit = limit.min(50);
        let mut items = Vec::new();
        for id in snapshot.ids.iter().skip(offset).take(limit) {
            let path = self.find_skill(id)?.join("compile.json");
            let source = self
                .bounded_stored_file(&path, 64 * 1024)
                .and_then(|bytes| {
                    let document: Value = serde_json::from_slice(&bytes)
                        .map_err(|_| ReadModelError::InvalidDocument)?;
                    if document.get("schema").and_then(Value::as_str)
                        != Some("skilltape.dev/compile/v1")
                    {
                        return Err(ReadModelError::InvalidDocument);
                    }
                    serde_json::from_value::<CompileSource>(document["source_tape"].clone())
                        .map_err(|_| ReadModelError::InvalidDocument)
                });
            let (matches_tape, source_state) = match source {
                Ok(source) => {
                    let matches = snapshot.finished
                        && source.format == "skilltape.dev/tape-source/v1"
                        && source.manifest_sha256 == snapshot.manifest_hash
                        && source.events_sha256 == snapshot.events_hash
                        && source.event_count == snapshot.event_count;
                    (matches, if matches { "matched" } else { "different" })
                }
                Err(ReadModelError::NotFound) => (false, "unrecorded"),
                Err(_) => (false, "unavailable"),
            };
            items.push(TapePackage {
                id: id.clone(),
                matches_tape,
                source_state,
            });
        }
        Ok(TapePackages {
            tape_id: snapshot.tape_id.clone(),
            packages: collection(items, offset, limit, total),
        })
    }

    pub fn skill_diff(&self, skill_id: &str) -> Result<SkillDiff, ReadModelError> {
        validate_id(skill_id)?;
        let package_path = self.find_skill(skill_id)?;
        reject_symlink_tree(&package_path)?;
        let mut metadata_bytes = 0_u64;
        for relative in REQUIRED_PACKAGE_FILES {
            let metadata = fs::symlink_metadata(package_path.join(relative))
                .map_err(|_| ReadModelError::InvalidDocument)?;
            metadata_bytes = metadata_bytes.saturating_add(metadata.len());
            if !metadata.is_file() || metadata_bytes > MAX_STORED_DOCUMENT_BYTES {
                return Err(ReadModelError::InvalidDocument);
            }
        }
        let package =
            SkillPackage::load(&package_path).map_err(|_| ReadModelError::InvalidDocument)?;
        let lint = package.lint(false);
        let files = REQUIRED_PACKAGE_FILES
            .iter()
            .map(|relative| self.file_summary(&package, relative))
            .collect::<Result<Vec<_>, _>>()?;
        let relative_package = package
            .root
            .strip_prefix(&self.root)
            .map_err(|_| ReadModelError::UnsafePath)?
            .to_string_lossy()
            .replace('\\', "/");
        let diff = SkillDiff {
            schema: CONSOLE_SCHEMA_V1,
            id: skill_id.to_owned(),
            package_path: relative_package,
            manifest: serde_json::to_value(&package.manifest)
                .map_err(|_| ReadModelError::InvalidDocument)?,
            workflow: serde_json::to_value(&package.workflow)
                .map_err(|_| ReadModelError::InvalidDocument)?,
            permissions: serde_json::to_value(&package.permissions)
                .map_err(|_| ReadModelError::InvalidDocument)?,
            lockfile: serde_json::to_value(&package.lockfile)
                .map_err(|_| ReadModelError::InvalidDocument)?,
            files,
            lint: lint_summary(lint),
            policy_plan: skilltape_verify::policy_plan(&package).ok(),
            compile_source: self.compile_source(&package_path, skill_id)?,
        };
        let mut nodes = 0;
        if ![
            &diff.manifest,
            &diff.workflow,
            &diff.permissions,
            &diff.lockfile,
        ]
        .iter()
        .all(|value| bounded_console_value(value, 0, &mut nodes))
            || diff.lint.errors.len() + diff.lint.warnings.len()
                > skilltape_core::ARTIFACT_MAX_ENTRIES as usize
            || serde_json::to_vec(&diff)
                .map_err(|_| ReadModelError::InvalidDocument)?
                .len() as u64
                > MAX_STORED_DOCUMENT_BYTES
        {
            return Err(ReadModelError::InvalidDocument);
        }
        Ok(diff)
    }

    fn compile_source(
        &self,
        package: &Path,
        skill_id: &str,
    ) -> Result<Option<CompileSource>, ReadModelError> {
        let path = package.join("compile.json");
        if let Err(error) = fs::symlink_metadata(&path) {
            return if error.kind() == io::ErrorKind::NotFound {
                Ok(None)
            } else {
                Err(error.into())
            };
        }
        let document = self.read_document(&path, skill_id, "compile")?.document;
        let Some(source) = document.get("source_tape") else {
            return Ok(None);
        };
        if document.get("schema").and_then(Value::as_str) != Some("skilltape.dev/compile/v1") {
            return Err(ReadModelError::InvalidDocument);
        }
        let source: CompileSource =
            serde_json::from_value(source.clone()).map_err(|_| ReadModelError::InvalidDocument)?;
        let digest = |value: &str| {
            value.strip_prefix("sha256:").is_some_and(|hash| {
                hash.len() == 64
                    && hash
                        .bytes()
                        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
            })
        };
        if source.format != "skilltape.dev/tape-source/v1"
            || source.event_count > MAX_TAPE_EVENTS
            || !digest(&source.manifest_sha256)
            || !digest(&source.events_sha256)
        {
            return Err(ReadModelError::InvalidDocument);
        }
        Ok(Some(source))
    }

    pub fn run(&self, run_id: &str) -> Result<StoredDocument, ReadModelError> {
        validate_id(run_id)?;
        let path = self.storage_child("runs")?.join(run_id).join("run.json");
        self.read_document(&path, run_id, "run")
    }

    pub fn receipts(
        &self,
        offset: usize,
        limit: usize,
    ) -> Result<Collection<ReceiptSummary>, ReadModelError> {
        self.receipts_filtered(offset, limit, "", "")
    }

    pub fn receipts_filtered(
        &self,
        offset: usize,
        limit: usize,
        status: &str,
        skill_hash: &str,
    ) -> Result<Collection<ReceiptSummary>, ReadModelError> {
        if !valid_receipt_filter(status, skill_hash) {
            return Err(ReadModelError::InvalidDocument);
        }
        let (_, limit) = normalize_page(Some(offset), Some(limit))?;
        let limit = limit.min(50);
        let root = self.storage_child("receipts")?;
        let entries = match fs::read_dir(&root) {
            Ok(v) => v,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                return Ok(collection(Vec::new(), offset, limit.min(50), 0))
            }
            Err(e) => return Err(e.into()),
        };
        let mut ids = BTreeSet::new();
        for (index, entry) in entries.enumerate() {
            if index >= 1000 {
                return Err(ReadModelError::DiscoveryCapacity);
            }
            let entry = entry?;
            let kind = entry.file_type()?;
            if !kind.is_file() || kind.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            // Context sidecars are reserved; they remain accessible through the context route.
            if name.ends_with(".context.json") {
                continue;
            }
            if let Some(id) = name.strip_suffix(".json") {
                if validate_id(id).is_ok() {
                    ids.insert(id.to_owned());
                }
            }
        }
        let filtered = !status.is_empty() || !skill_hash.is_empty();
        if filtered {
            let cached = (|| {
                self.receipt_index
                    .lock()
                    .ok()?
                    .as_mut()?
                    .page(&root, &ids, offset, limit, status, skill_hash, |id| {
                        self.receipt_summary(&root, id)
                    })
                    .ok()
            })();
            if let Some((items, total)) = cached {
                return Ok(collection(items, offset, limit, total));
            }
        }
        let mut total = if filtered { 0 } else { ids.len() };
        let mut items = Vec::new();
        for (index, id) in ids.into_iter().enumerate() {
            // Unfiltered pages read only their own metadata. Filtering scans at most
            // 1,000 files, keeping one 64 KiB document and at most 50 rows in memory.
            if !filtered && (index < offset || index >= offset.saturating_add(limit)) {
                continue;
            }
            let row = self.receipt_summary(&root, &id);
            if filtered {
                let available = row.metadata_state == "available";
                let status_matches = status.is_empty()
                    || if status == "unavailable" {
                        !available
                    } else {
                        available && row.status.as_deref() == Some(status)
                    };
                let hash_matches = skill_hash.is_empty()
                    || (available
                        && row
                            .skill_hash
                            .as_deref()
                            .is_some_and(|hash| hash.starts_with(skill_hash)));
                if !status_matches || !hash_matches {
                    continue;
                }
                if total >= offset && items.len() < limit {
                    items.push(row);
                }
                total += 1;
            } else {
                items.push(row);
            }
        }
        Ok(collection(items, offset, limit, total))
    }

    fn receipt_summary(&self, root: &Path, id: &str) -> ReceiptSummary {
        let mut row = ReceiptSummary {
            id: id.to_owned(),
            metadata_state: "unavailable",
            status: None,
            skill_hash: None,
            run_id: None,
            bytes: None,
            modified_at_ms: None,
        };
        if let Ok((bytes, metadata)) =
            self.bounded_stored_file_info(&root.join(format!("{id}.json")), 64 * 1024)
        {
            row.bytes = Some(bytes.len());
            row.modified_at_ms = metadata
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .and_then(|d| u64::try_from(d.as_millis()).ok());
            if let Ok(value) = serde_json::from_slice::<Value>(&bytes) {
                let hash = |key: &str| {
                    value
                        .get(key)
                        .and_then(Value::as_str)
                        .filter(|s| {
                            s.len() == 64
                                && s.bytes()
                                    .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
                        })
                        .map(str::to_owned)
                };
                if value.get("schema").and_then(Value::as_str) == Some("skilltape.dev/receipt/v1") {
                    row.status = value
                        .get("status")
                        .and_then(Value::as_str)
                        .filter(|s| {
                            matches!(
                                *s,
                                "succeeded" | "run_failed" | "assertion_failed" | "cancelled"
                            )
                        })
                        .map(str::to_owned);
                    row.skill_hash = hash("skill_hash");
                    row.run_id = hash("run_id");
                    if row.status.is_some() && row.skill_hash.is_some() && row.run_id.is_some() {
                        row.metadata_state = "available";
                    }
                }
            }
        }
        row
    }

    pub fn receipt(&self, receipt_id: &str) -> Result<StoredDocument, ReadModelError> {
        validate_id(receipt_id)?;
        let path = self
            .storage_child("receipts")?
            .join(format!("{receipt_id}.json"));
        self.read_document(&path, receipt_id, "receipt")
    }

    pub fn receipt_context(&self, id: &str) -> Result<Value, ReadModelError> {
        validate_id(id)?;
        let root = self.storage_child("receipts")?;
        let receipt =
            self.bounded_stored_file(&root.join(format!("{id}.json")), MAX_STORED_DOCUMENT_BYTES)?;
        let (status, context) = self.receipt_context_for_bytes(id, &receipt)?;
        Ok(serde_json::json!({
            "schema": "skilltape.dev/context-review/v1", "id": id, "status": status,
            "context": context, "provenance": "not-authenticated"
        }))
    }

    fn receipt_context_for_bytes(
        &self,
        id: &str,
        receipt: &[u8],
    ) -> Result<(&'static str, Option<skilltape_verify::RunContext>), ReadModelError> {
        let root = self.storage_child("receipts")?;
        let bytes = match self.bounded_stored_file(&root.join(format!("{id}.json.context")), 4096) {
            Ok(bytes) => bytes,
            Err(ReadModelError::NotFound) => return Ok(("unrecorded", None)),
            Err(ReadModelError::InvalidDocument) => return Ok(("invalid", None)),
            Err(error) => return Err(error),
        };
        match serde_json::from_slice::<skilltape_verify::RunContext>(&bytes) {
            Ok(context) if context.binds_receipt(receipt) => Ok(("recorded", Some(context))),
            _ => Ok(("invalid", None)),
        }
    }

    pub fn compare_receipts(
        &self,
        before: &str,
        after: &str,
    ) -> Result<crate::ReceiptComparison, ReadModelError> {
        if before == after {
            return Err(ReadModelError::InvalidDocument);
        }
        let load = |id: &str| {
            validate_id(id)?;
            if id.len() > 255 {
                return Err(ReadModelError::UnsafeId);
            }
            let path = self.storage_child("receipts")?.join(format!("{id}.json"));
            let bytes = self.bounded_stored_file(&path, MAX_STORED_DOCUMENT_BYTES)?;
            let document = crate::receipt_comparison::parse(&bytes)?;
            let (context_state, context) = self.receipt_context_for_bytes(id, &bytes)?;
            Ok(crate::receipt_comparison::SavedReceipt {
                id: id.into(),
                document,
                sha256: sha256(&bytes),
                context_state,
                context,
            })
        };
        crate::receipt_comparison::compare(load(before)?, load(after)?)
    }

    pub fn batch_review(&self) -> Result<skilltape_core::batch::BatchReview, ReadModelError> {
        use skilltape_core::batch::{BatchPlan, BatchState, BatchStatus, MAX_BATCH_METADATA_BYTES};
        let metadata = self.storage_child("batch.json")?;
        let bytes = self.bounded_stored_file(&metadata, MAX_BATCH_METADATA_BYTES)?;
        let state: BatchState =
            serde_json::from_slice(&bytes).map_err(|_| ReadModelError::InvalidDocument)?;
        state
            .validate()
            .map_err(|_| ReadModelError::InvalidDocument)?;
        let plan = self.bounded_stored_file(
            &self.storage_child("batch-plan.json")?,
            MAX_BATCH_METADATA_BYTES,
        )?;
        let parsed: BatchPlan =
            serde_json::from_slice(&plan).map_err(|_| ReadModelError::InvalidDocument)?;
        parsed
            .validate()
            .map_err(|_| ReadModelError::InvalidDocument)?;
        if sha256(&plan) != state.plan_sha256
            || parsed.cases.len() != state.cases.len()
            || parsed
                .cases
                .iter()
                .zip(&state.cases)
                .any(|(plan, case)| plan.id != case.id)
        {
            return Err(ReadModelError::InvalidDocument);
        }
        let mut report = state.review();
        for (index, case) in state.cases.iter().enumerate() {
            let Some(attempt) = case.attempts.last() else {
                continue;
            };
            if !matches!(
                attempt.status,
                BatchStatus::Succeeded | BatchStatus::Failed | BatchStatus::Cancelled
            ) {
                continue;
            }
            let valid = (|| -> Result<bool, ReadModelError> {
                let id = format!("{}-a{}", case.id, attempt.number);
                validate_id(&id)?;
                let folder = self.storage_child("receipts")?;
                let receipt =
                    self.bounded_stored_file(&folder.join(format!("{id}.json")), 1024 * 1024)?;
                let context =
                    self.bounded_stored_file(&folder.join(format!("{id}.json.context")), 4096)?;
                let parsed: skilltape_verify::RunContext = serde_json::from_slice(&context)
                    .map_err(|_| ReadModelError::InvalidDocument)?;
                let document: Value = serde_json::from_slice(&receipt)
                    .map_err(|_| ReadModelError::InvalidDocument)?;
                let recorded_status = match document["status"].as_str() {
                    Some("succeeded") => BatchStatus::Succeeded,
                    Some("cancelled") => BatchStatus::Cancelled,
                    Some("run_failed" | "assertion_failed") => BatchStatus::Failed,
                    _ => return Ok(false),
                };
                Ok(
                    attempt.receipt_sha256.as_deref() == Some(sha256(&receipt).as_str())
                        && attempt.context_sha256.as_deref() == Some(sha256(&context).as_str())
                        && parsed.binds_receipt(&receipt)
                        && recorded_status == attempt.status
                        && parsed.skill_hash == state.package_sha256
                        && parsed.input_set_sha256 == attempt.input_sha256,
                )
            })()
            .unwrap_or(false);
            if !valid {
                report.status = "unconfirmed";
                report.cases[index].status = BatchStatus::Unconfirmed;
                report.cases[index].evidence = "changed";
                report.cases[index].error_code = Some("evidence-changed".into());
            }
        }
        Ok(report)
    }

    fn bounded_stored_file(&self, path: &Path, limit: u64) -> Result<Vec<u8>, ReadModelError> {
        self.bounded_stored_file_info(path, limit)
            .map(|(bytes, _)| bytes)
    }

    fn bounded_stored_file_info(
        &self,
        path: &Path,
        limit: u64,
    ) -> Result<(Vec<u8>, fs::Metadata), ReadModelError> {
        self.bounded_stored_file_info_checked(path, limit, |_| true)
    }

    fn bounded_stored_file_info_checked(
        &self,
        path: &Path,
        limit: u64,
        accept: impl FnOnce(&fs::Metadata) -> bool,
    ) -> Result<(Vec<u8>, fs::Metadata), ReadModelError> {
        let (file, metadata) = self.open_bounded_file(path, limit)?;
        if !accept(&metadata) {
            return Err(ReadModelError::UnsafePath);
        }
        let mut bytes = Vec::new();
        file.take(limit + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > limit {
            return Err(ReadModelError::InvalidDocument);
        }
        Ok((bytes, metadata))
    }

    fn open_bounded_file(
        &self,
        path: &Path,
        limit: u64,
    ) -> Result<(fs::File, fs::Metadata), ReadModelError> {
        self.ensure_safe_path(path)?;
        let mut options = fs::OpenOptions::new();
        options.read(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
        }
        let file = options.open(path).map_err(|error| match error.kind() {
            io::ErrorKind::NotFound => ReadModelError::NotFound,
            _ => ReadModelError::UnsafePath,
        })?;
        let metadata = file.metadata()?;
        if !metadata.is_file() || metadata.len() > limit {
            return Err(ReadModelError::InvalidDocument);
        }
        Ok((file, metadata))
    }

    pub fn run_events(
        &self,
        run_id: &str,
        last_event_id: Option<u64>,
    ) -> Result<Vec<StoredRunEvent>, ReadModelError> {
        let mut events = Vec::new();
        self.visit_run_events(run_id, last_event_id, |event| events.push(event))?;
        Ok(events)
    }

    pub fn last_run_sequence(&self, run_id: &str) -> Result<Option<u64>, ReadModelError> {
        self.visit_run_events(run_id, Some(u64::MAX), |_| {})
    }

    pub(crate) fn visit_run_events(
        &self,
        run_id: &str,
        last_event_id: Option<u64>,
        mut visit: impl FnMut(StoredRunEvent),
    ) -> Result<Option<u64>, ReadModelError> {
        validate_id(run_id)?;
        let path = self
            .storage_child("runs")?
            .join(run_id)
            .join("events.jsonl");
        let (file, metadata) = self.open_bounded_file(&path, MAX_EVENT_BYTES)?;
        let mut reader = BufReader::new(file.take(metadata.len() + 1));
        let mut bytes = 0;
        let mut count = 0;
        let mut previous = None;
        let mut line = Vec::new();
        loop {
            line.clear();
            let read = reader.read_until(b'\n', &mut line)?;
            if read == 0 {
                break;
            }
            bytes += read as u64;
            if bytes > metadata.len() {
                return Err(ReadModelError::InvalidDocument);
            }
            let text = std::str::from_utf8(&line).map_err(|_| ReadModelError::InvalidDocument)?;
            if text.trim().is_empty() {
                continue;
            }
            // Apply the same bound even to entries skipped by Last-Event-ID.
            count += 1;
            if count > MAX_TAPE_EVENTS {
                return Err(ReadModelError::InvalidDocument);
            }
            let document: Value =
                serde_json::from_str(text).map_err(|_| ReadModelError::InvalidDocument)?;
            let sequence = document
                .get("sequence")
                .and_then(Value::as_u64)
                .ok_or(ReadModelError::InvalidDocument)?;
            if previous.is_some_and(|previous| sequence <= previous) {
                return Err(ReadModelError::InvalidDocument);
            }
            previous = Some(sequence);
            if last_event_id.is_none_or(|last| sequence > last) {
                visit(StoredRunEvent { sequence, document });
            }
        }
        if bytes != metadata.len() {
            return Err(ReadModelError::InvalidDocument);
        }
        Ok(previous)
    }

    fn ensure_workspace(&self, workspace_id: &str) -> Result<(), ReadModelError> {
        (workspace_id == WORKSPACE_ID)
            .then_some(())
            .ok_or(ReadModelError::NotFound)
    }

    fn storage_child(&self, name: &str) -> Result<PathBuf, ReadModelError> {
        validate_id(name)?;
        let path = self.root.join(STORAGE_DIR).join(name);
        self.ensure_safe_path(&path)?;
        Ok(path)
    }

    fn ensure_safe_path(&self, path: &Path) -> Result<(), ReadModelError> {
        if !path.starts_with(&self.root) {
            return Err(ReadModelError::UnsafePath);
        }
        let relative = path
            .strip_prefix(&self.root)
            .map_err(|_| ReadModelError::UnsafePath)?;
        let mut current = self.root.clone();
        for component in relative.components() {
            let Component::Normal(name) = component else {
                return Err(ReadModelError::UnsafePath);
            };
            current.push(name);
            match fs::symlink_metadata(&current) {
                Ok(metadata) if metadata.file_type().is_symlink() => {
                    return Err(ReadModelError::UnsafePath)
                }
                Ok(_) => {}
                Err(error) if error.kind() == io::ErrorKind::NotFound => break,
                Err(error) => return Err(ReadModelError::Io(error)),
            }
        }
        Ok(())
    }

    fn directory_names(&self, path: &Path) -> Result<Vec<String>, ReadModelError> {
        let entries = match fs::read_dir(path) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(ReadModelError::Io(error)),
        };
        let mut names = Vec::new();
        for entry in entries {
            let entry = entry.map_err(ReadModelError::Io)?;
            let file_type = entry.file_type().map_err(ReadModelError::Io)?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if file_type.is_dir() && !file_type.is_symlink() && validate_id(&name).is_ok() {
                names.push(name);
            }
        }
        // Different non-UTF-8 names can have the same display string.
        names.sort_unstable();
        names.dedup();
        Ok(names)
    }

    fn count_directories(&self, path: &Path) -> Result<usize, ReadModelError> {
        Ok(self.directory_names(path)?.len())
    }

    fn count_files(&self, path: &Path, suffix: Option<&str>) -> Result<usize, ReadModelError> {
        let entries = match fs::read_dir(path) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(0),
            Err(error) => return Err(ReadModelError::Io(error)),
        };
        let mut count = 0;
        for entry in entries {
            let entry = entry.map_err(ReadModelError::Io)?;
            let file_type = entry.file_type().map_err(ReadModelError::Io)?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if file_type.is_file()
                && !file_type.is_symlink()
                && suffix.is_none_or(|suffix| name.ends_with(suffix))
            {
                count += 1;
            }
        }
        Ok(count)
    }

    fn skill_ids(&self) -> Result<Vec<String>, ReadModelError> {
        let mut ids = BTreeSet::new();
        let mut scanned = 0;
        for root in [
            self.root.join("skills"),
            self.root.join(STORAGE_DIR).join("skills"),
        ] {
            self.ensure_safe_path(&root)?;
            let entries = match fs::read_dir(&root) {
                Ok(entries) => entries,
                Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                Err(error) => return Err(ReadModelError::Io(error)),
            };
            for entry in entries {
                scanned += 1;
                if scanned > MAX_SKILL_DISCOVERY {
                    return Err(ReadModelError::DiscoveryCapacity);
                }
                let entry = entry.map_err(ReadModelError::Io)?;
                let kind = entry.file_type().map_err(ReadModelError::Io)?;
                if !kind.is_dir() || kind.is_symlink() {
                    continue;
                }
                let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
                    continue;
                };
                if name.len() <= 255
                    && !name.chars().any(char::is_control)
                    && validate_id(&name).is_ok()
                {
                    ids.insert(name);
                }
            }
        }
        Ok(ids.into_iter().collect())
    }

    fn tape_summary(&self, id: &str) -> Result<TapeSummary, ReadModelError> {
        let path = self.storage_child("tapes")?.join(id);
        self.ensure_safe_path(&path)?;
        reject_symlink_tree(&path)?;
        if fs::metadata(path.join("manifest.json"))?.len() > MAX_TAPE_MANIFEST_BYTES {
            return Err(ReadModelError::InvalidDocument);
        }
        let store = TapeStore::open(path).map_err(map_tape_error)?;
        let manifest = store.read_manifest().map_err(map_tape_error)?;
        Ok(TapeSummary {
            id: id.to_owned(),
            recorded_id: manifest.id.clone(),
            schema: manifest.schema,
            started_at_ms: manifest.started_at_ms,
            finished_at_ms: manifest.finished_at_ms,
            platform: manifest.platform,
            workspace_root: manifest.workspace_root,
            event_count: manifest.event_count,
        })
    }

    fn find_skill(&self, id: &str) -> Result<PathBuf, ReadModelError> {
        let candidates = [
            self.root.join("skills").join(id),
            self.root.join(STORAGE_DIR).join("skills").join(id),
            self.root.join(id),
        ];
        for path in candidates {
            self.ensure_safe_path(&path)?;
            match fs::symlink_metadata(&path) {
                Ok(metadata) if metadata.file_type().is_symlink() => {
                    return Err(ReadModelError::UnsafePath)
                }
                Ok(metadata) if metadata.is_dir() => return Ok(path),
                Ok(_) => {}
                Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                Err(error) => return Err(ReadModelError::Io(error)),
            }
        }
        Err(ReadModelError::NotFound)
    }

    fn file_summary(
        &self,
        package: &LoadedSkillPackage,
        relative: &str,
    ) -> Result<FileSummary, ReadModelError> {
        let path = package.root.join(relative);
        let metadata = fs::symlink_metadata(&path).map_err(|_| ReadModelError::InvalidDocument)?;
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(ReadModelError::InvalidDocument);
        }
        let contents = self.bounded_stored_file(&path, MAX_STORED_DOCUMENT_BYTES)?;
        Ok(FileSummary {
            path: relative.to_owned(),
            bytes: contents.len(),
            sha256: sha256(&contents),
        })
    }

    fn read_document(
        &self,
        path: &Path,
        id: &str,
        kind: &str,
    ) -> Result<StoredDocument, ReadModelError> {
        self.ensure_safe_path(path)?;
        let metadata = fs::symlink_metadata(path).map_err(|error| match error.kind() {
            io::ErrorKind::NotFound => ReadModelError::NotFound,
            _ => ReadModelError::Io(error),
        })?;
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(ReadModelError::UnsafePath);
        }
        let bytes = self.bounded_stored_file(path, MAX_STORED_DOCUMENT_BYTES)?;
        let document: Value =
            serde_json::from_slice(&bytes).map_err(|_| ReadModelError::InvalidDocument)?;
        let schema = match kind {
            "run" => validated_run_schema(&document)?,
            "receipt" => "skilltape.dev/receipt/v1",
            _ => CONSOLE_SCHEMA_V1,
        };
        Ok(StoredDocument {
            schema,
            id: id.to_owned(),
            document,
        })
    }
}

fn bounded_console_value(value: &Value, depth: u64, nodes: &mut usize) -> bool {
    *nodes += 1;
    if depth > skilltape_core::ARTIFACT_MAX_DEPTH || *nodes > MAX_CONSOLE_VALUE_NODES {
        return false;
    }
    match value {
        Value::Array(items) => {
            items.len() <= skilltape_core::ARTIFACT_MAX_ENTRIES as usize
                && items
                    .iter()
                    .all(|item| bounded_console_value(item, depth + 1, nodes))
        }
        Value::Object(fields) => {
            fields.len() <= skilltape_core::ARTIFACT_MAX_ENTRIES as usize
                && fields.iter().all(|(key, item)| {
                    key.len() <= MAX_CONSOLE_TEXT_BYTES
                        && bounded_console_value(item, depth + 1, nodes)
                })
        }
        Value::String(text) => text.len() <= MAX_CONSOLE_TEXT_BYTES,
        Value::Number(number) => number
            .as_f64()
            .is_some_and(|value| value.is_finite() && value.abs() <= 9_007_199_254_740_991.0),
        _ => true,
    }
}

fn validated_run_schema(document: &Value) -> Result<&'static str, ReadModelError> {
    if !bounded_console_value(document, 0, &mut 0) {
        return Err(ReadModelError::InvalidDocument);
    }
    let legacy = document.get("schema").and_then(Value::as_str) == Some("skilltape.dev/run/v1");
    let normalized = if legacy {
        let fields = document
            .as_object()
            .ok_or(ReadModelError::InvalidDocument)?;
        if fields.len() != 3
            || !["schema", "status", "steps"]
                .iter()
                .all(|key| fields.contains_key(*key))
        {
            return Err(ReadModelError::InvalidDocument);
        }
        // Validate only the legacy aggregate shape. The original document is
        // returned unchanged; missing policy/truncation evidence is not invented.
        Some(
            serde_json::json!({"schema":"skilltape.dev/replay/v1", "status":document["status"],
            "steps":document["steps"],"policy_decisions":[],"output_truncated":false}),
        )
    } else {
        None
    };
    let replay = normalized.as_ref().unwrap_or(document);
    skilltape_schema::validate_json(skilltape_schema::SchemaId::ReplayV1, replay)
        .map_err(|_| ReadModelError::InvalidDocument)?;
    if replay["status"] == "succeeded"
        && (replay["steps"]
            .as_array()
            .is_some_and(|steps| steps.iter().any(|step| step["status"] != "succeeded"))
            || replay["policy_decisions"]
                .as_array()
                .is_some_and(|checks| checks.iter().any(|check| check["allowed"] != true))
            || !replay.get("failure").unwrap_or(&Value::Null).is_null())
    {
        return Err(ReadModelError::InvalidDocument);
    }
    Ok(if legacy {
        "skilltape.dev/run/v1"
    } else {
        "skilltape.dev/replay/v1"
    })
}

fn collection<T>(items: Vec<T>, offset: usize, limit: usize, total: usize) -> Collection<T> {
    let next = offset.saturating_add(items.len());
    let next_offset = (next < total).then_some(next);
    Collection {
        schema: CONSOLE_SCHEMA_V1,
        items,
        offset,
        limit,
        total,
        next_offset,
    }
}

pub fn normalize_page(
    offset: Option<usize>,
    limit: Option<usize>,
) -> Result<(usize, usize), ReadModelError> {
    let offset = offset.unwrap_or(0);
    let limit = limit.unwrap_or(DEFAULT_PAGE_SIZE);
    if limit == 0 || limit > MAX_PAGE_SIZE {
        return Err(ReadModelError::InvalidDocument);
    }
    Ok((offset, limit))
}

pub(crate) fn valid_receipt_filter(status: &str, skill_hash: &str) -> bool {
    matches!(
        status,
        "" | "succeeded" | "run_failed" | "assertion_failed" | "cancelled" | "unavailable"
    ) && skill_hash.len() <= 64
        && skill_hash
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

pub fn validate_id(id: &str) -> Result<(), ReadModelError> {
    let mut components = Path::new(id).components();
    if id.is_empty()
        || id == "."
        || id == ".."
        || id.contains(['/', '\\', ':'])
        || id.contains('\0')
        || !matches!(components.next(), Some(Component::Normal(_)))
        || components.next().is_some()
    {
        return Err(ReadModelError::UnsafeId);
    }
    Ok(())
}

fn reject_symlink_tree(root: &Path) -> Result<(), ReadModelError> {
    let mut entries = vec![(root.to_owned(), 0_u64)];
    let mut seen = 1_u64;
    while let Some((path, depth)) = entries.pop() {
        if depth > skilltape_core::ARTIFACT_MAX_DEPTH {
            return Err(ReadModelError::DiscoveryCapacity);
        }
        let metadata = fs::symlink_metadata(&path).map_err(|error| match error.kind() {
            io::ErrorKind::NotFound => ReadModelError::NotFound,
            _ => ReadModelError::Io(error),
        })?;
        if metadata.file_type().is_symlink() {
            return Err(ReadModelError::UnsafePath);
        }
        if metadata.is_dir() {
            for entry in fs::read_dir(&path).map_err(ReadModelError::Io)? {
                seen += 1;
                if seen > skilltape_core::ARTIFACT_MAX_ENTRIES {
                    return Err(ReadModelError::DiscoveryCapacity);
                }
                entries.push((entry.map_err(ReadModelError::Io)?.path(), depth + 1));
            }
        } else if !metadata.is_file() {
            return Err(ReadModelError::UnsafePath);
        }
    }
    Ok(())
}

fn lint_summary(report: skilltape_core::LintReport) -> LintSummary {
    let convert = |diagnostic: skilltape_core::Diagnostic| DiagnosticSummary {
        code: diagnostic.code,
        level: match diagnostic.level {
            DiagnosticLevel::Error => "error",
            DiagnosticLevel::Warning => "warning",
        },
        file: diagnostic.file,
        path: diagnostic.path,
        message: diagnostic.message,
    };
    LintSummary {
        files_checked: report.files_checked,
        errors: report.errors.into_iter().map(convert).collect(),
        warnings: report.warnings.into_iter().map(convert).collect(),
    }
}

fn sha256(contents: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(contents);
    hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
}

fn map_tape_error(error: TapeStoreError) -> ReadModelError {
    match error {
        TapeStoreError::Io(error) => {
            if error.kind() == io::ErrorKind::NotFound {
                ReadModelError::NotFound
            } else {
                ReadModelError::Io(error)
            }
        }
        TapeStoreError::InvalidRoot { .. } | TapeStoreError::AlreadyExists { .. } => {
            ReadModelError::NotFound
        }
        _ => ReadModelError::InvalidDocument,
    }
}
