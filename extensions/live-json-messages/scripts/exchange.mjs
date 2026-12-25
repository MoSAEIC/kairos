// Read one JSON envelope from stdin. Only the relay supplies transport and observed.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = v => typeof v === 'string' && v.trim().length > 0
const list = v => Array.isArray(v) && v.every(text)
const unique = v => list(v) && new Set(v).size === v.length
function check(condition, reason) {
  if (!condition) throw Error(reason)
}

function validate(input) {
  const {assignment: a, receipt: r, acknowledgment: ack, transport, observed} = input
  check(a?.schema === 'assignment/v1' && a.sender === 'chief-of-staff' &&
    a.recipient !== a.sender && ['task_id','recipient','runner','workspace','revision','mode','outcome']
      .every(k => text(a[k])) && text(a.role_revision) && /^v[1-9]\d*$/.test(a.role_revision),
    'invalid assignment')
  check(unique(a.criteria) && a.criteria.length && list(a.approvals) &&
    list(a.boundaries) && a.boundaries.length && list(a.stop_conditions) &&
    a.stop_conditions.length, 'missing scope or criteria')
  if (transport === 'blocked') {
    check(text(input.reason) && !('receipt' in input) && !('acknowledgment' in input),
      'invalid blocked dispatch')
    return 'blocked'
  }
  if (!('receipt' in input)) {
    check(!('acknowledgment' in input) && !transport, 'missing worker receipt')
    return 'assignment_valid'
  }
  check(['direct','relayed'].includes(transport), 'missing transport')
  check(r?.schema === 'receipt/v1' && r.sender === a.recipient && r.recipient === a.sender &&
    ['task_id','role_revision','runner','revision'].every(k => r[k] === a[k]), 'receipt mismatch')
  check(object(r.evidence) && ['verified','partial','blocked'].includes(r.status), 'invalid receipt')
  if (r.status !== 'verified') check(text(r.reason), 'missing blocker')
  if (r.status === 'verified') {
    check(a.criteria.every(k => Object.hasOwn(r.evidence,k) &&
      (text(r.evidence[k]) || typeof r.evidence[k] === 'boolean' || Number.isFinite(r.evidence[k]))),
    'missing evidence')
  }
  if (!('acknowledgment' in input)) return 'pending_review'
  check(ack?.schema === 'acknowledgment/v1' && ack.task_id === a.task_id &&
    ack.sender === a.sender && ack.recipient === a.recipient && unique(ack.checked) &&
    ack.checked.every(k => a.criteria.includes(k)), 'invalid acknowledgment')
  if (ack.status === 'rejected') return 'rejected'
  check(ack.status === 'accepted' && r.status === 'verified' &&
    ack.checked.length === a.criteria.length, 'incomplete verification')
  check(object(observed) && a.criteria.every(k => Object.hasOwn(observed,k) &&
    isDeepStrictEqual(observed[k],r.evidence[k])), 'independent evidence mismatch')
  return transport === 'direct' ? 'direct_accepted' : 'relayed_accepted'
}

try {
  const input = JSON.parse(readFileSync(0,'utf8'))
  console.log(JSON.stringify({task_id:input?.assignment?.task_id,status:validate(input)}))
} catch (error) {
  console.log(JSON.stringify({status:'invalid',reason:error instanceof SyntaxError ? 'invalid JSON' : error.message}))
  process.exitCode = 1
}
