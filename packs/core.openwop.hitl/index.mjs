/**
 * core.openwop.hitl — human-in-the-loop primitives.
 *
 * Each node suspends the run via the existing interrupt mechanism
 * (interrupt.md / interrupt-profiles.md) and resumes when input arrives.
 */

function requireSuspend(ctx) {
  if (typeof ctx.suspend !== 'function') {
    throw Object.assign(new Error('host does not support suspend'), { code: 'HOST_CAPABILITY_MISSING' });
  }
}

const FLAT_TYPES = new Set(['string','number','integer','boolean']);
const FLAT_FORMATS = new Set(['email','uri','date','date-time']);

function assertFlatSchema(schema) {
  if (!schema || schema.type !== 'object' || !schema.properties) {
    throw Object.assign(new Error('form schema must be an object with properties[]'), { code: 'CONFIG_INVALID' });
  }
  for (const [k, prop] of Object.entries(schema.properties)) {
    if (prop.enum) continue;
    if (!FLAT_TYPES.has(prop.type)) {
      throw Object.assign(new Error(`form field ${k}: type must be string/number/integer/boolean/enum`), { code: 'CONFIG_INVALID' });
    }
    if (prop.format && !FLAT_FORMATS.has(prop.format)) {
      throw Object.assign(new Error(`form field ${k}: format must be one of email|uri|date|date-time`), { code: 'CONFIG_INVALID' });
    }
  }
}

export async function formRequest(ctx) {
  requireSuspend(ctx);
  assertFlatSchema(ctx.config.formSchema);
  const result = await ctx.suspend({
    kind: 'clarification',
    profile: 'openwop-form',
    prompt: ctx.inputs.prompt,
    formSchema: ctx.config.formSchema,
    deadlineSeconds: ctx.config.deadlineSeconds ?? null,
    locale: ctx.inputs.locale ?? null,
  });
  return {
    status: 'success',
    outputs: {
      action: result.action ?? 'accept',
      payload: result.payload ?? {},
      respondedBy: result.respondedBy ?? null,
      respondedAt: result.respondedAt ?? null,
    },
  };
}

/** The spellings of "yes" each field takes: the host's own (`resumeActionSpelling` and
 *  `DECISION_SPELLINGS`, backend executor/interruptActions.ts). `edit-accept` is not one:
 *  this node carries no artifact, so an edit would be lost. `override` is a quorum
 *  bypass, not a spelling. */
const ACCEPT_ACTIONS = new Set(['accept', 'approve']);
const ACCEPT_DECISIONS = new Set(['accept', 'approve', 'approved', 'accepted']);

/** `action` is what the approval cards, the inbox and the CLI send; `decision` is this
 *  node's older field. Each one present must accept, and nothing beside them may refuse.
 *  Anything else is a reject. */
function decisionOf(answer) {
  if (!answer || typeof answer !== 'object') return 'reject';
  const { action, decision } = answer;
  const hasAction = action !== undefined && action !== null;
  const hasDecision = decision !== undefined && decision !== null;
  if (!hasAction && !hasDecision) return 'reject';
  if (hasAction && !ACCEPT_ACTIONS.has(action)) return 'reject';
  if (hasDecision && !ACCEPT_DECISIONS.has(decision)) return 'reject';
  if (answer.approved === false || answer.rejected === true || answer.timedOut === true) return 'reject';
  return 'accept';
}

export async function approvalRequest(ctx) {
  requireSuspend(ctx);
  const result = await ctx.suspend({
    kind: 'approval',
    prompt: ctx.inputs.prompt,
    metadata: ctx.inputs.metadata ?? {},
    approvers: ctx.config.approvers ?? null,
    quorum: ctx.config.quorum ?? null,
    deadlineSeconds: ctx.config.deadlineSeconds ?? null,
  });
  return {
    status: 'success',
    outputs: {
      decision: decisionOf(result),
      comment: result?.comment ?? null,
      decidedBy: result?.decidedBy ?? null,
      decidedAt: result?.decidedAt ?? null,
    },
  };
}

export async function askUser(ctx) {
  requireSuspend(ctx);
  const result = await ctx.suspend({
    kind: 'clarification',
    profile: 'openwop-chat',
    prompt: ctx.inputs.prompt,
    deadlineSeconds: ctx.config.deadlineSeconds ?? null,
    chatId: ctx.inputs.chatId ?? null,
  });
  return {
    status: 'success',
    outputs: {
      answer: result.answer ?? '',
      answeredBy: result.answeredBy ?? null,
      answeredAt: result.answeredAt ?? null,
    },
  };
}

export const nodes = {
  'core.hitl.form-request': formRequest,
  'core.hitl.approval-request': approvalRequest,
  'core.hitl.ask-user': askUser,
};

export default nodes;
