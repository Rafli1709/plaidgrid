<?php
// SPDX-License-Identifier: MIT
// The demo's PHP server, for PHP's built-in web server: `npm run demo:php` builds the demo and runs
// php -S 127.0.0.1:5174 -t demo/build demo/php/router.php. It answers the same address as the Node server:
//   /api/invoices   the PHP adapter's JSON for the web table (choose "Real server" on the demo page)
//   /printed        a plain PHP page that prints the table and its pager itself, with no JavaScript
// Everything else is a file of the built demo. The 133 invoices go into an SQLite database in memory on each request.

declare(strict_types=1);

require __DIR__ . '/../../packages/php/autoload.php';

use Plaidgrid\Table;

$build = __DIR__ . '/../build';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if ($path !== '/api/invoices' && $path !== '/printed') {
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

// /printed: a page past the end shows the last page, as the web table does.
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
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<!-- SPDX-License-Identifier: MIT -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>plaidgrid demo: a table PHP prints</title>
  <link rel="stylesheet" href="plaidgrid.css">
  <link rel="stylesheet" href="demo.css">
</head>
<body>
  <header>
    <h1>plaidgrid demo: a table PHP prints</h1>
    <p>This page has no JavaScript. PHP reads the address with the plaidgrid adapter, asks SQLite for one page and prints the
      table and its pager. <a href="/">The web table</a> can ask the same adapter for JSON instead.</p>
  </header>
  <main>
    <form method="get" class="settings">
      <label>Search <input type="search" name="q" value="<?= $e($query->search()) ?>" maxlength="100"></label>
      <fieldset class="choice"><legend>Status</legend>
        <?php foreach (['draft', 'sent', 'paid', 'late'] as $status): ?>
          <label><input type="checkbox" name="status" value="<?= $status ?>"<?= in_array($status, $wanted, true) ? ' checked' : '' ?>> <?= $status ?></label>
        <?php endforeach ?>
      </fieldset>
      <button type="submit">Show</button>
    </form>
    <?php if ($query->problems() !== []): ?>
      <p role="status">Left out of the address: <?= $e(implode(', ', array_map(static fn (array $p): string => $p['param'] . ' (' . $p['reason'] . ')', $query->problems()))) ?></p>
    <?php endif ?>
    <table class="pg-table">
      <caption>Invoices <?= $pager['from'] ?>–<?= $pager['to'] ?> of <?= $pager['total'] ?></caption>
      <thead><tr>
        <?php foreach (['no' => 'Invoice', 'client' => 'Client', 'status' => 'Status', 'issued' => 'Issued', 'due' => 'Due', 'amount' => 'Amount'] as $id => $title): ?>
          <th scope="col" data-pg-col="<?= $id ?>"><?= $title ?></th>
        <?php endforeach ?>
      </tr></thead>
      <tbody>
        <?php foreach ($query->respond($rows, $total)['rows'] as $row): ?>
          <tr data-pg-id="<?= $e($row['no']) ?>">
            <th scope="row"><?= $e($row['no']) ?></th>
            <td><?= $e($row['client']) ?></td>
            <td><?= $e($row['status']) ?></td>
            <td><?= $e($row['issued']) ?></td>
            <td><?= $e($row['due']) ?></td>
            <td data-pg-value="<?= $e($row['amount']) ?>" style="text-align: end">Rp <?= number_format((float) $row['amount'], 0, ',', '.') ?></td>
          </tr>
        <?php endforeach ?>
      </tbody>
    </table>
    <nav aria-label="Pages">
      <?php foreach ($pager['window'] as $n): ?>
        <?php if ($n === '…'): ?>…
        <?php elseif ($n === $pager['page']): ?><strong aria-current="page"><?= $n ?></strong>
        <?php else: ?><a href="<?= $e($link($n)) ?>"><?= $n ?></a>
        <?php endif ?>
      <?php endforeach ?>
    </nav>
  </main>
</body>
</html>
<?php
return true;
