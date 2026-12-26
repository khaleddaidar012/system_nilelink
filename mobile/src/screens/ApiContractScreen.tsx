/**
 * MOB-002 — Interactive API Contract, Error Taxonomy & Tenant Isolation Screen.
 *
 * Strictly isolated local preview of MOB-002 client guarantees (zero live production writes):
 * - AccountScopeGuard (Company A <-> Company B switch aborts in-flight requests & wipes cache)
 * - Deterministic Idempotency-Key calculation per (userId, operation, payload)
 * - Unified HTTP/transport error classification (401/403/409/422/429/Offline) & financial guard
 * - Complete role-grouped Worker + D1 endpoint catalog
 */

import React, { useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppText,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  AccountScopeGuard,
  buildDeterministicIdempotencyKey,
  classifyHttpError,
  classifyTransportError,
  MOBILE_API_CONTRACT_CATALOG,
  type ApiContractOperationSpec,
  type NileLinkApiError,
} from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface ApiContractScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
}

type ErrorPresetKey = "401" | "403" | "409" | "422" | "429" | "offline"
type CatalogFilter = "all" | "customer_portal" | "staff_admin" | "auth"

const SAMPLE_FINANCIAL_PAYLOAD = {
  quoteId: "qt_demo_001",
  action: "accept",
  currency: "EGP",
  totalAmount: 14500,
}

