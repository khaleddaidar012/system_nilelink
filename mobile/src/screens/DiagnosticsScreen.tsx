/**
 * MOB-001 — NileLink Logistics Diagnostics Screen (iOS, Android & Local Web Preview).
 *
 * Displays active environment (staging vs production), app version, platform build numbers,
 * Android package & iOS bundle identifiers, approved HTTPS host allowlist, zero-secret bundle
 * hygiene, and a safe read-only environment connectivity test.
 */

import React, { useCallback, useMemo, useState } from "react"
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native"
import {
  probeEnvironmentConnectivity,
  resolveRuntimeEnvironment,
  type EnvironmentCheckResult,
  type MobileRuntimeEnvironment,
} from "../config/environment"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  getPalette,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface DiagnosticsScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  runtimeEnv?: MobileRuntimeEnvironment
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
}

export function DiagnosticsScreen({
  locale,
  themeMode,
  resolvedTheme,
  runtimeEnv,
  onChangeLocale,
  onChangeThemeMode,
}: DiagnosticsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const textAlign = rtl ? "right" : "left"
  const rowDirection = rtl ? "row-reverse" : "row"

  const env = useMemo(() => runtimeEnv ?? resolveRuntimeEnvironment(), [runtimeEnv])
  const [isChecking, setIsChecking] = useState(false)
  const [checkResult, setCheckResult] = useState<EnvironmentCheckResult | null>(null)

  const handleRunProbe = useCallback(async () => {
    setIsChecking(true)
    try {
      const result = await probeEnvironmentConnectivity(env)
      setCheckResult(result)
    } finally {
      setIsChecking(false)
    }
  }, [env])

  const envBadgeColor = env.appEnv === "production" ? palette.positive : palette.warning
  const envLabel =
    env.appEnv === "production" ? t.diagnosticsEnvProduction : t.diagnosticsEnvStaging

  const statusTone = (() => {
    if (!checkResult) return { color: palette.textSecondary, bg: palette.subtle, border: palette.border }
    if (checkResult.status === "success") {
      return { color: palette.positive, bg: palette.surface, border: palette.positive }
    }
    if (checkResult.status === "preview_isolated") {
      return { color: palette.info, bg: palette.surface, border: palette.info }
    }
    if (checkResult.status === "offline") {
      return { color: palette.warning, bg: palette.surface, border: palette.warning }
    }
    return { color: palette.danger, bg: palette.surface, border: palette.danger }
  })()

  const statusMessage = (() => {
    if (!checkResult) return t.diagnosticsStateIdle
    if (checkResult.status === "success") return t.diagnosticsStateSuccess
    if (checkResult.status === "preview_isolated") return t.diagnosticsStatePreviewIsolated
    if (checkResult.status === "offline") return t.diagnosticsStateOffline
    return t.diagnosticsStateError
  })()

  return (
    <ScrollView
      contentContainerStyle={[styles.scrollContent, { backgroundColor: palette.canvas }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.headerBlock}>
        <View style={[styles.headerTopRow, { flexDirection: rowDirection }]}>
          <View style={[styles.envBadge, { borderColor: envBadgeColor, backgroundColor: palette.card }]}>
            <View style={[styles.envDot, { backgroundColor: envBadgeColor }]} />
            <Text style={[styles.envBadgeText, { color: envBadgeColor }]}>{envLabel}</Text>
          </View>

          <View style={[styles.quickControls, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
              onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
              style={[styles.quickPill, { borderColor: palette.borderStrong, backgroundColor: palette.card }]}
            >
              <Text style={[styles.quickPillText, { color: palette.textPrimary }]}>
                {locale === "ar" ? "EN" : "عربي"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.themeLabel}
              onPress={() =>
                onChangeThemeMode(
                  themeMode === "light" ? "dark" : themeMode === "dark" ? "system" : "light",
                )
              }
              style={[styles.quickPill, { borderColor: palette.borderStrong, backgroundColor: palette.card }]}
            >
              <Text style={[styles.quickPillText, { color: palette.textPrimary }]}>
                {themeMode === "system"
                  ? t.themeSystem
                  : themeMode === "dark"
                    ? t.themeDark
                    : t.themeLight}
              </Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.title, { color: palette.textPrimary, textAlign }]}>
          {t.diagnosticsTitle}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary, textAlign }]}>
          {t.diagnosticsSubtitle}
        </Text>
      </View>

      {/* Local Browser Preview Isolation Notice */}
      {env.isWebPreview && (
        <View
          style={[
            styles.noticeBanner,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent },
          ]}
        >
          <Text style={[styles.noticeTitle, { color: palette.accent, textAlign }]}>
            {t.diagnosticsWebPreviewBadge}
          </Text>
          <Text style={[styles.noticeBody, { color: palette.textPrimary, textAlign }]}>
            {t.diagnosticsWebPreviewNote}
          </Text>
        </View>
      )}

      {/* Section 1: Version & Runtime Environment */}
      <Text style={[styles.sectionHeader, { color: palette.textTertiary, textAlign }]}>
        {t.diagnosticsSectionBuild}
      </Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <InfoRow
          label={t.diagnosticsEnvLabel}
          value={envLabel}
          valueColor={envBadgeColor}
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsVersionLabel}
          value={env.appVersion}
          mono
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsAndroidBuildLabel}
          value={String(env.androidVersionCode)}
          mono
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsIosBuildLabel}
          value={env.iosBuildNumber}
          mono
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsPlatformLabel}
          value={env.platform.toUpperCase()}
          mono
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
      </View>

      {/* Section 2: Bundle Identifiers & Expo Project */}
      <Text style={[styles.sectionHeader, { color: palette.textTertiary, textAlign }]}>
        {t.diagnosticsSectionIdentity}
      </Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <StackedRow
          label={t.diagnosticsAndroidPackageLabel}
          value={env.androidPackage}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <StackedRow
          label={t.diagnosticsIosBundleLabel}
          value={env.iosBundleIdentifier}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <StackedRow
          label={t.diagnosticsExpoProjectLabel}
          value={`@${env.expoOwner}/${env.expoSlug}\n${env.expoProjectId}`}
          textAlign={textAlign}
          palette={palette}
        />
      </View>

      {/* Section 3: API Contract & Connectivity Probe */}
      <Text style={[styles.sectionHeader, { color: palette.textTertiary, textAlign }]}>
        {t.diagnosticsSectionNetwork}
      </Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <StackedRow
          label={t.diagnosticsApiBaseUrlLabel}
          value={env.apiBaseUrl}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsHttpsLabel}
          value={env.isHttpsEnforced ? t.diagnosticsHttpsEnforced : t.diagnosticsHttpsWarning}
          valueColor={env.isHttpsEnforced ? palette.positive : palette.warning}
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <InfoRow
          label={t.diagnosticsAllowlistLabel}
          value={env.isHostAllowed ? t.diagnosticsAllowlistApproved : t.diagnosticsAllowlistBlocked}
          valueColor={env.isHostAllowed ? palette.positive : palette.danger}
          rowDirection={rowDirection}
          textAlign={textAlign}
          palette={palette}
        />
        <Divider color={palette.border} />
        <View style={styles.allowlistChipsWrap}>
          {env.allowedApiHosts.map((host) => (
            <View
              key={host}
              style={[
                styles.hostChip,
                {
                  backgroundColor: host === env.apiHost ? palette.accentSoft : palette.surface,
                  borderColor: host === env.apiHost ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.hostChipText,
                  { color: host === env.apiHost ? palette.accent : palette.textSecondary },
                ]}
              >
                {host}
              </Text>
            </View>
          ))}
        </View>

        <View
          style={[
            styles.probeStatusBox,
            { backgroundColor: statusTone.bg, borderColor: statusTone.border },
          ]}
        >
          <Text style={[styles.probeStatusText, { color: statusTone.color, textAlign }]}>
            {statusMessage}
          </Text>
          {checkResult && (
            <View style={styles.probeMetaBlock}>
              <Text style={[styles.probeMetaLine, { color: palette.textSecondary, textAlign }]}>
                {t.diagnosticsEndpointLabel}: {checkResult.endpoint}
              </Text>
              <Text style={[styles.probeMetaLine, { color: palette.textSecondary, textAlign }]}>
                {t.diagnosticsLatencyLabel}: {checkResult.latencyMs} ms
                {checkResult.httpStatus !== undefined ? ` · HTTP ${checkResult.httpStatus}` : ""}
                {checkResult.categoriesCount !== undefined
                  ? ` · ${checkResult.categoriesCount} categories`
                  : ""}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: isChecking, disabled: isChecking }}
          disabled={isChecking}
          onPress={handleRunProbe}
          style={({ pressed }) => [
            styles.primaryButton,
            {
              backgroundColor: palette.accent,
              opacity: isChecking ? 0.72 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {isChecking ? (
            <View style={[styles.buttonInnerRow, { flexDirection: rowDirection }]}>
              <ActivityIndicator size="small" color={palette.accentOnFill} />
              <Text style={[styles.primaryButtonText, { color: palette.accentOnFill }]}>
                {t.diagnosticsTestingButton}
              </Text>
            </View>
          ) : (
            <Text style={[styles.primaryButtonText, { color: palette.accentOnFill }]}>
              {t.diagnosticsTestButton}
            </Text>
          )}
        </Pressable>
      </View>

      {/* Section 4: Bundle Security Hygiene & MOB-041 Asset */}
      <Text style={[styles.sectionHeader, { color: palette.textTertiary, textAlign }]}>
        {t.diagnosticsSectionSecurity}
      </Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Text style={[styles.securityTitle, { color: palette.positive, textAlign }]}>
          {t.diagnosticsNoServerSecretsTitle}
        </Text>
        <Text style={[styles.securityBody, { color: palette.textSecondary, textAlign }]}>
          {t.diagnosticsNoServerSecretsBody}
        </Text>
        <Divider color={palette.border} />
        <Text style={[styles.securityTitle, { color: palette.textPrimary, textAlign }]}>
          {t.diagnosticsSoundAssetTitle}
        </Text>
        <Text style={[styles.securityBody, { color: palette.textSecondary, textAlign }]}>
          {env.approvedSoundFilename} · {t.diagnosticsSoundAssetVerified}
        </Text>
        <Text style={[styles.monoFoot, { color: palette.textTertiary, textAlign }]}>
          SHA-256: {env.approvedSoundSha256.slice(0, 24)}…
        </Text>
      </View>
    </ScrollView>
  )
}

function Divider({ color }: { color: string }) {
  return <View style={[styles.divider, { backgroundColor: color }]} />
}

function InfoRow({
  label,
  value,
  valueColor,
  mono = false,
  rowDirection,
  textAlign,
  palette,
}: {
  label: string
  value: string
  valueColor?: string
  mono?: boolean
  rowDirection: "row" | "row-reverse"
  textAlign: "left" | "right"
  palette: ReturnType<typeof getPalette>
}) {
  return (
    <View style={[styles.infoRow, { flexDirection: rowDirection }]}>
      <Text style={[styles.infoLabel, { color: palette.textSecondary, textAlign }]}>{label}</Text>
      <Text
        style={[
          styles.infoValue,
          mono && styles.monoText,
          { color: valueColor ?? palette.textPrimary },
        ]}
      >
        {value}
      </Text>
    </View>
  )
}

function StackedRow({
  label,
  value,
  textAlign,
  palette,
}: {
  label: string
  value: string
  textAlign: "left" | "right"
  palette: ReturnType<typeof getPalette>
}) {
  return (
    <View style={styles.stackedRow}>
      <Text style={[styles.infoLabel, { color: palette.textSecondary, textAlign }]}>{label}</Text>
      <Text style={[styles.stackedValue, { color: palette.textPrimary, textAlign }]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxl + 16,
    gap: SPACING.md,
  },
  headerBlock: {
    gap: SPACING.xs,
  },
  headerTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.xs,
    gap: SPACING.sm,
  },
  envBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  envDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  envBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  quickControls: {
    gap: SPACING.xs,
    alignItems: "center",
  },
  quickPill: {
    minHeight: 36,
    minWidth: 44,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  quickPillText: {
    fontSize: 12,
    fontWeight: "600",
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  noticeBanner: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  noticeTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  noticeBody: {
    fontSize: 12,
    lineHeight: 18,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: SPACING.xs,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  divider: {
    height: 1,
    marginVertical: 2,
  },
  infoRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    minHeight: 24,
  },
  infoLabel: {
    fontSize: 13,
    flexShrink: 1,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: "600",
  },
  monoText: {
    fontVariant: ["tabular-nums"],
  },
  stackedRow: {
    gap: 4,
  },
  stackedValue: {
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19,
  },
  allowlistChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs,
    marginTop: 2,
  },
  hostChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  hostChipText: {
    fontSize: 11,
    fontWeight: "600",
  },
  probeStatusBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
    marginTop: SPACING.xs,
  },
  probeStatusText: {
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19,
  },
  probeMetaBlock: {
    gap: 2,
  },
  probeMetaLine: {
    fontSize: 11,
    lineHeight: 16,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
  },
  buttonInnerRow: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  securityTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  securityBody: {
    fontSize: 12,
    lineHeight: 18,
  },
  monoFoot: {
    fontSize: 11,
    marginTop: 2,
  },
})
