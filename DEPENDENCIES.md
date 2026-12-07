# Dependency and License Manifest (E8)

This document records the third-party dependencies, tarball distribution sources, and licenses for the BrightSide Car Wash Admin Dashboard, complying with Audit Criterion **E8** and resolving Audit Finding **F-14 (C12, E6)**.

---

## Non-Registry Tarball Dependencies (E6 / E8)

The following dependencies are installed from vendor tarball distributions rather than the public npm registry:

### 1. `xlsx` (SheetJS Community Edition)

| Property | Details |
|---|---|
| **Package** | `xlsx` |
| **Version** | `0.20.3` |
| **Distribution Source** | `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` |
| **Dependency Specification** | `"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"` |
| **Integrity Checksum** | `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==` |
| **License** | **Apache-2.0** (Permissive Open Source License) |
| **License Document** | [Apache-2.0 License](https://www.apache.org/licenses/LICENSE-2.0) |
| **Vendor / Maintainer** | SheetJS LLC (https://sheetjs.com) |
| **Usage Scope** | Client-side export helper in `src/lib/excel-export.ts` (`exportToExcel`) for generating sanitized `.xlsx` and `.csv` files for leads, transaction reports, and member activity exports. |

#### Supply Chain and Security Triage (Issue #146 / Finding X-5)
- **Background**: The npm registry version of `xlsx` was permanently discontinued at `0.18.5` by the maintainers in May 2022. Version `0.18.5` carries two published Common Vulnerabilities and Exposures (CVEs):
  - **CVE-2023-30533** (Prototype Pollution)
  - **CVE-2024-22363** (Regular Expression Denial of Service / ReDoS)
- **Remediation**: SheetJS LLC officially distributes patched, maintained versions via `cdn.sheetjs.com`. Installing `xlsx` directly from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` eliminates both CVEs.
- **Verification**: Verified in `pnpm-lock.yaml` and protected by automated regression tests in `src/lib/excel-export.test.ts`.

---

## Package Manager and Lockfile Policy (C12)

- **Single Canonical Lockfile**: `pnpm-lock.yaml` is the single source of truth for all dependency installations across development, continuous integration (`.github/workflows/ci.yml`), container builds (`Dockerfile`) and Vercel (`vercel.json` runs `corepack enable && pnpm install --frozen-lockfile`).
- **Elimination of Conflicting Lockfiles**: `package-lock.json` has been deleted and is listed in `.gitignore` to prevent non-deterministic dependency tree drift between developer environments and CI.
- **Pinned Package Manager Specification**: `"packageManager": "pnpm@11.28.8"` is configured in `package.json`; Corepack uses exactly this version.
