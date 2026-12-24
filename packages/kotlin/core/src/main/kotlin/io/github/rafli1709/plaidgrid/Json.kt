// SPDX-License-Identifier: MIT
// A small JSON reader and writer, so that a definition can come straight from a file or a server without another library.
// Objects become Map<String, Any?> in their order, lists List<Any?>, whole numbers Long and other numbers Double.

package io.github.rafli1709.plaidgrid

public object Json {
    /** Reads JSON text. Throws IllegalArgumentException, naming the place, when it is not JSON. */
    public fun parse(text: String): Any? {
        val r = Reader(text)
        val v = r.value(0)
        r.blanks()
        if (r.at < text.length) r.fail("something follows the end")
        return v
    }

    /** Writes values as JSON: text, numbers, true and false, null, lists and maps. */
    public fun write(value: Any?): String = StringBuilder().also { put(it, value) }.toString()

    private fun put(out: StringBuilder, v: Any?) {
        when (v) {
            null -> out.append("null")
            is String -> quote(out, v)
            is Boolean -> out.append(v)
            is Double, is Float -> {
                val d = (v as Number).toDouble()
                require(!d.isNaN() && !d.isInfinite()) { "JSON has no $d" }
                out.append(if (d == Math.floor(d) && Math.abs(d) < 1e15) d.toLong().toString() else d.toString())
            }
            is Number -> out.append(v.toString())
            is Map<*, *> -> {
                out.append('{')
                var first = true
                for ((k, x) in v) {
                    if (!first) out.append(',')
                    first = false
                    quote(out, k as String)
                    out.append(':')
                    put(out, x)
                }
                out.append('}')
            }
            is Iterable<*> -> {
                out.append('[')
                v.forEachIndexed { i, x ->
                    if (i > 0) out.append(',')
                    put(out, x)
                }
                out.append(']')
            }
            else -> throw IllegalArgumentException("JSON can't hold a " + v.javaClass.name)
        }
    }

    private fun quote(out: StringBuilder, s: String) {
        out.append('"')
        for (c in s) {
            when {
                c == '"' -> out.append("\\\"")
                c == '\\' -> out.append("\\\\")
                c == '\n' -> out.append("\\n")
                c == '\r' -> out.append("\\r")
                c == '\t' -> out.append("\\t")
                c < ' ' || c == '\u2028' || c == '\u2029' -> out.append("\\u").append(c.code.toString(16).padStart(4, '0'))
                else -> out.append(c)
            }
        }
        out.append('"')
    }

    private class Reader(val s: String) {
        var at = 0

        fun fail(why: String): Nothing = throw IllegalArgumentException("not JSON at character $at: $why")

        fun blanks() {
            while (at < s.length && (s[at] == ' ' || s[at] == '\n' || s[at] == '\r' || s[at] == '\t')) at++
        }

        fun value(depth: Int): Any? {
            if (depth > 200) fail("nested too deep")
            blanks()
            if (at >= s.length) fail("the text ends too early")
            return when (val c = s[at]) {
                '{' -> obj(depth)
                '[' -> list(depth)
                '"' -> string()
                't' -> word("true", true)
                'f' -> word("false", false)
                'n' -> word("null", null)
                else -> if (c == '-' || c in '0'..'9') number() else fail("unexpected $c")
            }
        }

        private fun word(w: String, v: Any?): Any? {
            if (!s.startsWith(w, at)) fail("unexpected ${s[at]}")
            at += w.length
            return v
        }

        private fun obj(depth: Int): Map<String, Any?> {
            val out = LinkedHashMap<String, Any?>()
            at++
            blanks()
            if (at < s.length && s[at] == '}') {
                at++
                return out
            }
            while (true) {
                blanks()
                if (at >= s.length || s[at] != '"') fail("a name in quotes is needed")
                val k = string()
                blanks()
                if (at >= s.length || s[at] != ':') fail("a colon is needed")
                at++
                out[k] = value(depth + 1)
                if (!more('}')) return out
            }
        }

        private fun list(depth: Int): List<Any?> {
            val out = ArrayList<Any?>()
            at++
            blanks()
            if (at < s.length && s[at] == ']') {
                at++
                return out
            }
            while (true) {
                out.add(value(depth + 1))
                if (!more(']')) return out
            }
        }

        private fun more(end: Char): Boolean {
            blanks()
            if (at >= s.length || (s[at] != ',' && s[at] != end)) fail("a comma or $end is needed")
            return s[at++] == ','
        }

        private fun string(): String {
            val out = StringBuilder()
            at++
            while (true) {
                if (at >= s.length) fail("a text has no end")
                val c = s[at++]
                when {
                    c == '"' -> return out.toString()
                    c < ' ' -> fail("a control character in a text")
                    c != '\\' -> out.append(c)
                    else -> {
                        if (at >= s.length) fail("a text has no end")
                        when (val e = s[at++]) {
                            '"', '\\', '/' -> out.append(e)
                            'b' -> out.append('\b')
                            'f' -> out.append('\u000c')
                            'n' -> out.append('\n')
                            'r' -> out.append('\r')
                            't' -> out.append('\t')
                            'u' -> {
                                val hex = if (at + 4 <= s.length) s.substring(at, at + 4) else ""
                                if (hex.length != 4 || !hex.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) fail("four hex digits are needed")
                                out.append(hex.toInt(16).toChar())
                                at += 4
                            }
                            else -> fail("unknown sign after a backslash")
                        }
                    }
                }
            }
        }

        private fun number(): Number {
            val m = NUMBER.find(s, at)
            if (m == null || m.range.first != at) fail("not a number")
            at += m.value.length
            return (if (m.value.all { it == '-' || it in '0'..'9' }) m.value.toLongOrNull() else null) ?: m.value.toDouble()
        }
    }

    private val NUMBER = Regex("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")
}
