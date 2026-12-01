# Verify multiple input sets with resumable batches

Current source builds add a private, local batch workspace. Published v0.4.1
downloads are unchanged. Review the Skill and its permissions before preparing
the batch. Preparation copies bounded Skill/input snapshots and executes nothing.

```json
{
  "schema": "skilltape.dev/batch-plan/v1",
  "skill": "skill",
  "cases": [
    {"id": "north", "input": "inputs/north", "expected_files": ["outputs/report.json"]},
    {"id": "south", "input": "inputs/south", "expected_files": ["outputs/report.json"]}
  ]
}
```

Paths are relative to this plan's folder and cannot contain `..` sequences,
links or absolute paths. A case may also declare `expected_hashes` with the same
`PATH=SHA256` syntax as `verify --expect-sha256`. The output workspace must be new
and outside the source Skill and input folders.

```sh
skilltape batch prepare materials/batch.json --output batch-workspace
skilltape batch run batch-workspace --yes --json
skilltape batch inspect batch-workspace --json
skilltape console --workspace batch-workspace --open
```

Cases run serially through the existing verifier, sandbox and output assertions.
Each attempt gets a separate Receipt, run context and, when successful, a
no-overwrite delivery. Console's batch page links current and earlier attempts;
it issues read requests only. Inspect the linked delivery to check actual files.

Running the batch again executes only pending cases. A failed or cancelled case
needs an explicit retry. A corrected input folder creates a new frozen snapshot;
the prior input, failure evidence and all successful attempts remain unchanged.

```sh
skilltape batch retry batch-workspace --case south --input corrected-south --yes
```

Without `--input`, a retry uses the existing frozen input. Changed frozen
materials or saved evidence block continuation. Unknown/interrupted outcomes do
not automatically retry: `batch reconcile WORKSPACE` reads complete, bound saved
evidence and recovers its recorded state when possible. Missing or inconsistent
evidence stays unconfirmed and requires inspection; it cannot become success.
Do not edit the journal to make it pass or rerun unknown work to replace it.

The source protocol permits 16 cases, 3 attempts per case and 256 KiB per plan or
journal. Frozen Skill/inputs share 128 MiB and 10,000-file ceilings. Admission
reserves 66 MiB for the next delivery within a 256 MiB retained-output budget.
This is an admission check, not an operating-system disk quota: an exceptional
assembly failure may retain additional private material for inspection and stops
the batch. Individual execution/delivery limits remain in force. No old result
is deleted to recover capacity. Larger programs require explicit retention design.

Exit 0 means a completed batch, successful preparation or read operation; exit 3
means known incomplete/failed verification, and exit 5 means cancellation. Invalid
or unsafe materials, capacity failures and blocked unknown outcomes return 2 with
a diagnostic. Input snapshots may contain private business files: keep the private
workspace protected. Summaries omit raw file contents, command output and original
absolute paths. Integrity hashes do not authenticate an author or prove business
acceptance; review the actual declared checks and use a SkillSync contract when
business acceptance is required.

The workflow borrows declaration, isolated queue and explicit continuation ideas
from [DVC experiment queues](https://doc.dvc.org/command-reference/exp/run), examined
at [treeverse/dvc@56e5982](https://github.com/treeverse/dvc/tree/56e59829512ff134aa269099a2099587b810b4dd)
(Apache-2.0). Implementation reuses SkillTape's own verifier and delivery format;
no DVC code, runtime, dependency or remote service is included.


## Review one case at a time

The source Console presents a case queue next to the selected case's evidence.
Cases needing attention open first; select **Review** to inspect another case.
Only that case's detail is mounted. The attention filter keeps the complete
batch counts visible, and earlier attempts remain available in the selected
case's history. A changed evidence binding offers inspection, never a retry
recommendation. Running and unconfirmed outcomes require reconciliation.

The endpoint label describes configuration, not connection health. Unknown
Console links show a recovery page. **Skip to content** focuses the current
view without changing its route. The Export guide prepares a command for the
chosen target and optional saved Receipt; it does not execute it.

This source update applies Hallmark and Impeccable's task-first hierarchy and
Interface Design's consistent controls. It retains the read-only API contract,
16-case/3-attempt limits, saved receipts and physical-file checks. It does not
replace the published v0.4.1 assets or claim a new release.

## Check a changed Skill against the same cases

After the original run has confirmed outcomes, prepare a separate workspace
using its saved inputs and exact assertions. Repeat `--case` to pick several
cases, or omit it to include the full batch. Preparation executes nothing.

```sh
skilltape batch regression old-batch --skill revised-skill --output new-batch
skilltape batch run new-batch --yes
skilltape batch compare-regression old-batch new-batch
```

Comparison checks input, assertion, executor, platform and limit bindings, validates saved Receipts and
returns the candidate Receipt ID, first failed step and first failed assertion when present.
The JSON lists baseline size, compared cases and cases left unverified. Exit 3 means a
previously successful case failed, exit 2 also covers incomplete coverage, and exit 0
means full coverage without a newly failing case. Existing failures remain visible
under `known_failures`. Open the candidate workspace
in Console to review its linked steps or failed assertions.

## Saved receipt filtering

Filtering saved receipts by status or Skill fingerprint uses a disposable
in-memory SQLite index. The original receipt files remain authoritative.
The API checks file identity, refreshes changed summaries, and removes deleted
entries before returning a page. Reopening the console rebuilds the index on
the next filtered query. If the index cannot be used, the route falls back to
the bounded receipt reader.

A separate queue admits up to 24 filtered searches, with one filesystem reader
and a one-second queue deadline. The queue can return retryable 503 responses
when those bounds are reached. It does not share admission with tape replay
or unfiltered receipt browsing.
