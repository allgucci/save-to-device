# Security policy

Please report vulnerabilities privately through GitHub's private vulnerability reporting on this repository (Security tab → Report a vulnerability), not in public issues.

Scope notes: the library runs in the browser, makes only the requests you configure (`url`, `fetchInit`), never sends data elsewhere, and keeps loaded files in memory until `release()`. File names are sanitised before downloads.
