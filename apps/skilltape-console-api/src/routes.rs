use std::collections::HashMap;
use std::convert::Infallible;
use std::path::{Component, PathBuf};
use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{
    sse::{Event, Sse},
    IntoResponse, Response,
};
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio_stream::iter;

use crate::read_model::{
    normalize_page, valid_receipt_filter, Collection, ConsoleReadModel, ReadModelError, SkillDiff,
    StoredDocument, TapeEvents, CONSOLE_SCHEMA_V1,
};

#[derive(Clone, Debug)]
pub enum ApiError {
    BadRequest {
        code: &'static str,
        message: &'static str,
    },
    NotFound,
    Forbidden,
    InvalidDocument,
    Internal,
    Unavailable {
        code: &'static str,
        message: &'static str,
    },
}

#[derive(Clone, Debug, Deserialize, Default)]
struct PageQuery {
    offset: Option<String>,
    limit: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Default)]
struct SkillQuery {
    #[serde(flatten)]
    page: PageQuery,
    q: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Default)]
struct ReceiptQuery {
    #[serde(flatten)]
    page: PageQuery,
    status: Option<String>,
    skill_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ReceiptComparisonQuery {
    before: String,
    after: String,
}

#[derive(Clone, Debug, Serialize)]
struct ErrorResponse {
    schema: &'static str,
    error: ErrorDetail,
}

#[derive(Clone, Debug, Serialize)]
struct ErrorDetail {
    code: &'static str,
    message: &'static str,
}

impl From<ReadModelError> for ApiError {
    fn from(error: ReadModelError) -> Self {
        match error {
            ReadModelError::UnsafeId => Self::BadRequest {
                code: "unsafe_id",
                message: "resource identifier is unsafe",
            },
            ReadModelError::UnsafePath => Self::Forbidden,
            ReadModelError::NotFound => Self::NotFound,
            ReadModelError::InvalidDocument => Self::InvalidDocument,
            ReadModelError::DiscoveryCapacity => Self::Unavailable { code: "package_discovery_capacity", message: "Saved-evidence discovery is limited to 1000 entries. Open a known saved ID directly." },
            ReadModelError::AttemptCapacity => Self::Unavailable { code: "attempt_discovery_capacity", message: "Single verification attempt inspection is limited to 256 attempts and 514 metadata entries. Original records were not changed." },
            ReadModelError::UnsupportedPlatform => Self::Unavailable {
                code: "unsupported_delivery_platform",
                message: "File integrity inspection is unavailable on this platform.",
            },
            ReadModelError::InvalidRoot | ReadModelError::Io(_) => Self::Internal,
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::BadRequest { code, message } => (StatusCode::BAD_REQUEST, code, message),
            Self::NotFound => (
                StatusCode::NOT_FOUND,
                "not_found",
                "requested resource was not found",
            ),
            Self::Forbidden => (
                StatusCode::FORBIDDEN,
                "unsafe_path",
                "requested resource path is not allowed",
            ),
            Self::InvalidDocument => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_document",
                "stored resource is invalid",
            ),
            Self::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal_error",
                "console API could not read the workspace",
            ),
            Self::Unavailable { code, message } => (StatusCode::SERVICE_UNAVAILABLE, code, message),
        };
        let mut response = (
            status,
            [(header::CONTENT_TYPE, "application/json")],
            Json(ErrorResponse {
                schema: "skilltape.dev/api-error/v1",
                error: ErrorDetail { code, message },
            }),
        )
            .into_response();
        if code == "inspection_busy" {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, header::HeaderValue::from_static("1"));
            response.headers_mut().insert(
                header::CACHE_CONTROL,
                header::HeaderValue::from_static("no-store"),
            );
        }
        response
    }
}

pub fn router(model: ConsoleReadModel) -> Router {
    router_with_static(model, None)
}

type PackageSnapshotResult = Result<Arc<crate::read_model::TapePackageSnapshot>, ApiError>;
type PackageFlights =
    Arc<Mutex<HashMap<String, tokio::sync::watch::Receiver<Option<PackageSnapshotResult>>>>>;
