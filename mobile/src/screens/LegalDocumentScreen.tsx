/**
 * MOB-057 — Mobile-Native Public Legal Document Screen (`privacy-policy`, `terms`, `data-deletion`).
 *
 * Guarantees:
 * - Supports all 6 official website v1.0 localized paths (`/ar|en/privacy-policy`,
 *   `/ar|en/terms`, `/ar|en/data-deletion`) with instant AR/EN & Light/Dark switching.
 * - Preserves clean Back navigation to the exact calling screen (Settings, Guest Home,
 *   Sign In, Register, or Delete Account).
 * - Strictly separates Data Deletion INSTRUCTIONS (`data-deletion` — public guide & email draft)
 *   from authenticated In-App Account Deletion EXECUTION (`portal_delete_account` / MOB-040)!
 */

import React, { useMemo, useState } from "react"
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import {
  buildDataDeletionEmailDraft,
  buildPublicLegalPageUrl,
  describeDataDeletionSeparation,
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_PAGE_KEYS,
  type LegalPageKey,
} from "../portal/legalPagesCore"
import { enforceLatinNumerals } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface LegalDocumentScreenProps {
  baseUrl: string
  activePage: LegalPageKey
  onSelectPage: (page: LegalPageKey) => void
  isAuthenticated: boolean
  onOpenDeleteAccount?: () => void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
}

