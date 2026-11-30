import {chatSchema,chatTables} from '../../lib/chat/schema.mjs'
import {previousShipmentSchema,previousShipmentTable,shipmentSchema,shipmentTable} from '../../lib/shipments/schema.mjs'
import {shipmentInvoiceIndexes} from '../../lib/shipments/accounting-schema.mjs'
import {driveSchema,driveTables} from '../../lib/drive/schema.mjs'
const normalize=value=>value.replace(/\s+/g,' ').trim().replace(/;$/,'')
const same=(left,right)=>JSON.stringify(left.map(normalize).sort())===JSON.stringify(right.map(normalize).sort())
/** Only reviewed module schemas may extend the signed-off snapshot. */
export function reviewedBackupSchema(spec,actualDDL){
  if (![23, 26, 27, 41].includes(spec.tables.length)) throw Error('Unreviewed schema')
  for (const table of spec.tables) {
    const shipmentColumns = shipmentSchema.every(sql => spec.ddl.some(entry => normalize(entry) === normalize(sql)))
      ? shipmentTable.columns : previousShipmentTable.columns
    const expected = table.name==='drive_rate_windows'?['id','userId','bucket','count']:driveTables.includes(table.name)||chatTables.includes(table.name) ? ['id', 'data', 'revision']
      : table.name === shipmentTable.name ? shipmentColumns : null
    if (expected && JSON.stringify(table.columns) !== JSON.stringify(expected)) throw Error('Unreviewed module columns')
  }
  if (same(spec.ddl, actualDDL)) return spec
  const extensions = [...chatSchema, ...previousShipmentSchema, ...shipmentSchema, ...shipmentInvoiceIndexes,...driveSchema]
  const extensionTables = [...chatTables, shipmentTable.name,...driveTables]
  const baseDDL=spec.ddl.filter(sql=>!extensions.some(extension=>normalize(extension)===normalize(sql)))
  const baseTables=spec.tables.filter(table=>!extensionTables.includes(table.name))
  if(baseTables.length!==23)throw Error('Schema mismatch')
  const withChat = {
    ddl: [...baseDDL, ...chatSchema],
    tables: [...baseTables, ...chatTables.map(name => ({name, columns: ['id','data','revision']}))],
  }
  const layouts = [
    {ddl: baseDDL, tables: baseTables},
    withChat,
    {ddl: [...withChat.ddl, ...previousShipmentSchema], tables: [...withChat.tables, previousShipmentTable]},
    {ddl: [...withChat.ddl, ...shipmentSchema], tables: [...withChat.tables, shipmentTable]},
  ]
  const reviewedLayouts = layouts.flatMap(candidate => [candidate,
    ...(candidate.tables.some(table => table.name === shipmentTable.name)
      ? shipmentInvoiceIndexes.map((_, index) => ({ ...candidate, ddl: [...candidate.ddl, ...shipmentInvoiceIndexes.slice(0, index + 1)] })) : []),
  ])
  reviewedLayouts.push({ddl:[...withChat.ddl,...shipmentSchema,...shipmentInvoiceIndexes,...driveSchema],tables:[...withChat.tables,shipmentTable,...driveTables.map(name=>({name,columns:name==='drive_rate_windows'?['id','userId','bucket','count']:['id','data','revision']}))]})
  const layout = reviewedLayouts.find(candidate => same(candidate.ddl, actualDDL))
  if (!layout) throw Error('Schema mismatch')
  return {...spec, ...layout}
}
