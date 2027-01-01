// SPDX-License-Identifier: MIT
// Text helpers shared by reading, matching and writing. Every rule here is the same in every adapter and the reference.

package io.github.rafli1709.plaidgrid

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.text.Normalizer

private fun isBlankSign(c: Char): Boolean = c == ' ' || c in '\t'..'\r'

/** Trims only the ASCII blanks (space, tab, LF, VT, FF, CR), the same set in every language that reads the query. */
internal fun trimAscii(text: String): String = text.trim { isBlankSign(it) }

/** The number of characters (code points), not UTF-16 units. */
internal fun charCount(text: String): Int = text.codePointCount(0, text.length)

/** True when the text has no lone surrogate, so it can be written as UTF-8. */
internal fun isWellFormed(text: String): Boolean {
    var i = 0
    while (i < text.length) {
        if (text[i].isLowSurrogate()) return false
        if (text[i].isHighSurrogate()) {
            if (i + 1 >= text.length || !text[i + 1].isLowSurrogate()) return false
            i++
        }
        i++
    }
    return true
}

/** Lower case with accents taken off (é matches e), for search, contains and starts in memory. */
internal fun fold(text: String): String {
    if (text.all { it <= '\u007f' }) return text.lowercase()
    return Normalizer.normalize(text, Normalizer.Form.NFD).filter { it !in '\u0300'..'\u036f' }.lowercase()
}

/** Decodes one part of a query: + is a space, %XX a byte; the bytes must be valid UTF-8 with no U+0000, which PostgreSQL cannot hold in a text. Else null. */
internal fun decodePart(part: String): String? = decoded(part)?.takeIf { '\u0000' !in it }

private fun decoded(part: String): String? {
    if ('%' !in part) return part.replace('+', ' ').takeIf { isWellFormed(it) }
    val bytes = ByteArrayOutputStream(part.length)
    var i = 0
    while (i < part.length) {
        val c = part[i]
        if (c == '%') {
            val hi = Character.digit(part.getOrElse(i + 1) { ' ' }, 16)
            val lo = Character.digit(part.getOrElse(i + 2) { ' ' }, 16)
            if (hi < 0 || lo < 0 || part[i + 1] > '\u007f' || part[i + 2] > '\u007f') return null
            bytes.write(hi * 16 + lo)
            i += 3
        } else {
            val n = Character.charCount(part.codePointAt(i))
            val piece = if (c == '+') " " else part.substring(i, i + n)
            if (!isWellFormed(piece)) return null
            bytes.write(piece.toByteArray())
            i += n
        }
    }
    val decoder = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
    return try {
        decoder.decode(ByteBuffer.wrap(bytes.toByteArray())).toString()
    } catch (_: CharacterCodingException) {
        null
    }
}

/** Percent-encodes everything but the unreserved signs of RFC 3986 (A-Z a-z 0-9 - . _ ~), with capital hex digits. */
internal fun encodePart(text: String): String {
    val hex = "0123456789ABCDEF"
    val out = StringBuilder(text.length)
    for (b in text.toByteArray()) {
        val c = b.toInt() and 0xff
        val sign = c.toChar()
        if (sign in 'A'..'Z' || sign in 'a'..'z' || sign in '0'..'9' || sign in "-._~") out.append(sign)
        else out.append('%').append(hex[c shr 4]).append(hex[c and 15])
    }
    return out.toString()
}
