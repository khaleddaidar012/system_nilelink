import {requestContainerCount} from "@/lib/requests/container-count"
import { getDatabaseProvider } from "@/lib/db/provider"
import { validShippingOperation } from "@/lib/requests/operation-type"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { connectDB } from "@/lib/mongodb"
import { CustomerRequest, Notification, User, RequestService } from "@/lib/models"
import { getSessionFromRequest } from "@/lib/auth/token-service"

const createRequestSchema = z.object({
  services: z
    .array(
      z.object({
        serviceKey: z.string(),
        details: z.any().optional(),
      })
    )
    .min(1, "At least one service is required"),
  operationType: z.enum(["import", "export", "transit", "none"]).default("none"),
  subject: z.string().min(3, "Subject is required"),
  description: z.string().min(5, "Description is required"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
}).refine(validShippingOperation, { message: "Choose import, export or transit for shipping/customs services", path: ["operationType"] })

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "requests-list", request: req })
    }

    await connectDB()

    let customerId = session.customerId
    if (!customerId) {
      const user = await User.findById(session.userId)
      customerId = user?.customerId?.toString()
    }

    if (!customerId) {
      return NextResponse.json({ requests: [] })
    }

    const requests = await CustomerRequest.find({ customerId })
      .populate("services")
      .sort({ createdAt: -1 })
      .lean()

    return NextResponse.json({ requests })
  } catch (error: unknown) {
    console.error("List requests error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "request-create", request: req })
    }

    await connectDB()

    let customerId = session.customerId
    if (!customerId) {
      const user = await User.findById(session.userId)
      customerId = user?.customerId?.toString()
    }

    if (!customerId) {
      return NextResponse.json({ error: "Customer profile not found" }, { status: 400 })
    }

    const body = await req.json()

    // Support single service requests from dedicated form pages
    if (!body.services && body.serviceType) {
      body.services = [
        {
          serviceKey: body.serviceType,
          details: body.details || {},
        },
      ]
    }

    let containerCount:number|undefined
    try{containerCount=requestContainerCount(body)}catch(error){return NextResponse.json({error:(error as Error).message},{status:400})}
    const parsed = createRequestSchema.safeParse(body)

    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0]?.message || "Validation error"
      return NextResponse.json(
        { error: firstIssue, details: parsed.error.format() },
        { status: 400 }
      )
    }

    const year = new Date().getFullYear()
    const randomSeq = Math.floor(1000 + Math.random() * 9000)
    const trackingNumber = `NL-REQ-${year}-${randomSeq}`

    const initialStatus = ["import", "export", "transit"].includes(parsed.data.operationType) 
      ? "document_required" 
      : "submitted"

    const newRequest = await CustomerRequest.create({
      customerId,
      requestedBy: session.userId,
      trackingNumber,
      operationType: parsed.data.operationType,
      subject: parsed.data.subject,
      description: parsed.data.description,
      priority: parsed.data.priority,
      status: initialStatus,
      details:{...(containerCount!==undefined?{containerCount}:{})},
      services: [], // Populated below
      timeline: [
        {
          status: "submitted",
          title: "Request Submitted by Client",
          comment: "Initial order inquiry received.",
          createdAt: new Date(),
        },
        ...(initialStatus === "document_required" ? [{
          status: "document_required",
          title: "Document Required",
          comment: "Please upload the required documents (UCR/ACID) to proceed.",
          createdAt: new Date(),
        }] : [])
      ],
    })

    const requestServiceIds = []
    const serviceNames = []

    for (const srv of parsed.data.services) {
      const newService = await RequestService.create({
        requestId: newRequest._id,
        serviceKey: srv.serviceKey,
        status: "pending",
        details: {...(srv.details||{}),...(containerCount!==undefined?{containerCount}:{})},
        timeline: [
          {
            status: "pending",
            title: "Service Added",
            comment: "Service selected during request creation.",
            createdAt: new Date(),
          },
        ],
      })
      requestServiceIds.push(newService._id)
      serviceNames.push(srv.serviceKey.replace("_", " "))
    }

    newRequest.services = requestServiceIds
    await newRequest.save()

    // Staff notification
    await Notification.create({
      recipientCustomerId: session.customerId || undefined,
      targetAudience: "staff",
      title: `New Service Request: ${trackingNumber}`,
      message: `${session.firstName} requested: ${serviceNames.join(", ")}.`,
      channel: "in_app",
      type: "request_update",
      severity: "normal",
      relatedRequestId: newRequest._id,
    })

    // Customer notification — confirm request submission
    await Notification.create({
      recipientCustomerId: session.customerId || undefined,
      recipientUserId: session.userId,
      targetAudience: "customer",
      title: `تم استلام طلبك بنجاح — ${trackingNumber}`,
      message: `تم تقديم طلب الخدمة الخاص بك (${serviceNames.join("، ")}) وهو الآن قيد المراجعة من قِبَل فريق نايل لينك لوجستكس.`,
      channel: "in_app",
      type: "request_update",
      severity: "normal",
      relatedRequestId: newRequest._id,
    })

    return NextResponse.json(
      {
        success: true,
        message: "Service request submitted successfully",
        request: newRequest,
      },
      { status: 201 }
    )
  } catch (error: unknown) {
    console.error("Create request error:", error)
    return NextResponse.json(
      { error: "Internal server error", details: (error as any).message || String(error) },
      { status: 500 }
    )
  }
}
