// SPDX-License-Identifier: MIT
// Every text the table shows. English and Indonesian ship; extend Texts or IndonesianTexts to change some or to add a language.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.runtime.Immutable
import io.github.rafli1709.plaidgrid.EditCode
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.Op
import java.util.Locale

/** The words in English, and what every other language overrides. Numbers come already formatted. */
@Immutable
public open class Texts {
    public open val search: String get() = "Search"
    public open val sortedAscending: String get() = "sorted ascending"
    public open val sortedDescending: String get() = "sorted descending"

    /** Follows a sorted header, for the second and third sort column. */
    public open fun sortOrder(n: Int): String = "sort $n"
    public open fun selectRow(label: String): String = "Select $label"
    public open val selectPage: String get() = "Select all rows on this page"
    public open val selectShown: String get() = "Select all shown"
    public open fun shown(from: String, to: String, total: String): String = "$from–$to of $total"

    /** Under the cards, such as "40 of 133". */
    public open fun shownOf(count: String, total: String): String = "$count of $total"
    public open fun selected(count: String): String = "$count selected"
    public open val empty: String get() = "No matching rows"
    public open val loading: String get() = "Loading…"
    public open val error: String get() = "The rows could not be loaded."
    public open val retry: String get() = "Try again"
    public open val previous: String get() = "Previous page"
    public open val next: String get() = "Next page"
    public open fun page(n: String): String = "Page $n"
    public open val perPage: String get() = "Rows per page"
    public open val showMore: String get() = "Show more"
    public open val more: String get() = "More"
    public open fun selectAllMatching(total: String): String = "Select all $total matching rows"
    public open fun allSelected(total: String): String = "All $total matching rows are selected."
    public open val clearSelection: String get() = "Clear selection"
    public open val filters: String get() = "Filters"
    public open fun filtersOn(count: Int): String = "Filters ($count)"

    /** The label of one filter field, from its column's title and operator. */
    public open fun filter(title: String, op: Op): String = title + when (op) {
        Op.EQ, Op.IN -> ""
        Op.GT -> " above"
        Op.GTE -> " from"
        Op.LT -> " below"
        Op.LTE -> " to"
        Op.CONTAINS -> " contains"
        Op.STARTS -> " starts with"
    }

    /** Under a filter that holds something it cannot use. */
    public open val wrongFilter: String get() = "This can’t be used here"
    public open val apply: String get() = "Apply"
    public open val reset: String get() = "Reset"
    public open val any: String get() = "Any"
    public open val yes: String get() = "Yes"
    public open val no: String get() = "No"
    public open val columns: String get() = "Columns"

    /** The handle that drags a column to another place. A screen reader offers [moveUp] and [moveDown] on it. */
    public open fun move(title: String): String = "Move $title"
    public open fun moveUp(title: String): String = "Move $title up"
    public open fun moveDown(title: String): String = "Move $title down"

    /** The pin of a column, which is on while the column stays in place as the table scrolls sideways. */
    public open fun pin(title: String): String = "Pin $title"
    public open val sort: String get() = "Sort"
    public open val ascending: String get() = "Ascending"
    public open val descending: String get() = "Descending"
    public open val defaultOrder: String get() = "Default order"
    public open fun pickDate(label: String): String = "Choose a date: $label"
    public open val clear: String get() = "Clear"
    public open val close: String get() = "Close"
    public open val done: String get() = "Done"

    /** The pencil of a cell, from its column's title and what names its row. */
    public open fun edit(column: String, row: String): String = "Edit $column of $row"

    /** The pencil of a card, and the title of its sheet. */
    public open fun editRow(row: String): String = "Edit $row"
    public open val save: String get() = "Save"
    public open val cancel: String get() = "Cancel"

    /** Read out after a change is saved. */
    public open val saved: String get() = "Saved"

    /** The choice that empties a cell. */
    public open val noValue: String get() = "(none)"

    /** Under a field with a value it cannot take. [example] is a number as the locale writes it. */
    public open fun editError(code: EditCode, kind: Kind, example: String): String = when (code) {
        EditCode.REQUIRED -> "This cannot be empty."
        EditCode.TOO_LONG -> "This is too long."
        EditCode.NOT_ALLOWED -> "Choose one of the listed values."
        EditCode.NOT_EDITABLE -> "This cannot be changed."
        EditCode.NOT_FOUND -> "This row is no longer there."
        EditCode.SAVE_FAILED -> "The change could not be saved."
        EditCode.BAD_VALUE -> when (kind) {
            Kind.INT -> "Enter a whole number, such as $example."
            Kind.DECIMAL -> "Enter a number, such as $example."
            Kind.DATE -> "Enter a date."
            else -> "This value cannot be used."
        }
    }
}

