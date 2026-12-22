<?php
// SPDX-License-Identifier: MIT
// The demo's PHP server, for PHP's built-in web server: `npm run demo:php` builds the demo and runs
// php -S 127.0.0.1:5174 -t demo/build demo/php/router.php. It answers the same address as the Node server:
//   /api/invoices   the PHP adapter's JSON for the web table (choose "Real server" on the demo page)
//   /printed        a plain PHP page that prints the table and its pager itself, with no JavaScript
//   /enhanced       the same printed page plus a script: enhance() takes it over while PHP keeps the paging (/api/invoices)
// Everything else is a file of the built demo. The 133 invoices go into an SQLite database in memory on each request.

declare(strict_types=1);

require __DIR__ . '/../../packages/php/autoload.php';

use Plaidgrid\Table;

$build = __DIR__ . '/../build';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if ($path !== '/api/invoices' && $path !== '/printed' && $path !== '/enhanced') {
    return false; // a file of the built demo
}

$table = Table::fromJson(file_get_contents($build . '/invoices.table.json'));
$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('CREATE TABLE invoices (no TEXT PRIMARY KEY, client TEXT, status TEXT, issued TEXT, due TEXT, amount NUMERIC, monthly INTEGER, note TEXT)');
$insert = $db->prepare('INSERT INTO invoices VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
foreach (json_decode(file_get_contents($build . '/invoices.json'), true, 512, JSON_THROW_ON_ERROR) as $i) {
    $insert->execute([$i['no'], $i['client'], $i['status'], $i['issued'], $i['due'], $i['amount'], $i['monthly'] ? 1 : 0, $i['note'] === '' ? null : $i['note']]);
}

// The page's own work: read the query, count, fetch one page. The raw query string keeps repeated names.
$query = $table->read($_SERVER['QUERY_STRING'] ?? '');
$sql = $query->sql('sqlite');
$where = $sql->where() !== '' ? ' WHERE ' . $sql->where() : '';
$count = $db->prepare('SELECT COUNT(*) FROM invoices' . $where);
$count->execute($sql->values());
$total = (int) $count->fetchColumn();
$select = $db->prepare('SELECT no, client, status, issued, due, amount, monthly, note FROM invoices' . $where
    . ' ORDER BY ' . $sql->orderBy() . ' LIMIT ' . $sql->limit() . ' OFFSET ' . $sql->offset());
$select->execute($sql->values());
$rows = $select->fetchAll(PDO::FETCH_ASSOC);

if ($path === '/api/invoices') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($query->respond($rows, $total), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    return true;
}

// /printed and /enhanced: a page past the end shows the last page, as the web table does.
$pager = $query->pagination($total);
if ($pager['page'] !== $query->page()) {
    $query = $query->withPage($pager['page']);
    $sql = $query->sql('sqlite');
    $select = $db->prepare('SELECT no, client, status, issued, due, amount, monthly, note FROM invoices' . $where
        . ' ORDER BY ' . $sql->orderBy() . ' LIMIT ' . $sql->limit() . ' OFFSET ' . $sql->offset());
    $select->execute($sql->values());
    $rows = $select->fetchAll(PDO::FETCH_ASSOC);
}
$e = static fn (string $text): string => htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$link = static fn (int $page): string => '?' . $query->withPage($page)->toQuery();
$wanted = (array) ($query->filter('status') ?? []);
$labels = ['draft' => 'Draft', 'sent' => 'Sent', 'paid' => 'Paid', 'late' => 'Late'];
$enhanced = $path === '/enhanced';
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<!-- SPDX-License-Identifier: MIT -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>plaidgrid demo: <?= $enhanced ? 'a printed table the web table takes over' : 'a table PHP prints' ?></title>
  <link rel="stylesheet" href="plaidgrid.css">
  <link rel="stylesheet" href="demo.css">
</head>
<body>
  <header>
    <?php if ($enhanced): ?>
      <h1>plaidgrid demo: a printed table the web table takes over</h1>
      <p>PHP prints this table, its search form and its pager, as on <a href="/printed">the page with no JavaScript</a>. Then
        a script hands it to the web table with enhance(): sorting, search, filters, the pager and Show more ask the PHP adapter
        for JSON, one page at a time, and the page PHP printed is shown without asking for it again. With JavaScript off, or if
        a load fails, the printed page and its links still work.</p>
    <?php else: ?>
      <h1>plaidgrid demo: a table PHP prints</h1>
      <p>This page has no JavaScript. PHP reads the address with the plaidgrid adapter, asks SQLite for one page and prints the
        table and its pager. <a href="/enhanced">The same page with the web table taking over</a>, or <a href="/">the web
        table</a> asking the same adapter for JSON.</p>
    <?php endif ?>
  </header>
  <main>
    <form method="get" class="settings" data-pg-for="invoices">
      <label>Search <input type="search" name="q" value="<?= $e($query->search()) ?>" maxlength="100"></label>
      <fieldset class="choice"><legend>Status</legend>
        <?php foreach ($labels as $status => $label): ?>
          <label><input type="checkbox" name="status" value="<?= $status ?>"<?= in_array($status, $wanted, true) ? ' checked' : '' ?>> <?= $label ?></label>
        <?php endforeach ?>
      </fieldset>
      <button type="submit">Show</button>
    </form>
    <?php if ($query->problems() !== []): ?>
      <p role="status">Left out of the address: <?= $e(implode(', ', array_map(static fn (array $p): string => $p['param'] . ' (' . $p['reason'] . ')', $query->problems()))) ?></p>
    <?php endif ?>
    <table class="printed" id="invoices" <?= $query->enhanceAttributes($total, '/api/invoices') ?>>
      <caption>Invoices <?= $pager['from'] ?>–<?= $pager['to'] ?> of <?= $pager['total'] ?></caption>
      <thead><tr>
        <?php foreach (['no' => 'Invoice', 'client' => 'Client', 'status' => 'Status', 'issued' => 'Issued', 'due' => 'Due', 'amount' => 'Amount', 'monthly' => 'Monthly', 'note' => 'Note'] as $id => $title): ?>
          <th scope="col" data-pg-col="<?= $id ?>"><?= $title ?></th>
        <?php endforeach ?>
      </tr></thead>
      <tbody>
        <?php foreach ($query->respond($rows, $total)['rows'] as $row): ?>
          <tr data-pg-id="<?= $e($row['no']) ?>">
            <th scope="row"><?= $e($row['no']) ?></th>
            <td><?= $e($row['client']) ?></td>
            <td data-pg-value="<?= $e($row['status']) ?>"><span class="badge badge-<?= $e($row['status']) ?>"><?= $e($labels[$row['status']] ?? $row['status']) ?></span></td>
            <td><?= $e($row['issued']) ?></td>
            <td><?= $e($row['due']) ?></td>
            <td data-pg-value="<?= $e($row['amount']) ?>" style="text-align: end">Rp <?= number_format((float) $row['amount'], 0, ',', '.') ?></td>
            <td data-pg-value="<?= $row['monthly'] ? 'true' : 'false' ?>"><?= $row['monthly'] ? 'Yes' : 'No' ?></td>
            <td><?= $e((string) ($row['note'] ?? '')) ?></td>
          </tr>
        <?php endforeach ?>
      </tbody>
    </table>
    <nav aria-label="Pages" class="printed-pager" data-pg-for="invoices">
      <?php foreach ($pager['window'] as $n): ?>
        <?php if ($n === '…'): ?>…
        <?php elseif ($n === $pager['page']): ?><strong aria-current="page"><?= $n ?></strong>
        <?php else: ?><a href="<?= $e($link($n)) ?>"><?= $n ?></a>
        <?php endif ?>
      <?php endforeach ?>
    </nav>
  </main>
  <?php if ($enhanced): ?><script type="module" src="enhanced.js"></script><?php endif ?>
</body>
</html>
<?php
return true;
