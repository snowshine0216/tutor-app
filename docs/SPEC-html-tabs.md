# Custom HTML tabs V1

## Parent workflow

In 家长 → 设置 → 自定义标签, enter a 标签名称, select one HTML 文件 and press 添加标签.
Show the saved name and filename with 替换 and 删除 actions. Keep controls usable on a 390 px phone.
Allow one upload at a time. Report success and errors beside the controls and prevent repeat submissions while saving.
A replacement changes only the file and filename. Canceling the picker or a deletion keeps the current version.
Ask for confirmation naming the tab before deleting it.

## Navigation and persistence

Place the named tabs in creation order before 家长 in the existing scrollable row.
Open the selected file below the navigation at a stable /html?id=… URL. Keep the app navigation available.
Store files in SQLite so other devices see changes on reload. Fetch only metadata for navigation.
Show a friendly message for a deleted or unavailable file. Loading failures must leave built-in tabs usable.

## File contract

Accept one trusted, self-contained UTF-8 .html or .htm file up to 2 MiB. Reject empty or binary input.
Trim names and require 1–20 characters, unique among custom and built-in tabs.
Validate on the server. Invalid input must leave existing tabs intact.
Return HTML as JSON data. Render only inside a sandboxed iframe with inline CSS and scripts allowed,
no same-origin privileges, no parent navigation, and a restrictive policy blocking remote subresources.
Explain the single-file limitation in Settings. Folder uploads and external assets are outside this version.

See [acceptance tasks](../tasks/todo-html-tabs.md).
