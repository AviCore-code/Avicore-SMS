# AviCore SMS Functional Audit — v7.2

Date: 2026-08-14

## Verified and hardened in this release

- One authoritative 5 x 5 risk calculation is used by report entry, legacy risk helpers and the executive dashboard.
- Risk input validation rejects values outside 1–5 instead of silently producing a misleading score.
- Workflow transitions are explicitly guarded: Gate Keeper → Investigation → CAPA → Effectiveness Check → Closed.
- Rejected reports may close at Gate Keeper; ineffective corrective action returns to CAPA.
- Concurrent status updates are detected by matching both report ID and prior status.
- CAPA cannot enter effectiveness review without at least one action and all actions completed.
- Report details support both current and legacy database field names.
- Investigation, review and CAPA pages now surface operational errors instead of creating unhandled promises.
- Automated tests cover the full risk matrix, threshold boundaries, invalid input, permitted transitions, prohibited status skipping and the CAPA completion gate.

## iQSMS / SafetyManager365 public-capability gap analysis

The comparison is conceptual and based only on public ASQS materials. No proprietary code, private workflow or visual design is copied.

| Capability | AviCore SMS v7.2 | Recommended next increment |
| --- | --- | --- |
| Occurrence reporting | Available, including offline queue and AI assistance | Add anonymous/confidential access rules and mandatory-report export templates |
| Investigation | Root cause form and controlled hand-off | Add structured Annex 13 sections, investigator assignment and recommendation tracking |
| CAPA | Owner, due date, completion and effectiveness gate | Store verification evidence, residual risk and management acceptance |
| Risk management | Initial 5 x 5 scoring | Add hazard/risk register, controls, consequences and control-effectiveness monitoring |
| Safety assurance | Dashboard and overdue CAPA | Add SPIs, alert thresholds, safety objectives and management-of-change workflow |
| Quality/compliance | Not yet implemented | Add audit programme, checklist library, findings and regulation cross-reference |
| Mobile/offline | Offline report foundation exists | Add offline audit/checklist sync and conflict resolution tests |
| Analytics/AI | Report analysis assistant exists | Add governed trend detection with human validation, explainability and audit trail |

## Critical database control gap

The legacy `supabase/schema.sql` grants broad read/update access to authenticated users. Front-end role routing is not a security boundary. Production must receive role-aware Row Level Security policies and database-side workflow validation before external operational use.

The reviewed migration is staged at `supabase/v7_2_security_workflow.sql`. It has intentionally not been executed against production.

## Release acceptance commands

```text
npm run test
npm run build
npm run verify
```

## Operational acceptance still required

- Run role-by-role user acceptance testing against a non-production Supabase project.
- Validate the organisation-approved risk matrix and definitions with the Safety Manager.
- Test loss/recovery of network during create, upload and sync.
- Verify audit logs, retention, backup/restore and mandatory-report exports.
- Conduct security/RLS penetration tests before production approval.
