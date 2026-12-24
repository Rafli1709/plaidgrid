// SPDX-License-Identifier: MIT
// What only Android has: the phone's own order of texts, the same ICU rules that browsers use.

package io.github.rafli1709.plaidgrid.compose

import android.icu.text.Collator
import android.icu.text.RuleBasedCollator
import java.util.Locale

/** Capitals and accents do not count, and numbers inside text go by their value: Item 2 before Item 10. */
internal fun textOrder(locale: Locale): Comparator<String> {
    val collator = Collator.getInstance(locale)
    collator.strength = Collator.PRIMARY
    (collator as? RuleBasedCollator)?.numericCollation = true
    return Comparator { a, b -> collator.compare(a, b) }
}
