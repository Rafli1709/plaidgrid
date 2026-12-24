// SPDX-License-Identifier: MIT
// @plaidgrid/server: the Node adapter. It reads the table query, checks every value and gives the pieces of a SQL statement for
// MySQL, PostgreSQL and SQLite. It does not depend on a web framework or a database driver.

export { readQuery, sqlPieces, readEdit, updateSql, respond, pagination, enhanceAttributes, escapeLike } from './server.ts';
export type { Dialect, Pagination, ServerEdit, ServerQuery, SqlOptions, SqlPieces, UpdatePieces } from './server.ts';
