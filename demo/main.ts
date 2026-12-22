// SPDX-License-Identifier: MIT
// The demo: an invoices page with search, sort, filters, a pager and selection, in English or Indonesian, from rows in memory
// from a stand-in server that answers slowly and can fail on purpose, or from a real server at /api/invoices: the Node adapter
// with `npm run demo`, or the PHP adapter with `npm run demo:php`. Below 640 px the table turns into cards; a frame beside the
// wide table shows the same page at phone width (index.html?view=phone, which shows the table alone).

import { createTable, defineTable, localRows, remoteRows } from '@plaidgrid/core';
import type { ServerResponse } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import type { Mounted } from '@plaidgrid/dom';
import { invoicesSpec, makeInvoices } from './invoices.ts';
import type { Invoice } from './invoices.ts';

type Lang = 'en' | 'id';

const spec = defineTable(invoicesSpec);
const invoices = makeInvoices();

const STATUS: Record<Lang, Record<string, string>> = {
  en: { draft: 'Draft', sent: 'Sent', paid: 'Paid', late: 'Late' },
  id: { draft: 'Draf', sent: 'Terkirim', paid: 'Lunas', late: 'Terlambat' },
};

const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    title: 'plaidgrid demo: invoices',
    intro: '133 invented invoices in the plaidgrid web table. Try the search box, the column headers (Shift-click adds a second sort), the filters, the check boxes and the pager. The address keeps the view, so Back undoes a change. Below 640 px wide the same table turns into cards, as in the phone-sized frame.',
    settings: 'Demo settings',
    lang: 'Language',
    layout: 'Layout',
    auto: 'By width',
    table: 'Table',
    cards: 'Cards',
    phone: 'The same page at phone width',
    frame: 'The invoices table at phone width',
    data: 'Data',
    local: 'Rows in the page',
    server: 'Stand-in server (slow on purpose)',
    api: 'Real server on this computer (npm run demo or demo:php)',
    fail: 'Make the next server load fail',
    csv: 'Download the matching rows as CSV',
    picked: 'Show the selection',
    caption: 'Invoices',
    opened: 'Opened ',
    none: 'Nothing is selected.',
  },
  id: {
    title: 'Demo plaidgrid: faktur',
    intro: '133 faktur karangan di tabel web plaidgrid. Coba kotak cari, judul kolom (Shift-klik menambah urutan kedua), filter, kotak centang dan halaman. Alamat menyimpan tampilan, jadi tombol Kembali membatalkan perubahan. Di bawah lebar 640 px tabel yang sama menjadi kartu, seperti di bingkai seukuran ponsel.',
    settings: 'Pengaturan demo',
    lang: 'Bahasa',
    layout: 'Tata letak',
    auto: 'Menurut lebar',
    table: 'Tabel',
    cards: 'Kartu',
    phone: 'Halaman yang sama selebar ponsel',
    frame: 'Tabel faktur selebar ponsel',
    data: 'Data',
    local: 'Baris di halaman',
    server: 'Server tiruan (sengaja lambat)',
    api: 'Server asli di komputer ini (npm run demo atau demo:php)',
    fail: 'Gagalkan muatan server berikutnya',
    csv: 'Unduh baris yang cocok sebagai CSV',
    picked: 'Tampilkan pilihan',
    caption: 'Faktur',
    opened: 'Dibuka ',
    none: 'Tidak ada yang dipilih.',
  },
};

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const host = $<HTMLDivElement>('invoices');
const langSelect = $<HTMLSelectElement>('lang');
const layoutSelect = $<HTMLSelectElement>('layout');
const phoneFrame = $<HTMLIFrameElement>('phone-frame');
const failBox = $<HTMLInputElement>('fail');
const said = $<HTMLParagraphElement>('said');
const picked = $<HTMLPreElement>('picked');

const params = new URLSearchParams(location.search);
const inFrame = params.get('view') === 'phone';
let lang: Lang = params.get('lang') === 'id' ? 'id' : 'en';
let data: 'local' | 'server' | 'api' = params.get('data') === 'server' ? 'server' : params.get('data') === 'api' ? 'api' : 'local';
let layoutChoice: 'auto' | 'table' | 'cards' = 'auto';
if (inFrame) document.body.classList.add('in-frame');
let ui: Mounted<Invoice> | null = null;

