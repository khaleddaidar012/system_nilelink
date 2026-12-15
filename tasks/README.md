# Shipping & Customs Clearance Workflow — Implementation Roadmap

## أحدث حزمة تصميم — بوابة العميل (Figma Redesign) — 15 ديسمبر 2026

[خطة تنفيذ تصميم بوابة العميل (Client Portal Redesign)](2026-12-15-client-portal-redesign/README.md) تقسم تصميم Figma المعتمد (`02 · Client Portal`) عبر الأوضاع الأربعة (Light / Dark / Arabic RTL / Mobile 390px) إلى 11 مهمة مستقلة (`CP-01` إلى `CP-11`) مربوطة بملفات المشروع الحالية.

## أحدث حزمة متطلبات — 8 نوفمبر 2026

[خطة ربط الطلبات والخدمات والفواتير والإشعارات](request-invoice-workflow/README.md) تضم مهام مستقلة وحالة تنفيذ وسجل استئناف لكل مهمة. هذه الحزمة توثق متطلبات المستخدم الجديدة، وتوضح الموجود فعليًا وما لم يُنفذ بعد. عند استكمال هذه المتطلبات ابدأ بفهرسها؛ الملاحظات القديمة أدناه لا تعكس وحدها حالة نظام الحسابات الحالي.

This directory contains the codebase analysis, requirement mappings, and step-by-step implementation plans for the end-to-end Shipping and Customs Clearance Workflow.

## New Product Design Package — Dark Mode, Email Signature & Printing

The design update and follow-up requirements are broken into an independent implementation plan in [dark-mode-email-print/README.md](./dark-mode-email-print/README.md). It covers the shared dark theme across the public site, customer portal, and operations admin; the company email signature; and print/PDF workflows for staff and customers.

## Table of Contents

1. [00 Codebase Analysis & Architecture Summar](./00_Codebase_Analysis.md)
2. [01 Order & Quotation](./01_Order_and_Quotation.md)
3. [02 Documents & UCR](./02_Documents_and_UCR.md)
4. [03 Booking & Allocation](./03_Booking_and_Allocation.md)
5. [04 Customs Procedures](./04_Customs_Procedures.md)
6. [05 Shipping Documents & Invoicing](./05_Shipping_Docs_and_Invoicing.md)

## Implementation Order

We strongly recommend executing the tasks in the exact sequential order listed above to respect database constraints and data availability (e.g., UCR needs to exist before Booking, Customs depends on Allocations, etc.).

**Note**: Financials (Invoicing/Payment) are currently stubbed in Epic 05 until the standalone Financials Module is finalized.
