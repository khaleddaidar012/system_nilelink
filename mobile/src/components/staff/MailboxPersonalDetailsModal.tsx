/**
 * MOB-054 — Employee Personal Signature Details Controls & Modal Editor.
 *
 * Mirrors website `v1.0` (`PersonalDetails.tsx`):
 * - `بياناتي` / `My details` toggle pill (activates employee details & signature together,
 *   or opens the editor if the employee hasn't saved details yet).
 * - `تعديل` / `Edit` button when details are saved.
 * - Clean Modal Form (`Name`, `Job title`, `Phone`, read-only work email) with strict validation
 *   and honest disclosure that WhatsApp uses a company-domain link without exposing the raw
 *   number in the email, while the number may still appear after opening WhatsApp.
 */

import React, { useEffect, useState } from "react"
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import type { MailboxPersonalDetails } from "../../staff/mailboxCore"
import {
  getEmployeeWhatsAppDisclosure,
  MAILBOX_PERSONAL_NAME_MAX,
  MAILBOX_PERSONAL_PHONE_MAX,
  MAILBOX_PERSONAL_TITLE_MAX,
  validateMailboxPersonalDetails,
  type PersonalDetailsInput,
} from "../../staff/mailboxSignatureCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
} from "../../theme/tokens"

export interface MailboxPersonalDetailsControlsProps {
  personal?: MailboxPersonalDetails | null
  employeeName?: string | null
  workEmail?: string | null
  active: boolean
  disabled?: boolean
  initialEditorOpen?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onToggleActive: (nextActive: boolean) => void
  onSavePersonal: (values: PersonalDetailsInput) => Promise<void>
}

