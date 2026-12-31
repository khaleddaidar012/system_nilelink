/**
 * MOB-057 — Compact Public Legal Links Strip (`privacy-policy` · `terms` · `data-deletion`).
 *
 * Used across public screens (Guest Home, Sign In, Register Company) so users can open
 * all localized Arabic/English legal documents before signing in, with clean return navigation.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { AppText } from "./AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  LEGAL_DOCUMENTS,
  LEGAL_PAGE_KEYS,
  type LegalPageKey,
} from "../../portal/legalPagesCore"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface LegalLinksFooterProps {
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onOpenLegalPage: (page: LegalPageKey) => void
}

export function LegalLinksFooter({
  locale,
  resolvedTheme,
  onOpenLegalPage,
}: LegalLinksFooterProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"

  return (
    <View
      style={[
        styles.wrap,
        {
          flexDirection: rtl ? "row-reverse" : "row",
          borderTopColor: palette.border,
        },
      ]}
      accessibilityLabel={ar ? "الروابط القانونية" : "Legal links"}
    >
      {LEGAL_PAGE_KEYS.map((page) => {
        const def = LEGAL_DOCUMENTS[page]
        const label = ar ? def.ar[0] : def.en[0]
        return (
          <Pressable
            key={page}
            accessibilityRole="link"
            onPress={() => onOpenLegalPage(page)}
            style={[
              styles.chip,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontWeight: "600", fontSize: 11.5 }}
            >
              {label}
            </AppText>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingTop: 12,
    paddingBottom: 6,
    borderTopWidth: 1,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
})