export function LegalDocumentScreen({
  baseUrl,
  activePage,
  onSelectPage,
  isAuthenticated,
  onOpenDeleteAccount,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
}: LegalDocumentScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDir = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)

  const doc = LEGAL_DOCUMENTS[activePage]
  const [title, description] = doc[locale]
  const officialUrl = useMemo(
    () => buildPublicLegalPageUrl(baseUrl, locale, activePage),
    [activePage, baseUrl, locale],
  )
  const emailDraft = useMemo(() => buildDataDeletionEmailDraft(locale), [locale])
  const separation = useMemo(() => describeDataDeletionSeparation(locale), [locale])

  const nextPage =
    LEGAL_PAGE_KEYS[(LEGAL_PAGE_KEYS.indexOf(activePage) + 1) % LEGAL_PAGE_KEYS.length]!

  const handleCopyEmail = async () => {
    try {
      const nav = (
        globalThis as unknown as {
          navigator?: { clipboard?: { writeText?: (text: string) => Promise<void> } }
        }
      ).navigator
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(LEGAL_CONTACT_EMAIL)
        setCopyFeedback(ar ? "تم نسخ البريد الإلكتروني" : "Email copied")
        return
      }
      setCopyFeedback(ar ? `انسخ البريد: ${LEGAL_CONTACT_EMAIL}` : `Copy: ${LEGAL_CONTACT_EMAIL}`)
    } catch {
      setCopyFeedback(
        ar ? "حدّد البريد وانسخه يدويًا" : "Select the email address and copy it manually",
      )
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar with Back, Title, Language & Theme Switchers */}
      <View
        style={[
          styles.header,
          {
            flexDirection: rowDir,
            borderBottomColor: palette.border,
            backgroundColor: palette.canvas,
          },
        ]}
      >
        <View style={[styles.headerLead, { flexDirection: rowDir }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "رجوع" : "Back"}
            onPress={onBack}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={rtl ? "arrow-right" : "arrow-left"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
            <AppText
              variant="title"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {ar ? "المعلومات القانونية" : "Legal Information"}
            </AppText>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {title}
            </AppText>
          </View>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDir }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "تغيير اللغة" : "Switch language"}
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "تغيير المظهر" : "Switch theme"}
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={17}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* 3-Tab Legal Document Switcher (privacy-policy / terms / data-deletion) */}
      <View
        style={[
          styles.tabsBar,
          {
            flexDirection: rowDir,
            backgroundColor: palette.surface,
            borderBottomColor: palette.border,
          },
        ]}
      >
        {LEGAL_PAGE_KEYS.map((key) => {
          const active = key === activePage
          const tabDef = LEGAL_DOCUMENTS[key]
          const iconName =
            key === "privacy-policy"
              ? "shield-check"
              : key === "terms"
                ? "file-text"
                : "trash-2"
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => {
                setCopyFeedback(null)
                onSelectPage(key)
              }}
              style={[
                styles.tabChip,
                {
                  flexDirection: rowDir,
                  backgroundColor: active ? palette.accent : palette.card,
                  borderColor: active ? palette.accent : palette.borderStrong,
                },
              ]}
            >
              <AppIcon
                name={iconName}
                size={13}
                color={active ? "#ffffff" : palette.textSecondary}
              />
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={{
                  color: active ? "#ffffff" : palette.textPrimary,
                  fontWeight: active ? "700" : "600",
                  fontSize: 11.5,
                }}
              >
                {ar ? tabDef.shortLabelAr : tabDef.shortLabelEn}
              </AppText>
            </Pressable>
          )
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Obsidian Hero Card */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: resolvedTheme === "dark" ? "#1e1c1a" : "#161616" },
          ]}
        >
          <View style={[styles.heroTopRow, { flexDirection: rowDir }]}>
            <StatusBadge
              label={`/${locale}/${activePage}`}
              tone="info"
              locale="en"
              resolvedTheme="dark"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openURL(officialUrl).catch(() => {})}
              style={[styles.webOpenBtn, { flexDirection: rowDir }]}
            >
              <AppIcon name="external-link" size={13} color="#f2eee6" />
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme="dark"
                style={{ color: "#f2eee6", fontWeight: "700", fontSize: 11 }}
              >
                {ar ? "فتح على الموقع" : "Open on Web"}
              </AppText>
            </Pressable>
          </View>

          <AppText
            variant="h1"
            locale={locale}
            resolvedTheme="dark"
            align={textAlign}
            style={{ color: "#f2eee6" }}
          >
            {title}
          </AppText>
          <AppText
            variant="body"
            locale={locale}
            resolvedTheme="dark"
            align={textAlign}
            style={{ color: "#c9c0b4", lineHeight: 22 }}
          >
            {description}
          </AppText>

          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openURL(officialUrl).catch(() => {})}
            style={[styles.urlPill, { flexDirection: rowDir }]}
          >
            <AppIcon name="globe" size={13} color="#df7b4f" />
            <AppText
              variant="caption"
              locale="en"
              resolvedTheme="dark"
              numberOfLines={1}
              style={{ color: "#df7b4f", flex: 1, fontSize: 11.5 }}
            >
              {officialUrl}
            </AppText>
          </Pressable>
        </View>

        {/* Explicit Separation Banner on Data Deletion Instructions Page */}
        {activePage === "data-deletion" ? (
          <StateBanner
            tone="warning"
            title={separation.instructionsTitle}
            message={separation.instructionsSummary}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Document Sections matching v1.0 LegalPage.tsx */}
        <View style={{ gap: 10 }}>
          {doc.sections.map((section, idx) => {
            const [secTitle, ...paragraphs] = section[locale]
            const num = enforceLatinNumerals(String(idx + 1).padStart(2, "0"))
            return (
              <View
                key={section.id}
                style={[
                  styles.sectionCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={[styles.sectionHead, { flexDirection: rowDir }]}>
                  <View style={[styles.numBadge, { backgroundColor: palette.accentSoft }]}>
                    <AppText
                      variant="caption"
                      tone="accent"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={{ fontWeight: "800", fontSize: 11 }}
                    >
                      {num}
                    </AppText>
                  </View>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                    style={{ flex: 1 }}
                  >
                    {secTitle}
                  </AppText>
                </View>

                {paragraphs.map((p, pIdx) => (
                  <AppText
                    key={pIdx}
                    variant="body"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                    style={{ fontSize: 13.5, lineHeight: 21 }}
                  >
                    {p}
                  </AppText>
                ))}

                {/* Email Draft Box inside Data Deletion section 02 ("request") */}
                {activePage === "data-deletion" && section.id === "request" ? (
                  <View
                    style={[
                      styles.emailDraftCard,
                      { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                    >
                      {ar ? "عنوان الرسالة" : "Subject"}
                    </AppText>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                    >
                      {emailDraft.subject}
                    </AppText>
                    <AppText
                      variant="caption"
                      tone="accent"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                      style={{ fontWeight: "700" }}
                    >
                      {emailDraft.email}
                    </AppText>

                    <View style={[styles.draftActionsRow, { flexDirection: rowDir }]}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void Linking.openURL(emailDraft.mailtoUrl).catch(() => {})}
                        style={[
                          styles.draftPrimaryBtn,
                          { flexDirection: rowDir, backgroundColor: palette.accent },
                        ]}
                      >
                        <AppIcon name="mail" size={15} color="#ffffff" />
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme="dark"
                          style={{ color: "#ffffff", fontWeight: "700" }}
                        >
                          {ar ? "فتح مسودة البريد" : "Open email draft"}
                        </AppText>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleCopyEmail()}
                        style={[
                          styles.draftSecondaryBtn,
                          {
                            flexDirection: rowDir,
                            backgroundColor: palette.card,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <AppIcon name="copy" size={14} color={palette.textPrimary} />
                        <AppText
                          variant="caption"
                          tone="primary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "600" }}
                        >
                          {ar ? "نسخ البريد" : "Copy address"}
                        </AppText>
                      </Pressable>
                    </View>

                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                      style={{ fontSize: 11.5 }}
                    >
                      {copyFeedback ?? emailDraft.disclaimer}
                    </AppText>
                  </View>
                ) : null}

                {/* Direct cross-link from Privacy Rights -> Data Deletion Instructions */}
                {activePage === "privacy-policy" && section.id === "rights" ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onSelectPage("data-deletion")}
                    style={[
                      styles.inlineLinkBtn,
                      {
                        flexDirection: rowDir,
                        borderColor: palette.accent,
                        backgroundColor: palette.accentSoft,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      tone="accent"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{ fontWeight: "700" }}
                    >
                      {ar ? "خطوات حذف البيانات" : "Data deletion instructions"}
                    </AppText>
                    <AppIcon
                      name={rtl ? "arrow-left" : "arrow-right"}
                      size={14}
                      color={palette.accent}
                    />
                  </Pressable>
                ) : null}
              </View>
            )
          })}
        </View>

        {/* Visually Separated In-App Account Deletion Execution CTA (MOB-040 — ONLY when signed in!) */}
        {activePage === "data-deletion" && isAuthenticated && onOpenDeleteAccount ? (
          <View
            style={[
              styles.executionSeparatorCard,
              { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
            ]}
          >
            <View style={[styles.sectionHead, { flexDirection: rowDir }]}>
              <AppIcon name="log-out" size={18} color={palette.danger} />
              <AppText
                variant="bodyStrong"
                tone="danger"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
                style={{ flex: 1 }}
              >
                {separation.executionTitle}
              </AppText>
            </View>
            <AppText
              variant="caption"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={{ lineHeight: 19 }}
            >
              {separation.executionSummary}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenDeleteAccount}
              style={[styles.dangerExecuteBtn, { backgroundColor: palette.danger }]}
            >
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme="dark"
                style={{ color: "#ffffff", fontWeight: "700" }}
              >
                {ar
                  ? "الانتقال إلى شاشة تنفيذ حذف الحساب"
                  : "Go to Execute Account Deletion Screen"}
              </AppText>
            </Pressable>
          </View>
        ) : null}

        {/* Contact & Next Document Footer */}
        <View
          style={[
            styles.footerCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.footerContactRow, { flexDirection: rowDir }]}>
            <AppIcon name="mail" size={16} color={palette.accent} />
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "للتواصل معنا" : "Contact us"}
            </AppText>
            <Pressable onPress={() => void Linking.openURL(`mailto:${LEGAL_CONTACT_EMAIL}`).catch(() => {})}>
              <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {LEGAL_CONTACT_EMAIL}
              </AppText>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => onSelectPage(nextPage)}
            style={[
              styles.nextDocBtn,
              {
                flexDirection: rowDir,
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
              {`${ar ? "التالي:" : "Next:"} ${LEGAL_DOCUMENTS[nextPage][locale][0]}`}
            </AppText>
            <AppIcon name={rtl ? "arrow-left" : "arrow-right"} size={14} color={palette.accent} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerLead: {
    flex: 1,
    alignItems: "center",
    gap: 10,
  },
  headerActions: {
    alignItems: "center",
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tabsBar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
    flexWrap: "wrap",
  },
  tabChip: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 16,
    gap: 10,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  webOpenBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: "rgba(242,238,230,0.28)",
  },
  urlPill: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  sectionCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  sectionHead: {
    alignItems: "center",
    gap: 8,
  },
  numBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  emailDraftCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    marginTop: 4,
  },
  draftActionsRow: {
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
  },
  draftPrimaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  draftSecondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  inlineLinkBtn: {
    alignSelf: "flex-start",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    marginTop: 4,
  },
  executionSeparatorCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.25,
    padding: 14,
    gap: 8,
  },
  dangerExecuteBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    marginTop: 4,
  },
  footerCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  footerContactRow: {
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  nextDocBtn: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
})
