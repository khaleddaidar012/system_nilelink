// Generates LOCAL fixture SQL only. It never connects to a database or sends mail.
import { mkdir, writeFile } from 'node:fs/promises'
import { hashPassword } from '../../lib/auth/password.ts'
const output = new URL('../../.private/quotation-invitations/local-fixture.sql', import.meta.url)
const passwordHash = await hashPassword('LocalQuoteReview2026!')
const date = new Date().toISOString(), expires = new Date(Date.now() + 7 * 86400000).toISOString()
const staff = { _id: 'd1f000000000000000000001', email: 'quotation-review-staff@example.test', firstName: 'Local', lastName: 'Quotation Staff', role: 'super_admin', status: 'active', passwordHash, emailVerified: true, whatsappVerified: true, createdAt: date, updatedAt: date }
const customer = { _id: 'd1f000000000000000000011', companyName: 'شركة تجربة عروض الأسعار — محلي فقط', commercialRegisterNumber: 'LOCAL-QUOTE-REVIEW-ONLY', taxCardNumber: '998877665544', contactEmail: 'quotation-review-customer@example.test', contactPhone: '+201000000099', accountStatus: 'unverified', country: 'Egypt', city: 'Cairo', maxAllowedDocuments: 20, createdAt: date, updatedAt: date }
const user = { _id: 'd1f000000000000000000002', email: customer.contactEmail, firstName: 'Local', lastName: 'Quotation Customer', role: 'customer_admin', customerId: customer._id, status: 'pending_verification', passwordHash, emailVerified: false, whatsappVerified: false, emailVerificationToken: 'quotation-local-review-only', emailVerificationExpires: expires, createdAt: date, updatedAt: date }
const sql = [['users', staff], ['customers', customer], ['users', user]].map(([table, data]) => `INSERT OR IGNORE INTO ${table}(id,data) VALUES ('${data._id}','${JSON.stringify(data).replaceAll("'", "''")}');`).join('\n')
await mkdir(new URL('.', output), { recursive: true }); await writeFile(output, sql)
console.log('Local fixture SQL prepared at .private/quotation-invitations/local-fixture.sql. Apply ONLY with --local and wrangler.d1.local.jsonc.')