/** The words in Indonesian. */
public open class IndonesianTexts : Texts() {
    override val search: String get() = "Cari"
    override val sortedAscending: String get() = "urut naik"
    override val sortedDescending: String get() = "urut turun"
    override fun sortOrder(n: Int): String = "urutan ke-$n"
    override fun selectRow(label: String): String = "Pilih $label"
    override val selectPage: String get() = "Pilih semua baris di halaman ini"
    override val selectShown: String get() = "Pilih semua yang tampil"
    override fun shown(from: String, to: String, total: String): String = "$from–$to dari $total"
    override fun shownOf(count: String, total: String): String = "$count dari $total"
    override fun selected(count: String): String = "$count dipilih"
    override val empty: String get() = "Tidak ada baris yang cocok"
    override val loading: String get() = "Memuat…"
    override val error: String get() = "Baris tidak dapat dimuat."
    override val retry: String get() = "Coba lagi"
    override val previous: String get() = "Halaman sebelumnya"
    override val next: String get() = "Halaman berikutnya"
    override fun page(n: String): String = "Halaman $n"
    override val perPage: String get() = "Baris per halaman"
    override val showMore: String get() = "Tampilkan lagi"
    override val more: String get() = "Selengkapnya"
    override fun selectAllMatching(total: String): String = "Pilih semua $total baris yang cocok"
    override fun allSelected(total: String): String = "Semua $total baris yang cocok sudah dipilih."
    override val clearSelection: String get() = "Hapus pilihan"
    override val filters: String get() = "Filter"
    override fun filtersOn(count: Int): String = "Filter ($count)"
    override fun filter(title: String, op: Op): String = title + when (op) {
        Op.EQ, Op.IN -> ""
        Op.GT -> " di atas"
        Op.GTE -> " dari"
        Op.LT -> " di bawah"
        Op.LTE -> " sampai"
        Op.CONTAINS -> " berisi"
        Op.STARTS -> " diawali"
    }
    override val wrongFilter: String get() = "Isian ini tidak bisa dipakai"
    override val apply: String get() = "Terapkan"
    override val reset: String get() = "Atur ulang"
    override val any: String get() = "Semua"
    override val yes: String get() = "Ya"
    override val no: String get() = "Tidak"
    override val columns: String get() = "Kolom"
    override fun move(title: String): String = "Geser $title"
    override fun moveUp(title: String): String = "Geser $title ke atas"
    override fun moveDown(title: String): String = "Geser $title ke bawah"
    override fun pin(title: String): String = "Sematkan $title"
    override val sort: String get() = "Urutkan"
    override val ascending: String get() = "Naik"
    override val descending: String get() = "Turun"
    override val defaultOrder: String get() = "Urutan bawaan"
    override fun pickDate(label: String): String = "Pilih tanggal: $label"
    override val clear: String get() = "Kosongkan"
    override val close: String get() = "Tutup"
    override val done: String get() = "Selesai"
    override fun edit(column: String, row: String): String = "Ubah $column milik $row"
    override fun editRow(row: String): String = "Ubah $row"
    override val save: String get() = "Simpan"
    override val cancel: String get() = "Batal"
    override val saved: String get() = "Tersimpan"
    override val noValue: String get() = "(kosong)"
    override fun editError(code: EditCode, kind: Kind, example: String): String = when (code) {
        EditCode.REQUIRED -> "Tidak boleh kosong."
        EditCode.TOO_LONG -> "Terlalu panjang."
        EditCode.NOT_ALLOWED -> "Pilih salah satu nilai yang tersedia."
        EditCode.NOT_EDITABLE -> "Ini tidak dapat diubah."
        EditCode.NOT_FOUND -> "Baris ini sudah tidak ada."
        EditCode.SAVE_FAILED -> "Perubahan tidak dapat disimpan."
        EditCode.BAD_VALUE -> when (kind) {
            Kind.INT -> "Isi bilangan bulat, misalnya $example."
            Kind.DECIMAL -> "Isi angka, misalnya $example."
            Kind.DATE -> "Isi tanggal."
            else -> "Nilai ini tidak dapat dipakai."
        }
    }
}

private val english = Texts()
private val indonesian = IndonesianTexts()

/** The words for a locale: Indonesian for Indonesian, English otherwise. */
public fun textsFor(locale: Locale): Texts = if (locale.toLanguageTag().substringBefore('-').let { it == "id" || it == "in" }) indonesian else english
