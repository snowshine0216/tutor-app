# Custom HTML tabs V1

1. Use the existing failing settings API tests and J9 journey as the contract for [the spec](../docs/SPEC-html-tabs.md).
2. Append a SQLite migration and expose list, add, read, replace and delete through JSON routes under /api/html-tabs. Preserve IDs across replacements and avoid ID reuse.
3. Share metadata between the header and Settings. Render a sandboxed viewer only for the selected ID.
4. Update the J9 guide and feature index, regenerate qa/feature-map.yaml and run focused API and browser acceptance checks on temporary data. For publication, use the repository selection. T173 requires full verification and independent grading because it changes the database schema and QA files.
