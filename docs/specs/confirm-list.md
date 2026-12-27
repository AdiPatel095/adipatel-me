# Confirm list

Generated from `src/content.rs`. Regenerate this file with `cargo run --release -- confirm-list --write`.

## Copy marked for confirmation

| Page | Exact copy | Source |
| --- | --- | --- |
| /#funnel | A screening engine has to decide whether an incoming name is an entity on a master list. | src/content.rs:526 |
| /#funnel | The same entity gets written many ways, so simple matching raises alerts that aren't real. | src/content.rs:527 |
| /#pipeline | Data-loading jobs each handled scheduling, failure and cancellation in their own way. | src/content.rs:535 |
| /#pipeline | I proposed one reusable framework, got it approved and built it. | src/content.rs:536 |
| /#rules-engine | Administrators test a rule with a dry run before switching it on. | src/content.rs:544 |
| /#rules-engine | Keyword screening took minutes, which made dry runs impractical. | src/content.rs:545 |
| /projects/citadel-ops/#decisions | Desired state, not commands. | src/content.rs:790 |
| /projects/citadel-ops/#decisions | The stored state says what should exist, and the reconciler makes it so again after any failure. | src/content.rs:791 |
| /#builds | One React app runs on iPhone, iPad and Mac. A Node.js service stores the budget in SQLite. | src/content.rs:978 |
| /#process | I built this site in six stages. At each stage, an agent passes a written brief to the next session. | src/content.rs:1108 |

## Assumed skills

| Page | Skill | Timeline row | Source |
| --- | --- | --- | --- |
| /#record | JavaScript | Wells Fargo (Software Engineer III (Full-Stack)) | src/content.rs:307 |
| /#record | SQL | Domino's (Backend Developer) | src/content.rs:315 |
| /#record | Node.js | UNC Charlotte (Coding Bootcamp) | src/content.rs:338 |
| /#record | REST | Wells Fargo (Software Engineer III (Full-Stack)) | src/content.rs:346 |
| /#record | REST | Citadel Ops (Project) | src/content.rs:346 |
| /#record | Cloud SQL | Citadel Ops (Project) | src/content.rs:398 |
| /#record | Cloud Build | Citadel Ops (Project) | src/content.rs:400 |
| /#record | Instruction design | Citadel Ops (Project) | src/content.rs:415 |
| /#record | CI/CD | Citadel Ops (Project) | src/content.rs:443 |

## Builds excerpts

### Ledger

Page `/#ledger`. File shown `server/src/lea.ts`, lines 260–276, kept in `web/excerpts/ledger.txt`.
Switch `show_excerpt: true` at `src/content.rs:991`.

```typescript
/** Validates every change against the current data, then applies them in one go. */
export function applyChanges(db: Db, changes: Changes, now = Date.now()): { applied: number; records: Envelope[] } {
  const current = new Map(all(db).map((e) => [`${e.type}:${e.id}`, e]));
  const records: Envelope[] = [];
  let stamp = now;
  for (const u of changes.upsert) {
    if (!RECORD_TYPES.includes(u?.type)) throw new LeaError(`unknown record type ${String(u?.type)}`);
    const id = u.type === 'settings' ? 'settings' : typeof u.id === 'string' && u.id ? u.id : randomUUID();
    const existing = current.get(`${u.type}:${id}`);
    if (u.id && !existing && u.type !== 'settings') throw new LeaError(`no ${u.type} with id ${u.id}; omit id to create one`);
    const data = buildRecord(u.type, id, existing?.data, u.data ?? {});
    // Always newer than the stored copy, so back-to-back changes in the same millisecond still win.
    stamp = Math.max(stamp + 1, (existing?.updatedAt ?? 0) + 1);
    const e: Envelope = { type: u.type, id, data, updatedAt: stamp, deleted: false };
    current.set(`${u.type}:${id}`, e);
    records.push(e);
  }
```

### Session Atlas

Page `/#session-atlas`. File shown `ClaudeAnalyzer.go`, lines 33–50, kept in `web/excerpts/session-atlas.txt`.
Switch `show_excerpt: true` at `src/content.rs:1014`.

```go
func selectClaudeSnapshots(path string, data *sessionRecords, winners map[string]claudeSnapshot) {
	for index, entry := range data.records {
		record := entry.(claudeSessionRecord)
		id := strings.TrimSpace(record.RequestID)
		if record.Type != "assistant" || id == "" || record.Message.Usage == nil || strings.EqualFold(record.Message.Model, "<synthetic>") {
			continue
		}
		stamp, err := time.Parse(time.RFC3339Nano, record.Timestamp)
		usage := record.Message.Usage.usage()
		if err != nil || usage.InputTokens+usage.OutputTokens == 0 {
			continue
		}
		old, exists := winners[id]
		if !exists || stamp.After(old.timestamp) || (stamp.Equal(old.timestamp) && path == old.path) {
			winners[id] = claudeSnapshot{path, index, stamp}
		}
	}
}
```

### BRW

Page `/#brw`. File shown `src/cdp/discovery.ts`, lines 12–18, kept in `web/excerpts/brw.txt`.
Switch `show_excerpt: true` at `src/content.rs:1037`.

```typescript
export function isBrowserWsUrl(url: unknown, port: number): url is string {
  if (typeof url !== 'string') return false;
  const ws = URL.parse(url);
  return ws !== null && ws.origin === `ws://${CDP_HOST}:${port}`
    && ws.username === '' && ws.password === '' && ws.search === '' && ws.hash === ''
    && ws.pathname.startsWith(BROWSER_PATH) && ws.pathname.length > BROWSER_PATH.length;
}
```

### Agent skills

Page `/#agent-skills`. File shown `tools/skills_sync.py`, lines 409–425, kept in `web/excerpts/agent-skills.txt`.
Switch `show_excerpt: true` at `src/content.rs:1060`.

```python
    for name in sorted(names or candidates):
        repo_hash = skill_hash(repo[name]) if name in repo else None
        edited = {}
        for location, path in candidates[name].items():
            digest = skill_hash(path)
            if digest != repo_hash:
                edited.setdefault(digest, []).append((location, path))
        if not edited:
            continue
        if len(edited) > 1:
            claude_hash, agents_hash = edited
            print(
                "CONFLICT  %s: the claude copy (%s) and the agents copy (%s) are different edits; not collected"
                % (name, claude_hash[:12], agents_hash[:12])
            )
            conflicts += 1
            continue
```

## Builds statuses

| Page | Build | Status | Source |
| --- | --- | --- | --- |
| /#ledger | Ledger | In use | src/content.rs:974 |
| /#session-atlas | Session Atlas | In use | src/content.rs:998 |
| /#brw | BRW | In use | src/content.rs:1021 |
| /#agent-skills | Agent skills | In use | src/content.rs:1044 |

## Session Atlas and the Builds timeline start

| Page | Entry | Start | Source |
| --- | --- | --- | --- |
| /#session-atlas | Session Atlas | Jul 2026 | src/content.rs:999 |
| /#record | Builds timeline | Jul 2026 to now (2026-07) | src/content.rs:153 |