/** A server stand-in: it answers a query the way the Node and PHP adapters will, after 400 ms. */
function standIn(query: string, signal: AbortSignal | undefined): Promise<ServerResponse<Invoice>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (failBox.checked) {
        failBox.checked = false;
        reject(new Error('The demo server failed on purpose.'));
        return;
      }
      const answer = createTable<Invoice>({ spec, source: localRows(invoices), query });
      const v = answer.view();
      resolve({ v: 1, rows: v.rows.map((r) => r.row), total: v.total, page: v.page, perPage: v.perPage, ignored: v.problems });
      answer.destroy();
    }, 400);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    });
  });
}

/** The real server: the Node or PHP adapter answering at /api/invoices on the same address as this page. */
async function realServer(query: string, signal: AbortSignal | undefined): Promise<ServerResponse<Invoice>> {
  if (failBox.checked) {
    failBox.checked = false;
    throw new Error('The demo server failed on purpose.');
  }
  const answer = await fetch('api/invoices?' + query, { signal, headers: { accept: 'application/json' } });
  if (!answer.ok) throw new Error('The server answered ' + answer.status + '.');
  return answer.json();
}

function badge(text: string, value: unknown): HTMLElement {
  const b = document.createElement('span');
  b.className = 'badge badge-' + String(value);
  b.textContent = text;
  return b;
}

function build(): void {
  const t = TEXT[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-text]'))) el.textContent = t[el.dataset.text as string];
  failBox.disabled = data === 'local';
  phoneFrame.title = t.frame;
  // the frame shows this same page alone, with the same language and data; it is left empty inside a frame
  const src = inFrame ? '' : 'index.html?view=phone&lang=' + lang + '&data=' + data;
  if (src && phoneFrame.getAttribute('src') !== src) phoneFrame.setAttribute('src', src);
  const layout = ui ? ui.table.getState() : null;
  if (ui) {
    ui.destroy();
    ui.table.destroy();
  }
  const table = createTable<Invoice>({
    spec,
    source: data === 'server' ? remoteRows({ load: standIn }) : data === 'api' ? remoteRows({ load: realServer }) : localRows(invoices),
    locale: lang === 'id' ? 'id-ID' : 'en-US',
  });
  if (layout) table.setState(layout);
  ui = mount(host, table, {
    caption: t.caption,
    messages: lang,
    locale: lang === 'id' ? 'id-ID' : 'en-US',
    syncUrl: true,
    valueLabels: { status: STATUS[lang] },
    render: { status: (cell) => badge(STATUS[lang][cell.text] ?? cell.text, cell.value) },
    onRowActivate: (row) => (said.textContent = t.opened + row.id),
    layout: layoutChoice,
    cardHeading: 2, // the page's own heading is the h1 above
  });
}

langSelect.value = lang;
for (const radio of Array.from(document.querySelectorAll<HTMLInputElement>('input[name="data"]'))) radio.checked = radio.value === data;
layoutSelect.addEventListener('change', () => {
  layoutChoice = layoutSelect.value === 'table' ? 'table' : layoutSelect.value === 'cards' ? 'cards' : 'auto';
  build();
});
langSelect.addEventListener('change', () => {
  lang = langSelect.value === 'id' ? 'id' : 'en';
  build();
});
for (const radio of Array.from(document.querySelectorAll<HTMLInputElement>('input[name="data"]'))) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    data = radio.value === 'server' ? 'server' : radio.value === 'api' ? 'api' : 'local';
    build();
  });
}
$('csv').addEventListener('click', async () => {
  if (!ui) return;
  const text = await ui.table.exportCsv({ rows: 'matching', bom: true });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  link.download = 'invoices.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$('show').addEventListener('click', () => {
  if (!ui) return;
  const s = ui.table.getSelection();
  picked.hidden = false;
  picked.textContent = !s.allMatching && s.ids.length === 0 ? TEXT[lang].none : JSON.stringify(s, null, 2);
});

build();
