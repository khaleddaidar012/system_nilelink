interface QuoteCustomer {
  taxCardNumber?: string | null
  commercialRegisterNumber?: string | null
}

export function QuoteCustomerRegistration({ customer }: { customer?: QuoteCustomer | null }) {
  return (
    <dl dir="ltr" lang="en" className="mb-4 flex flex-wrap gap-x-6 gap-y-2 border-b border-slate-200 pb-3 text-xs">
      <div className="min-w-0">
        <dt className="text-slate-600">Tax Registration No.</dt>
        <dd className="break-all font-semibold"><bdi dir="ltr">{customer?.taxCardNumber || "—"}</bdi></dd>
      </div>
      <div className="min-w-0">
        <dt className="text-slate-600">Commercial Registration No.</dt>
        <dd className="break-all font-semibold"><bdi dir="ltr">{customer?.commercialRegisterNumber || "—"}</bdi></dd>
      </div>
    </dl>
  )
}