const MAX_PACKAGE_READERS: usize = 26;
const MAX_FILTERED_RECEIPT_READERS: usize = 24;
const FILTERED_RECEIPT_WAIT: std::time::Duration = std::time::Duration::from_secs(1);

#[derive(Clone, Debug)]
struct AppState {
    model: ConsoleReadModel,
    static_root: Option<PathBuf>,
    inspections: Arc<tokio::sync::Semaphore>,
    receipt_waiters: Arc<tokio::sync::Semaphore>,
    receipt_reader: Arc<tokio::sync::Semaphore>,
    package_waiters: Arc<tokio::sync::Semaphore>,
    package_flights: PackageFlights,
    package_pages: Arc<tokio::sync::Semaphore>,
    replays: Arc<tokio::sync::Semaphore>,
    replay_waiters: Arc<tokio::sync::Semaphore>,
}

pub fn router_with_static(model: ConsoleReadModel, static_root: Option<PathBuf>) -> Router {
    Router::new()
        .route(
            "/api/v1/build-info",
            get(|| async {
                (
                    [(header::CACHE_CONTROL, "no-store")],
                    Json(skilltape_core::build_info::build_info(env!(
                        "CARGO_PKG_VERSION"
                    ))),
                )
            }),
        )
        .route("/api/v1/workspaces", get(list_workspaces))
        .route("/api/v1/batch", get(batch_review))
        .route("/api/v1/workspaces/{id}/tapes", get(list_tapes))
        .route("/api/v1/workspaces/{id}/deliveries", get(list_deliveries))
        .route("/api/v1/deliveries/{id}", get(delivery_review))
        .route("/api/v1/tapes/{id}/events", get(tape_events))
        .route("/api/v1/tapes/{id}/coverage", get(tape_coverage))
        .route("/api/v1/tapes/{id}/packages", get(tape_packages))
        .route("/api/v1/skills", get(list_skills))
        .route("/api/v1/skills/{id}/diff", get(skill_diff))
        .route("/api/v1/runs/{id}", get(run_document))
        .route("/api/v1/receipts", get(list_receipts))
        .route("/api/v1/receipt-comparisons", get(compare_receipts))
        .route("/api/v1/verify-attempts", get(list_verify_attempts))
        .route("/api/v1/verify-attempts/{id}", get(verify_attempt))
        .route("/api/v1/receipts/{id}", get(receipt_document))
        .route("/api/v1/receipts/{id}/context", get(receipt_context))
        .route("/api/v1/runs/{id}/events", get(run_events))
        .route("/", get(index))
        .route("/{*path}", get(static_asset))
        .with_state(AppState {
            model,
            static_root,
            inspections: Arc::new(tokio::sync::Semaphore::new(2)),
            receipt_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_FILTERED_RECEIPT_READERS)),
            receipt_reader: Arc::new(tokio::sync::Semaphore::new(1)),
            package_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_PACKAGE_READERS)),
            package_flights: Arc::default(),
            package_pages: Arc::new(tokio::sync::Semaphore::new(4)),
            replays: Arc::new(tokio::sync::Semaphore::new(8)),
            replay_waiters: Arc::new(tokio::sync::Semaphore::new(32)),
        })
}

fn inspection_permit(state: &AppState) -> Result<tokio::sync::OwnedSemaphorePermit, ApiError> {
    Arc::clone(&state.inspections)
        .try_acquire_owned()
        .map_err(|_| ApiError::Unavailable {
            code: "inspection_busy",
            message: "Two inspections are active. Retry after they finish.",
        })
}

// Directory enumeration and stored JSON reads are synchronous. Admit them before
// spawning so a burst of requests cannot fill Tokio's blocking work queue.
async fn inspect_json<T: Send + 'static>(
    state: AppState,
    read: impl FnOnce(&ConsoleReadModel) -> Result<T, ReadModelError> + Send + 'static,
) -> Result<Json<T>, ApiError> {
    let permit = inspection_permit(&state)?;
    let (value, _permit) = inspect(permit, move || read(&state.model)).await?;
    Ok(Json(value))
}