export function ApiContractScreen({
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
}: ApiContractScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const guardRef = useRef<AccountScopeGuard | null>(null)
  if (!guardRef.current) {
    const initial = new AccountScopeGuard()
    initial.setScope({ userId: "usr_company_a", customerId: "cust_company_a", role: "customer_admin" })
    initial.setCached("requests.list", ["NL-REQ-2026-0001", "NL-REQ-2026-0002"])
    initial.setCached("quotes.list", ["NL-QT-2026-0009"])
    guardRef.current = initial
  }

  const [scopeVersion, setScopeVersion] = useState(0)
  const [abortedCount, setAbortedCount] = useState(0)
  const [selectedErrorKey, setSelectedErrorKey] = useState<ErrorPresetKey>("403")
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>("all")

  const guard = guardRef.current
  const activeScope = guard.getScope()
  const cacheSize = guard.getCacheSize()

  const idempotencyKey = useMemo(() => {
    void scopeVersion
    return buildDeterministicIdempotencyKey({
      userId: activeScope?.userId ?? "anonymous",
      operation: "portal.quotes.action",
      payload: SAMPLE_FINANCIAL_PAYLOAD,
    })
  }, [activeScope?.userId, scopeVersion])

  const switchTenant = (target: "A" | "B" | "clear") => {
    const prevSignal = guard.getSignal()
    let didAbort = false
    prevSignal.addEventListener("abort", () => {
      didAbort = true
    })

    if (target === "clear") {
      guard.clearScope()
    } else if (target === "A") {
      guard.setScope({ userId: "usr_company_a", customerId: "cust_company_a", role: "customer_admin" })
      guard.setCached("requests.list", ["NL-REQ-2026-0001", "NL-REQ-2026-0002"])
      guard.setCached("quotes.list", ["NL-QT-2026-0009"])
    } else {
      guard.setScope({ userId: "usr_company_b", customerId: "cust_company_b", role: "customer_admin" })
      guard.setCached("requests.list", ["NL-REQ-2026-0088"])
    }

    if (didAbort) {
      setAbortedCount((n) => n + 1)
    }
    setScopeVersion((v) => v + 1)
  }

  const simulatedError: NileLinkApiError = useMemo(() => {
    switch (selectedErrorKey) {
      case "401":
        return classifyHttpError(401, { error: "Session expired — sign in required" }, null, {
          operation: "portal.requests.list",
        })
      case "403":
        return classifyHttpError(
          403,
          { error: "Forbidden: Company B cannot access Company A records" },
          null,
          { operation: "portal.quotes.detail" },
        )
      case "409":
        return classifyHttpError(
          409,
          { error: "Workflow changed concurrently. Reload before retrying." },
          null,
          { operation: "admin.requests.tracking.update", isIdempotent: true },
        )
      case "422":
        return classifyHttpError(
          422,
          {
            error: "Validation failed",
            fieldErrors: { operationType: "Choose import, export, or transit" },
          },
          null,
          { operation: "portal.requests.create" },
        )
      case "429":
        return classifyHttpError(429, { error: "Rate limit exceeded" }, "30", {
          operation: "auth.login",
        })
      case "offline":
        return classifyTransportError(new TypeError("Network request failed"), {
          operation: "portal.quotes.action",
          isFinancialDecision: true,
          isIdempotent: true,
        })
    }
  }, [selectedErrorKey])

  const filteredCatalog: ApiContractOperationSpec[] = useMemo(() => {
    if (catalogFilter === "all") return [...MOBILE_API_CONTRACT_CATALOG]
    if (catalogFilter === "staff_admin") {
      return MOBILE_API_CONTRACT_CATALOG.filter(
        (op) => op.group === "staff_admin" || op.group === "accounting",
      )
    }
    if (catalogFilter === "auth") {
      return MOBILE_API_CONTRACT_CATALOG.filter(
        (op) => op.group === "auth" || op.group === "mobile_push",
      )
    }
    return MOBILE_API_CONTRACT_CATALOG.filter((op) => op.group === catalogFilter)
  }, [catalogFilter])

  const errorPresets: Array<{ key: ErrorPresetKey; label: string }> = [
    { key: "401", label: "401" },
    { key: "403", label: "403" },
    { key: "409", label: "409" },
    { key: "422", label: "422" },
    { key: "429", label: "429" },
    { key: "offline", label: "Offline" },
  ]

  const filterTabs: Array<{ key: CatalogFilter; label: string }> = [
    { key: "all", label: t.contractFilterAll },
    { key: "customer_portal", label: t.contractFilterCustomer },
    { key: "staff_admin", label: t.contractFilterStaff },
    { key: "auth", label: t.contractFilterAuth },
  ]

  return (
    <ScreenContainer resolvedTheme={resolvedTheme}>
      {/* Header & Quick Locale/Theme Controls */}
      <View style={styles.heroBlock}>
        <View style={[styles.controlRow, { flexDirection: rowDirection }]}>
          <StatusBadge label="MOB-002 · D1 Contract" tone="accent" locale={locale} resolvedTheme={resolvedTheme} />

          <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
              onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
              style={[
                styles.quickPill,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {locale === "ar" ? "EN" : "عربي"}
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.themeLabel}
              onPress={() =>
                onChangeThemeMode(
                  themeMode === "light" ? "dark" : themeMode === "dark" ? "system" : "light",
                )
              }
              style={[
                styles.quickPill,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {themeMode === "system"
                  ? t.themeSystem
                  : themeMode === "dark"
                    ? t.themeDark
                    : t.themeLight}
              </AppText>
            </Pressable>
          </View>
        </View>

        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.contractTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.contractSubtitle}
        </AppText>
      </View>

      <StateBanner
        tone="info"
        title={t.contractPreviewBannerTitle}
        message={t.contractPreviewBannerBody}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />

      {/* Section 1: Tenant Isolation & Account Switch Guard */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.contractSectionIsolation}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <View style={[styles.kvRow, { flexDirection: rowDirection }]}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.contractActiveScopeLabel}
          </AppText>
          <StatusBadge
            label={activeScope ? `${activeScope.customerId} (${activeScope.role})` : t.contractNoScope}
            tone={activeScope ? "positive" : "warning"}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
        <View style={[styles.kvRow, { flexDirection: rowDirection }]}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.contractCachedEntriesLabel}
          </AppText>
          <AppText variant="mono" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {String(cacheSize)}
          </AppText>
        </View>
        <View style={[styles.kvRow, { flexDirection: rowDirection }]}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.contractAbortedCountLabel}
          </AppText>
          <AppText variant="mono" tone="accent" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {String(abortedCount)}
          </AppText>
        </View>

        <View style={[styles.keyBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.contractIdempotencyLabel}
          </AppText>
          <AppText variant="mono" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {idempotencyKey}
          </AppText>
        </View>

        <View style={[styles.buttonPair, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.contractSwitchCompanyA}
            variant={activeScope?.customerId === "cust_company_a" ? "primary" : "outline"}
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => switchTenant("A")}
            style={styles.flexOne}
          />
          <AppButton
            label={t.contractSwitchCompanyB}
            variant={activeScope?.customerId === "cust_company_b" ? "primary" : "outline"}
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => switchTenant("B")}
            style={styles.flexOne}
          />
        </View>
        <AppButton
          label={t.contractClearScopeBtn}
          variant="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => switchTenant("clear")}
        />
      </AppCard>

      {/* Section 2: Unified Error Taxonomy & Financial Guard */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.contractSectionErrors}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.contractErrorHint}
        </AppText>

        <View style={[styles.chipWrap, { flexDirection: rowDirection }]}>
          {errorPresets.map((preset) => {
            const selected = preset.key === selectedErrorKey
            return (
              <Pressable
                key={preset.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSelectedErrorKey(preset.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: selected ? palette.accent : palette.surface,
                    borderColor: selected ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="label"
                  tone={selected ? "onAccent" : "primary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                >
                  {preset.label}
                </AppText>
              </Pressable>
            )
          })}
        </View>

        <StateBanner
          tone={simulatedError.code === "rate_limited" || simulatedError.code === "network_offline" ? "warning" : "danger"}
          title={`${simulatedError.code.toUpperCase()}${simulatedError.httpStatus ? ` · HTTP ${simulatedError.httpStatus}` : ""}`}
          message={simulatedError.serverMessage ?? simulatedError.message}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <View style={[styles.kvRow, { flexDirection: rowDirection }]}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.contractAutoRetryLabel}
          </AppText>
          <StatusBadge
            label={simulatedError.allowAutoRetry ? t.contractAutoRetryYes : t.contractAutoRetryNo}
            tone={simulatedError.allowAutoRetry ? "info" : "warning"}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>

        {simulatedError.retryAfterSeconds !== undefined && (
          <AppText variant="mono" tone="warning" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            Retry-After: {simulatedError.retryAfterSeconds}s
          </AppText>
        )}
      </AppCard>

      {/* Section 3: Unified Endpoint Catalog */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.contractSectionCatalog} ({filteredCatalog.length})
      </AppText>

      <View style={[styles.chipWrap, { flexDirection: rowDirection }]}>
        {filterTabs.map((tab) => {
          const selected = tab.key === catalogFilter
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setCatalogFilter(tab.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: selected ? palette.accent : palette.card,
                  borderColor: selected ? palette.accent : palette.borderStrong,
                },
              ]}
            >
              <AppText
                variant="label"
                tone={selected ? "onAccent" : "primary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {tab.label}
              </AppText>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.catalogList}>
        {filteredCatalog.map((op) => (
          <AppCard key={op.id} resolvedTheme={resolvedTheme}>
            <View style={[styles.opHeader, { flexDirection: rowDirection }]}>
              <StatusBadge
                label={op.method}
                tone={op.method === "GET" ? "info" : op.method === "DELETE" ? "danger" : "accent"}
                locale={locale}
                resolvedTheme={resolvedTheme}
                showDot={false}
              />
              <AppText variant="mono" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {op.path}
              </AppText>
            </View>

            <View style={[styles.chipWrap, { flexDirection: rowDirection }]}>
              {op.tenantScoped && (
                <StatusBadge label={t.contractTenantBadge} tone="positive" locale={locale} resolvedTheme={resolvedTheme} showDot={false} />
              )}
              {op.requiresIdempotencyKey && (
                <StatusBadge label={t.contractIdempotentBadge} tone="info" locale={locale} resolvedTheme={resolvedTheme} showDot={false} />
              )}
              {op.isFinancialDecision && (
                <StatusBadge label={t.contractFinancialBadge} tone="warning" locale={locale} resolvedTheme={resolvedTheme} showDot={false} />
              )}
              {op.statusOnCurrentBranch === "production_accounting_branch" && (
                <StatusBadge label={t.contractAccountingNote} tone="neutral" locale={locale} resolvedTheme={resolvedTheme} showDot={false} />
              )}
            </View>
          </AppCard>
        ))}
      </View>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  heroBlock: {
    gap: SPACING.xs,
  },
  controlRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  kvRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  keyBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  buttonPair: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
  chipWrap: {
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  filterChip: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  catalogList: {
    gap: SPACING.sm,
  },
  opHeader: {
    alignItems: "center",
    gap: SPACING.sm,
  },
})
