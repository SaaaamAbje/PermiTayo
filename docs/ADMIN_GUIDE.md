# PermiTayo Administrator Guide

## 1. User & Role Management (`/dashboard/admin/users`)
- All public registrations start as `applicant`.
- Search users by name or email, promote staff roles (`bplo_personnel`, `department_personnel`, `department_head`, `administrator`), update account status (`active`, `inactive`, `suspended`), and assign staff to active departments.

## 2. Departments & External Agencies (`/dashboard/admin/departments`)
- Create municipal offices or external reviewing agencies (mark external agencies such as BFP using the **External agency** checkbox).
- Activate only offices participating in permit reviews. Inactive departments cannot receive staff or routing assignments.

## 3. Permit Requirements & Routing Rules
- **Permit Requirements (`/dashboard/admin/requirements`):** Configure required documents, accepted MIME types (`.pdf`, `.jpg`, `.png`), max file size, and instructions per permit type. Seeded sample requirements start inactive.
- **Routing Rules (`/dashboard/admin/routing-rules`):** Map permit types, optional business categories, and employee thresholds to departments with sequential (`1, 2, ...`) or parallel (same sequence number) stages.

## 4. Municipal Knowledge Base & AI Monitoring
- **Knowledge Base (`/dashboard/admin/knowledge-base`):** Upload `.pdf`/`.txt`/`.md` files or author manual articles → click **Process & embed** → review chunks → click **Approve & publish**. Only `published` sources are searchable by the applicant AI assistant.
- **AI Monitoring (`/dashboard/admin/ai`):** Inspect immutable logs of AI agent runs, tool executions, and RAG retrievals.

## 5. Analytics, Reports & Audit Log
- **Analytics & Reports (`/dashboard/admin/analytics`):** Filter system-wide metrics, view Recharts visualizations, compare internal vs. external department performance (calendar days), and export CSV, PDF, or print reports.
- **Audit Log (`/dashboard/admin/audit`):** Read-only chronological trail of all significant system events.