async fn batch_review(
    State(state): State<AppState>,
) -> Result<Json<skilltape_core::batch::BatchReview>, ApiError> {
    inspect_json(state, move |model| model.batch_review()).await
}

async fn inspect<T, F>(
    permit: tokio::sync::OwnedSemaphorePermit,
    work: F,
) -> Result<(T, tokio::sync::OwnedSemaphorePermit), ApiError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, ReadModelError> + Send + 'static,
{
    // The job and its result own the slot until the actual work has finished,
    // even if its HTTP caller cancels before either blocking stage returns.
    let (result, permit) = tokio::task::spawn_blocking(move || (work(), permit))
        .await
        .map_err(|_| ApiError::Internal)?;
    Ok((result?, permit))
}

async fn list_deliveries(
    State(state): State<AppState>,
    Path(workspace): Path<String>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Collection<crate::deliveries::DeliverySummary>>, ApiError> {
    let (offset, limit) = page(&query)?;
    if workspace != crate::read_model::WORKSPACE_ID {
        return Err(ReadModelError::NotFound.into());
    }
    let permit = inspection_permit(&state)?;
    let (catalog, permit) = inspect(permit, move || state.model.delivery_catalog()).await?;
    let total = catalog.total();
    let selected = catalog.page(offset, limit)?;
    let (items, _permit) = inspect(permit, move || selected.read()).await?;
    let next = offset.saturating_add(items.len());
    Ok(Json(Collection {
        schema: CONSOLE_SCHEMA_V1,
        items,
        offset,
        limit,
        total,
        next_offset: (next < total).then_some(next),
    }))
}

async fn delivery_review(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<crate::deliveries::DeliveryReview>, ApiError> {
    crate::deliveries::validate_delivery_id(&id)?;
    let permit = inspection_permit(&state)?;
    let (catalog, permit) = inspect(permit, move || state.model.delivery_catalog()).await?;
    let selected = catalog.select(&id)?;
    let (report, _permit) = inspect(permit, move || selected.read()).await?;
    Ok(Json(report))
}

async fn list_workspaces(
    State(state): State<AppState>,
) -> Result<Json<Collection<crate::read_model::WorkspaceSummary>>, ApiError> {
    inspect_json(state, move |model| model.workspaces()).await
}

async fn list_tapes(
    State(state): State<AppState>,
    Path(workspace_id): Path<String>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Collection<crate::read_model::TapeSummary>>, ApiError> {
    let (offset, limit) = page(&query)?;
    inspect_json(state, move |model| {
        model.tapes(&workspace_id, offset, limit)
    })
    .await
}

async fn tape_events(
    State(state): State<AppState>,
    Path(tape_id): Path<String>,
    Query(query): Query<PageQuery>,
) -> Result<Json<TapeEvents>, ApiError> {
    let (offset, limit) = page(&query)?;
    inspect_json(state, move |model| {
        model.tape_events(&tape_id, offset, limit)
    })
    .await
}

async fn tape_coverage(
    State(state): State<AppState>,
    Path(tape_id): Path<String>,
) -> Result<Json<crate::coverage::TapeCoverage>, ApiError> {
    inspect_json(state, move |model| model.tape_coverage(&tape_id)).await
}

fn packages_busy() -> ApiError {
    ApiError::Unavailable {
        code: "inspection_busy",
        message: "Package inspections are still busy. Retry after they finish.",
    }
}

async fn tape_packages(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<PageQuery>,
) -> Result<Json<crate::read_model::TapePackages>, ApiError> {
    let (offset, limit) = page(&query)?;
    let _reader = Arc::clone(&state.package_waiters)
        .try_acquire_owned()
        .map_err(|_| packages_busy())?;
    let key = id;
    let mut result = {
        let mut flights = state
            .package_flights
            .lock()
            .map_err(|_| ApiError::Internal)?;
        if let Some(existing) = flights.get(&key) {
            existing.clone()
        } else {
            // Canceled HTTP readers free their own slots without canceling other readers.
            // Limit distinct abandoned scans as well as the active HTTP population.
            if flights.len() >= MAX_PACKAGE_READERS {
                return Err(packages_busy());
            }
            let (sender, receiver) = tokio::sync::watch::channel(None);
            flights.insert(key.clone(), receiver.clone());
            let state = state.clone();
            tokio::spawn(async move {
                let value = prepare_package_snapshot(&state, &key).await;
                if let Ok(mut flights) = state.package_flights.lock() {
                    flights.remove(&key);
                }
                sender.send_replace(Some(value));
            });
            receiver
        }
    };
    result.changed().await.map_err(|_| ApiError::Internal)?;
    let observed = result
        .borrow_and_update()
        .clone()
        .ok_or(ApiError::Internal)?;
    let snapshot = observed?;
    let permit = wait_for_package_slot(&state.package_pages).await?;
    let (page, _permit) = inspect(permit, move || {
        state.model.read_tape_package_page(&snapshot, offset, limit)
    })
    .await?;
    Ok(Json(page))
}

async fn wait_for_package_slot(
    slots: &Arc<tokio::sync::Semaphore>,
) -> Result<tokio::sync::OwnedSemaphorePermit, ApiError> {
    tokio::time::timeout(
        std::time::Duration::from_millis(400),
        Arc::clone(slots).acquire_owned(),
    )
    .await
    .ok()
    .and_then(Result::ok)
    .ok_or_else(packages_busy)
}

async fn prepare_package_snapshot(state: &AppState, id: &str) -> PackageSnapshotResult {
    let permit = wait_for_package_slot(&state.inspections).await?;
    let id = id.to_owned();
    let model = state.model.clone();
    let (snapshot, _permit) = inspect(permit, move || model.prepare_tape_packages(&id)).await?;
    Ok(Arc::new(snapshot))
}

async fn skill_diff(
    State(state): State<AppState>,
    Path(skill_id): Path<String>,
) -> Result<Json<SkillDiff>, ApiError> {
    inspect_json(state, move |model| model.skill_diff(&skill_id)).await
}

async fn run_document(
    State(state): State<AppState>,
    Path(run_id): Path<String>,
) -> Result<Json<StoredDocument>, ApiError> {
    inspect_json(state, move |model| model.run(&run_id)).await
}

fn receipt_inspection_busy() -> ApiError {
    ApiError::Unavailable {
        code: "inspection_busy",
        message: "Filtered receipt searches are busy. Retry after they finish.",
    }
}

async fn list_receipts(
    State(state): State<AppState>,
    Query(query): Query<ReceiptQuery>,
) -> Result<Json<Collection<crate::read_model::ReceiptSummary>>, ApiError> {
    let (offset, limit) = page(&query.page)?;
    let status = query.status.unwrap_or_default();
    let skill_hash = query.skill_hash.unwrap_or_default();
    if !valid_receipt_filter(&status, &skill_hash) {
        return Err(ApiError::BadRequest {
            code: "invalid_receipt_filter",
            message: "Use a recorded Receipt status and up to 64 lowercase hexadecimal fingerprint characters",
        });
    }
    let filtered = !status.is_empty() || !skill_hash.is_empty();
    let _waiter = if !filtered {
        None
    } else {
        Some(
            Arc::clone(&state.receipt_waiters)
                .try_acquire_owned()
                .map_err(|_| receipt_inspection_busy())?,
        )
    };
    let permit = if filtered {
        // Use a separate queue for the shared index. Canceled requests release
        // their waiting slot, while the blocking filesystem read owns its permit.
        tokio::time::timeout(
            FILTERED_RECEIPT_WAIT,
            Arc::clone(&state.receipt_reader).acquire_owned(),
        )
        .await
        .map_err(|_| receipt_inspection_busy())?
        .map_err(|_| ApiError::Internal)?
    } else {
        inspection_permit(&state)?
    };
    let (result, _permit) = inspect(permit, move || {
        state
            .model
            .receipts_filtered(offset, limit, &status, &skill_hash)
    })
    .await?;
    Ok(Json(result))
}

async fn list_verify_attempts(
    State(state): State<AppState>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Collection<crate::read_model::VerifyAttemptView>>, ApiError> {
    let (offset, limit) = page(&query)?;
    inspect_json(state, move |model| model.verify_attempts(offset, limit)).await
}
async fn verify_attempt(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<crate::read_model::VerifyAttemptView>, ApiError> {
    inspect_json(state, move |model| model.verify_attempt(&id)).await
}

async fn compare_receipts(
    State(state): State<AppState>,
    Query(query): Query<ReceiptComparisonQuery>,
) -> Result<Json<crate::ReceiptComparison>, ApiError> {
    if query.before == query.after
        || [&query.before, &query.after]
            .iter()
            .any(|id| id.len() > 255 || crate::read_model::validate_id(id).is_err())
    {
        return Err(ApiError::BadRequest {
            code: "invalid_receipt_pair",
            message: "Choose two different saved Receipt filenames, not paths",
        });
    }
    inspect_json(state, move |model| {
        model.compare_receipts(&query.before, &query.after)
    })
    .await
}

async fn list_skills(
    State(state): State<AppState>,
    Query(query): Query<SkillQuery>,
) -> Result<Json<Collection<String>>, ApiError> {
    let (offset, limit) = page(&query.page)?;
    let search = query.q.unwrap_or_default();
    if search.chars().count() > 80 {
        return Err(ApiError::BadRequest {
            code: "invalid_skill_search",
            message: "Skill search must be at most 80 characters",
        });
    }
    inspect_json(state, move |model| model.skills(&search, offset, limit)).await
}

async fn receipt_document(
    State(state): State<AppState>,
    Path(receipt_id): Path<String>,
) -> Result<Json<StoredDocument>, ApiError> {
    inspect_json(state, move |model| model.receipt(&receipt_id)).await
}

async fn receipt_context(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, ApiError> {
    inspect_json(state, move |model| model.receipt_context(&id)).await
}

async fn run_events(
    State(state): State<AppState>,
    Path(run_id): Path<String>,
    headers: HeaderMap,
) -> Result<Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>>, ApiError> {
    let last_event_id = parse_last_event_id(&headers)?;
    // Queue short bursts separately from the eight buffered responses and two disk jobs.
    let busy = || ApiError::Unavailable {
        code: "inspection_busy",
        message: "Replay capacity reached. Retry after active inspections finish.",
    };
    let waiter = state
        .replay_waiters
        .clone()
        .try_acquire_owned()
        .map_err(|_| busy())?;
    let (admission, permit) = tokio::time::timeout(std::time::Duration::from_secs(1), async {
        let admission = state.replays.clone().acquire_owned().await?;
        let permit = state.inspections.clone().acquire_owned().await?;
        Ok::<_, tokio::sync::AcquireError>((admission, permit))
    })
    .await
    .map_err(|_| busy())?
    .map_err(|_| ApiError::Internal)?;
    drop(waiter);
    let ((batches, terminal, admission), _permit) = inspect(permit, move || {
        // Validate through EOF before returning HTTP 200. Retain compact JSON in
        // batches and release each batch as it drains, without prebuilding SSE frames.
        const BATCH: usize = 256;
        let mut batches = Vec::new();
        let mut batch = Vec::new();
        let last_sequence = state
            .model
            .visit_run_events(&run_id, last_event_id, |event| {
                batch.push((event.sequence, event.document.to_string().into_boxed_str()));
                if batch.len() == BATCH {
                    batches.push(std::mem::take(&mut batch));
                }
            })?;
        if !batch.is_empty() {
            batches.push(batch);
        }
        let terminal_sequence = match last_sequence {
            None => 0,
            Some(last) => last.checked_add(1).ok_or(ReadModelError::InvalidDocument)?,
        };
        let terminal = last_event_id
            .is_none_or(|last| last < terminal_sequence)
            .then(|| {
                Event::default()
                    .id(terminal_sequence.to_string())
                    .event("end")
                    .data(
                        json!({
                            "schema": "skilltape.dev/run-events/v1",
                            "status": "complete",
                            "last_sequence": last_sequence,
                        })
                        .to_string(),
                    )
            });
        Ok((batches, terminal, admission))
    })
    .await?;
    let events = batches.into_iter().flatten().map(|(sequence, payload)| {
        Event::default()
            .id(sequence.to_string())
            .event("run")
            .data(payload)
    });
    Ok(Sse::new(iter(events.chain(terminal).map(move |event| {
        let _keep_slot = &admission;
        Ok(event)
    }))))
}

async fn index(State(state): State<AppState>) -> Response {
    static_asset_bytes(state.static_root.as_deref(), "index.html").await
}

async fn static_asset(State(state): State<AppState>, Path(path): Path<String>) -> Response {
    static_asset_bytes(state.static_root.as_deref(), &path).await
}

async fn static_asset_bytes(root: Option<&std::path::Path>, relative: &str) -> Response {
    let Some(root) = root else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Some(path) = safe_static_path(root, relative) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    match tokio::fs::read(&path).await {
        Ok(bytes) => (
            [(header::CONTENT_TYPE, static_content_type(&path))],
            Body::from(bytes),
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

fn safe_static_path(root: &std::path::Path, relative: &str) -> Option<PathBuf> {
    let mut path = root.to_owned();
    for component in std::path::Path::new(relative).components() {
        match component {
            Component::Normal(value) => path.push(value),
            Component::CurDir => {}
            Component::RootDir | Component::ParentDir | Component::Prefix(_) => return None,
        }
    }
    let metadata = std::fs::symlink_metadata(&path).ok()?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return None;
    }
    let canonical = path.canonicalize().ok()?;
    if !canonical.starts_with(root) {
        return None;
    }
    Some(path)
}

fn static_content_type(path: &std::path::Path) -> &'static str {
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("css") => "text/css; charset=utf-8",
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("wasm") => "application/wasm",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        _ => "application/octet-stream",
    }
}

fn page(query: &PageQuery) -> Result<(usize, usize), ApiError> {
    let offset = parse_query_number(query.offset.as_deref(), "offset")?;
    let limit = parse_query_number(query.limit.as_deref(), "limit")?;
    normalize_page(offset, limit).map_err(|_| ApiError::BadRequest {
        code: "invalid_pagination",
        message: "offset must be non-negative and limit must be between 1 and 100",
    })
}

fn parse_query_number(value: Option<&str>, name: &'static str) -> Result<Option<usize>, ApiError> {
    match value {
        Some(value) => value
            .parse::<usize>()
            .map(Some)
            .map_err(|_| ApiError::BadRequest {
                code: "invalid_pagination",
                message: match name {
                    "offset" => "offset must be a non-negative integer",
                    _ => "limit must be a positive integer",
                },
            }),
        None => Ok(None),
    }
}

fn parse_last_event_id(headers: &HeaderMap) -> Result<Option<u64>, ApiError> {
    let Some(value) = headers.get("last-event-id") else {
        return Ok(None);
    };
    let value = value.to_str().map_err(|_| ApiError::BadRequest {
        code: "invalid_last_event_id",
        message: "Last-Event-ID must be an unsigned integer",
    })?;
    value
        .parse::<u64>()
        .map(Some)
        .map_err(|_| ApiError::BadRequest {
            code: "invalid_last_event_id",
            message: "Last-Event-ID must be an unsigned integer",
        })
}

#[cfg(test)]
mod inspection_tests {
    use super::*;

    #[tokio::test]
    async fn filesystem_reads_respect_the_same_inspection_limit() {
        let root = tempfile::TempDir::new().unwrap();
        let state = AppState {
            model: ConsoleReadModel::new(root.path()).unwrap(),
            static_root: None,
            inspections: Arc::new(tokio::sync::Semaphore::new(2)),
            receipt_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_FILTERED_RECEIPT_READERS)),
            receipt_reader: Arc::new(tokio::sync::Semaphore::new(1)),
            package_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_PACKAGE_READERS)),
            package_flights: Arc::default(),
            package_pages: Arc::new(tokio::sync::Semaphore::new(4)),
            replays: Arc::new(tokio::sync::Semaphore::new(8)),
            replay_waiters: Arc::new(tokio::sync::Semaphore::new(32)),
        };
        let _first = inspection_permit(&state).unwrap();
        let _second = inspection_permit(&state).unwrap();
        fn busy<T>(result: Result<T, ApiError>) {
            assert!(matches!(
                result,
                Err(ApiError::Unavailable {
                    code: "inspection_busy",
                    ..
                })
            ));
        }
        busy(list_workspaces(State(state.clone())).await);
        busy(
            list_tapes(
                State(state.clone()),
                Path("default".into()),
                Query(PageQuery::default()),
            )
            .await,
        );
        busy(skill_diff(State(state.clone()), Path("missing".into())).await);
        busy(run_document(State(state.clone()), Path("missing".into())).await);
        busy(receipt_document(State(state.clone()), Path("missing".into())).await);
        busy(
            tape_events(
                State(state),
                Path("missing".into()),
                Query(PageQuery::default()),
            )
            .await,
        );
    }

    #[tokio::test]
    async fn busy_inspections_do_not_build_a_queue() {
        let root = tempfile::TempDir::new().unwrap();
        let state = AppState {
            model: ConsoleReadModel::new(root.path()).unwrap(),
            static_root: None,
            inspections: Arc::new(tokio::sync::Semaphore::new(2)),
            receipt_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_FILTERED_RECEIPT_READERS)),
            receipt_reader: Arc::new(tokio::sync::Semaphore::new(1)),
            package_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_PACKAGE_READERS)),
            package_flights: Arc::default(),
            package_pages: Arc::new(tokio::sync::Semaphore::new(4)),
            replays: Arc::new(tokio::sync::Semaphore::new(8)),
            replay_waiters: Arc::new(tokio::sync::Semaphore::new(32)),
        };
        let first = inspection_permit(&state).unwrap();
        let second = inspection_permit(&state).unwrap();
        assert!(matches!(
            inspection_permit(&state),
            Err(ApiError::Unavailable {
                code: "inspection_busy",
                ..
            })
        ));
        drop(first);
        assert!(inspection_permit(&state).is_ok());
        drop(second);
    }

    #[tokio::test]
    async fn cancellation_keeps_the_slot_until_blocking_work_finishes() {
        let root = tempfile::TempDir::new().unwrap();
        let state = AppState {
            model: ConsoleReadModel::new(root.path()).unwrap(),
            static_root: None,
            inspections: Arc::new(tokio::sync::Semaphore::new(2)),
            receipt_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_FILTERED_RECEIPT_READERS)),
            receipt_reader: Arc::new(tokio::sync::Semaphore::new(1)),
            package_waiters: Arc::new(tokio::sync::Semaphore::new(MAX_PACKAGE_READERS)),
            package_flights: Arc::default(),
            package_pages: Arc::new(tokio::sync::Semaphore::new(4)),
            replays: Arc::new(tokio::sync::Semaphore::new(8)),
            replay_waiters: Arc::new(tokio::sync::Semaphore::new(32)),
        };
        let first = inspection_permit(&state).unwrap();
        let permit = inspection_permit(&state).unwrap();
        let (started, begun) = tokio::sync::oneshot::channel();
        let (finish, finished) = std::sync::mpsc::channel();
        let task = tokio::spawn(async move {
            inspect(permit, move || {
                started.send(()).unwrap();
                finished
                    .recv_timeout(std::time::Duration::from_secs(5))
                    .unwrap();
                Ok::<_, ReadModelError>(())
            })
            .await
        });
        begun.await.unwrap();
        task.abort();
        assert!(task.await.unwrap_err().is_cancelled());
        assert_eq!(state.inspections.available_permits(), 0);
        finish.send(()).unwrap();
        tokio::time::timeout(std::time::Duration::from_secs(2), async {
            while state.inspections.available_permits() != 1 {
                tokio::time::sleep(std::time::Duration::from_millis(5)).await;
            }
        })
        .await
        .unwrap();
        drop(first);
        assert_eq!(state.inspections.available_permits(), 2);
    }
}
