use super::{fail, io, BatchState, BatchStatus, MAX_BATCH_ATTEMPTS, MAX_BATCH_CASES};

// Validate the entire selection under the lock after reconciliation, before
// creating snapshots or starting an attempt. Preserve the requested order.
pub(super) fn retry_cases(
    state: &BatchState,
    ids: &[String],
    expected: Option<u8>,
) -> io::Result<Vec<usize>> {
    if ids.is_empty() || ids.len() > MAX_BATCH_CASES {
        return Err(fail("invalid retry selection size"));
    }
    let mut indices = Vec::with_capacity(ids.len());
    for id in ids {
        let index = state
            .cases
            .iter()
            .position(|case| &case.id == id)
            .ok_or_else(|| fail("case does not exist"))?;
        if indices.contains(&index) {
            return Err(fail("duplicate retry case"));
        }
        let attempts = &state.cases[index].attempts;
        let last = attempts
            .last()
            .ok_or_else(|| fail("case has not run; use batch run"))?;
        if expected.is_some_and(|number| number != last.number) {
            return Err(fail("attempt changed; inspect the batch before retrying"));
        }
        if !matches!(last.status, BatchStatus::Failed | BatchStatus::Cancelled)
            || attempts.len() >= MAX_BATCH_ATTEMPTS
        {
            return Err(fail(
                "only known failed or cancelled cases with remaining attempts may retry",
            ));
        }
        indices.push(index);
    }
    Ok(indices)
}
