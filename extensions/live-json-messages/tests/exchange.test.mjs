import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/exchange.mjs', import.meta.url))
const assignment = {schema:'assignment/v1',task_id:'fixture-1',sender:'chief-of-staff',
  recipient:'engineering',role_revision:'v4',runner:'claude-code',workspace:'fixture',
  revision:'abc1234',mode:'Explore',outcome:'Check inventory',criteria:['count','digest'],
  approvals:['read only'],boundaries:['no writes'],stop_conditions:['missing files']}
const receipt = {schema:'receipt/v1',task_id:'fixture-1',sender:'engineering',
  recipient:'chief-of-staff',role_revision:'v4',runner:'claude-code',revision:'abc1234',
  status:'verified',evidence:{count:8,digest:'example'}}
const acknowledgment = {schema:'acknowledgment/v1',task_id:'fixture-1',sender:'chief-of-staff',
  recipient:'engineering',status:'accepted',checked:['count','digest']}
const sample = {assignment,receipt,acknowledgment,transport:'relayed',observed:{count:8,digest:'example'}}

function evaluate(name, input, status) {
  test(name, () => {
    const result = spawnSync(process.execPath,[script],{encoding:'utf8',
      input:typeof input === 'string' ? input : JSON.stringify(input)})
    assert.equal(result.status,status === 'invalid' ? 1 : 0)
    assert.equal(JSON.parse(result.stdout).status,status)
  })
}
evaluate('relay stays distinct from direct execution',sample,'relayed_accepted')
evaluate('synthetic direct receipt',{...sample,transport:'direct'},'direct_accepted')
evaluate('assignment alone cannot prove execution',{assignment},'assignment_valid')
evaluate('worker authentication failure',{assignment:{...assignment,runner:'codex'},
  transport:'blocked',reason:'authentication failed'},'blocked')
evaluate('review still required',{assignment,receipt,transport:'relayed'},'pending_review')
evaluate('explicit rejection',{...sample,acknowledgment:{...acknowledgment,status:'rejected'}},'rejected')
evaluate('prose response','All done','invalid')
evaluate('truncated JSON','{"assignment":','invalid')
evaluate('missing approvals',{...sample,assignment:{...assignment,approvals:null}},'invalid')
evaluate('blocked route cannot claim completion',{...sample,transport:'blocked',reason:'401'},'invalid')
evaluate('no worker receipt',{assignment,acknowledgment,transport:'relayed'},'invalid')
evaluate('missing independent check',{...sample,observed:null},'invalid')
evaluate('incorrect checksum',{...sample,observed:{count:8,digest:'other'}},'invalid')
for (const [name,change] of Object.entries({
  stale_task:{task_id:'other'}, stale_revision:{revision:'old'}, stale_role:{role_revision:'v3'},
  wrong_runner:{runner:'codex'},self_delegation:{sender:'chief-of-staff'},
  partial:{status:'partial',reason:'incomplete'},blocked:{status:'blocked',reason:'no worker'},
  missing_evidence:{evidence:{count:8}},empty_value:{evidence:{count:8,digest:''}}
})) evaluate(name,{...sample,receipt:{...receipt,...change}},'invalid')
for (const checked of [['count'],['count','count'],['count','unknown']])
  evaluate('invalid checked list '+checked,{...sample,acknowledgment:{...acknowledgment,checked}},'invalid')
