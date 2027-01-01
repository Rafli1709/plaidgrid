# Security

Please report a security problem privately, through "Report a vulnerability" on the repository's Security tab on GitHub, not in a public issue. Include what an attacker can do, the steps or a test that shows it, and the version.

Things that count: anything that lets a visitor's input reach SQL text, run script through cell content, or get past a table definition's limits (columns, filters, `allowed` values, page sizes), and CSV cells that a spreadsheet would run as a formula.

What was checked so far, what was found, and what was not checked: [Security, and what was checked](docs/security.md).

Only the newest release gets fixes while plaidgrid is at 0.x.
