use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use rusqlite::{params, Connection};

use super::ReceiptSummary;

#[derive(Debug)]
pub(super) struct ReceiptIndex {
    db: Connection,
    stamps: BTreeMap<String, Option<String>>,
}

const FILTER: &str = " WHERE (?1='' OR (?1='unavailable' AND available=0)
    OR (available=1 AND status=?1)) AND (?2='' OR (available=1 AND substr(skill_hash,1,length(?2))=?2))";

fn stamp(path: &Path) -> Option<String> {
    let info = fs::symlink_metadata(path).ok()?;
    if !info.is_file() || info.file_type().is_symlink() {
        return None;
    }
    let modified = info
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?;
    let base = format!("{}:{}", info.len(), modified.as_nanos());
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        Some(format!(
            "{base}:{}:{}:{}:{}",
            info.dev(),
            info.ino(),
            info.ctime(),
            info.ctime_nsec()
        ))
    }
    #[cfg(not(unix))]
    {
        Some(format!("{base}:{:?}", info.created().ok()))
    }
}

impl ReceiptIndex {
    pub(super) fn new() -> rusqlite::Result<Self> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(
            "CREATE TABLE receipts(
            id TEXT PRIMARY KEY, available INTEGER NOT NULL, status TEXT,
            skill_hash TEXT, run_id TEXT, bytes TEXT, modified TEXT
        ); CREATE INDEX receipts_status_hash ON receipts(status,skill_hash,id)",
        )?;
        Ok(Self {
            db,
            stamps: BTreeMap::new(),
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) fn page(
        &mut self,
        root: &Path,
        ids: &BTreeSet<String>,
        offset: usize,
        limit: usize,
        status: &str,
        prefix: &str,
        read: impl Fn(&str) -> ReceiptSummary,
    ) -> rusqlite::Result<(Vec<ReceiptSummary>, usize)> {
        let next: BTreeMap<_, _> = ids
            .iter()
            .map(|id| {
                let current = stamp(&root.join(format!("{id}.json")));
                (id.clone(), current)
            })
            .collect();
        if next != self.stamps {
            let tx = self.db.transaction()?;
            for id in self.stamps.keys().filter(|id| !next.contains_key(*id)) {
                tx.execute("DELETE FROM receipts WHERE id=?1", params![id])?;
            }
            for (id, stamp) in &next {
                if self.stamps.get(id) == Some(stamp) && stamp.is_some() {
                    continue;
                }
                let row = read(id);
                tx.execute(
                    "INSERT OR REPLACE INTO receipts VALUES(?,?,?,?,?,?,?)",
                    params![
                        row.id,
                        row.metadata_state == "available",
                        row.status,
                        row.skill_hash,
                        row.run_id,
                        row.bytes.map(|value| value.to_string()),
                        row.modified_at_ms.map(|value| value.to_string()),
                    ],
                )?;
            }
            tx.commit()?;
            self.stamps = next;
        }
        let total: i64 = self.db.query_row(
            &format!("SELECT count(*) FROM receipts{FILTER}"),
            params![status, prefix],
            |row| row.get(0),
        )?;
        let mut query = self.db.prepare(&format!(
            "SELECT id,available,status,skill_hash,run_id,bytes,modified
            FROM receipts{FILTER} ORDER BY id LIMIT ?3 OFFSET ?4"
        ))?;
        let rows = query
            .query_map(
                params![status, prefix, limit as i64, offset as i64],
                |row| {
                    Ok(ReceiptSummary {
                        id: row.get(0)?,
                        metadata_state: if row.get::<_, bool>(1)? {
                            "available"
                        } else {
                            "unavailable"
                        },
                        status: row.get(2)?,
                        skill_hash: row.get(3)?,
                        run_id: row.get(4)?,
                        bytes: row
                            .get::<_, Option<String>>(5)?
                            .and_then(|value| value.parse().ok()),
                        modified_at_ms: row
                            .get::<_, Option<String>>(6)?
                            .and_then(|value| value.parse().ok()),
                    })
                },
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok((rows, total as usize))
    }
}