export function MailboxPersonalDetailsControls({
  personal = null,
  employeeName = null,
  workEmail = null,
  active,
  disabled = false,
  initialEditorOpen = false,
  locale,
  resolvedTheme,
  onToggleActive,
  onSavePersonal,
}: MailboxPersonalDetailsControlsProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [editorOpen, setEditorOpen] = useState<boolean>(initialEditorOpen)
  const [nameInput, setNameInput] = useState<string>(personal?.name || employeeName || "")
  const [titleInput, setTitleInput] = useState<string>(personal?.title || "")
  const [phoneInput, setPhoneInput] = useState<string>(personal?.phone || "")
  const [saving, setSaving] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (initialEditorOpen) {
      setNameInput(personal?.name || employeeName || "")
      setTitleInput(personal?.title || "")
      setPhoneInput(personal?.phone || "")
      setEditorOpen(true)
    }
  }, [employeeName, initialEditorOpen, personal?.name, personal?.phone, personal?.title])

  const openEditor = () => {
    setErrorMsg(null)
    setNameInput(personal?.name || employeeName || "")
    setTitleInput(personal?.title || "")
    setPhoneInput(personal?.phone || "")
    setEditorOpen(true)
  }

  const handleSave = async () => {
    if (saving) return
    const check = validateMailboxPersonalDetails({
      name: nameInput,
      title: titleInput,
      phone: phoneInput,
    })
    if (!check.valid) {
      setErrorMsg(
        check.field === "name"
          ? ar
            ? "اكتب اسم الموظف بشكل صحيح (حتى 80 حرفًا)."
            : "Enter a valid employee name (up to 80 characters)."
          : check.field === "phone"
            ? ar
              ? "رقم الهاتف يقبل الأرقام والرموز + ( ) - فقط (حتى 25 حرفًا)."
              : "Phone accepts digits and + ( ) - only (up to 25 characters)."
            : ar
              ? "راجع المسمى الوظيفي وحاول مجددًا."
              : "Check the job title and try again.",
      )
      return
    }
    setSaving(true)
    setErrorMsg(null)
    try {
      await onSavePersonal(check.normalized)
      onToggleActive(true)
      setEditorOpen(false)
    } catch {
      setErrorMsg(
        ar ? "تعذر حفظ البيانات. راجع الإدخال وحاول مجددًا." : "Could not save details. Check details and try again.",
      )
    } finally {
      setSaving(false)
    }
  }

  const label = ar ? "بياناتي" : "My details"

  return (
    <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        disabled={disabled}
        onPress={() => {
          if (personal?.name) {
            onToggleActive(!active)
          } else {
            openEditor()
          }
        }}
        style={[
          styles.toggleBtn,
          {
            flexDirection: rowDirection,
            backgroundColor: active ? palette.accentSoft : palette.card,
            borderColor: active ? palette.accent : palette.borderStrong,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        {active ? <AppIcon name="check" size={12} color={palette.accent} /> : null}
        <AppText
          variant="caption"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={{
            color: active ? palette.accent : palette.textPrimary,
            fontWeight: "700",
          }}
        >
          {label}
        </AppText>
      </Pressable>

      {personal?.name ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={openEditor}
          style={[
            styles.editBtn,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderStrong,
              opacity: disabled ? 0.5 : 1,
            },
          ]}
        >
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontWeight: "600", textDecorationLine: "underline" }}
          >
            {ar ? "تعديل" : "Edit"}
          </AppText>
        </Pressable>
      ) : null}

      <Modal
        visible={editorOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!saving) setEditorOpen(false)
        }}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <ScrollView
              contentContainerStyle={styles.dialogBody}
              keyboardShouldPersistTaps="handled"
            >
              <View style={[styles.dialogHead, { flexDirection: rowDirection }]}>
                <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "بيانات التوقيع الشخصي" : "Personal Signature Details"}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setEditorOpen(false)}
                  style={[
                    styles.closeBtn,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppIcon name="x" size={14} color={palette.textPrimary} />
                </Pressable>
              </View>

              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar
                  ? "عند تفعيل بياناتك في التوقيع يظهر اسمك ومسمّاك الوظيفي وبريدك وتُخفى أرقام الشركة تلقائيًا."
                  : "When enabled, your name, job title, and work email appear in the light English signature while both company phone numbers are automatically hidden."}
              </AppText>

              {errorMsg ? (
                <StateBanner tone="danger" message={errorMsg} locale={locale} resolvedTheme={resolvedTheme} />
              ) : null}

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "الاسم *" : "Name *"}
                </AppText>
                <TextInput
                  value={nameInput}
                  editable={!saving}
                  maxLength={MAILBOX_PERSONAL_NAME_MAX}
                  onChangeText={setNameInput}
                  placeholder={ar ? "مثال: Ahmed Tarek" : "e.g. Ahmed Tarek"}
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      textAlign,
                    },
                  ]}
                />
              </View>

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "المسمى الوظيفي" : "Job title"}
                </AppText>
                <TextInput
                  value={titleInput}
                  editable={!saving}
                  maxLength={MAILBOX_PERSONAL_TITLE_MAX}
                  onChangeText={setTitleInput}
                  placeholder={ar ? "مثال: Operations Coordinator" : "e.g. Operations Coordinator"}
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      textAlign,
                    },
                  ]}
                />
              </View>

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "الهاتف / واتساب (اختياري)" : "Phone / WhatsApp (optional)"}
                </AppText>
                <TextInput
                  value={phoneInput}
                  editable={!saving}
                  maxLength={MAILBOX_PERSONAL_PHONE_MAX}
                  keyboardType="phone-pad"
                  onChangeText={setPhoneInput}
                  placeholder="+20 100 000 0000"
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      textAlign: "left",
                    },
                  ]}
                />
              </View>

              {workEmail ? (
                <View
                  style={[
                    styles.emailReadOnly,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "بريد التوقيع (مربوط بحسابك):" : "Signature email (linked mailbox):"}
                  </AppText>
                  <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {workEmail}
                  </AppText>
                </View>
              ) : null}

              {/* Mandatory honest disclosure from MOB-054 AC */}
              <StateBanner
                tone="info"
                message={getEmployeeWhatsAppDisclosure(locale)}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />

              <View style={[styles.actionsRow, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => void handleSave()}
                  style={[
                    styles.saveBtn,
                    { backgroundColor: palette.accent, opacity: saving ? 0.55 : 1 },
                  ]}
                >
                  <AppIcon name="check" size={14} color="#ffffff" />
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                    {saving
                      ? ar
                        ? "جارٍ الحفظ..."
                        : "Saving..."
                      : ar
                        ? "حفظ وإدراج"
                        : "Save and insert"}
                  </AppText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setEditorOpen(false)}
                  style={[
                    styles.cancelBtn,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                    {ar ? "إلغاء" : "Cancel"}
                  </AppText>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  inlineRow: {
    alignItems: "center",
    gap: 6,
  },
  toggleBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  editBtn: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  dialogCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    maxHeight: "88%",
    overflow: "hidden",
  },
  dialogBody: {
    padding: 16,
    gap: 12,
  },
  dialogHead: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  field: {
    gap: 5,
  },
  input: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  emailReadOnly: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  actionsRow: {
    alignItems: "center",
    gap: 8,
    paddingTop: 4,
  },
  saveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 42,
    borderRadius: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
})
